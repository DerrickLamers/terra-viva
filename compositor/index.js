// compositor/index.js
// Runs on Node 1 (New York)
// Aggregates all node states, tracks latency, broadcasts to browsers

import 'dotenv/config';
import express from 'express';
import { createServer } from 'http';
import { Server as SocketIO } from 'socket.io';
import Redis from 'ioredis';
import path from 'path';
import { fileURLToPath } from 'url';
import { REDIS_CONFIG, CHANNELS, NODES } from '../shared/config.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));

const app    = express();
const server = createServer(app);
const io     = new SocketIO(server, { cors: { origin: '*' } });
const sub    = new Redis(REDIS_CONFIG);

const PORT = process.env.PORT || 3000;

// --- State store ---
const nodeState = {
  terrain:    null,
  sky:        null,
  weather:    null,
  lighting:   null,
  aurora:     null,
  seismic:    null,
};

// Track last heartbeat per node for latency calculation
const heartbeats = {};
Object.values(NODES).forEach(n => {
  heartbeats[n.id] = { lastSeen: null, latencyMs: null, status: 'offline' };
});

// --- Latency scoring → visual distortion ---
function getLatencyEffect(nodeId) {
  const hb = heartbeats[nodeId];
  if (!hb.lastSeen) return { status: 'offline', shimmer: 1.0, fogBoost: 0.5 };

  const age = Date.now() - hb.lastSeen;

  if (age < 200)  return { status: 'healthy',  shimmer: 0,    fogBoost: 0 };
  if (age < 500)  return { status: 'delayed',  shimmer: 0.2,  fogBoost: 0.05 };
  if (age < 1000) return { status: 'lagging',  shimmer: 0.5,  fogBoost: 0.15 };
  if (age < 3000) return { status: 'degraded', shimmer: 0.8,  fogBoost: 0.3 };
  return              { status: 'lost',     shimmer: 1.0,  fogBoost: 0.5 };
}

function assembleScene() {
  const effects = {};
  Object.values(NODES).forEach(n => {
    effects[n.id] = getLatencyEffect(n.id);
  });

  return {
    timestamp:  Date.now(),
    terrain:    nodeState.terrain,
    sky:        nodeState.sky,
    weather:    nodeState.weather,
    lighting:   nodeState.lighting,
    aurora:     nodeState.aurora,
    seismic:    nodeState.seismic,
    nodeHealth: Object.fromEntries(
      Object.values(NODES).map(n => [n.id, {
        ...heartbeats[n.id],
        ...effects[n.id],
        label: n.label,
      }])
    ),
  };
}

// --- Redis subscriptions ---
sub.subscribe(
  CHANNELS.TERRAIN,
  CHANNELS.SKY,
  CHANNELS.WEATHER,
  CHANNELS.LIGHTING,
  CHANNELS.AURORA,
  CHANNELS.SEISMIC,
  CHANNELS.HEARTBEAT,
  (err) => {
    if (err) console.error('Redis subscribe error:', err);
    else console.log('📡 Compositor subscribed to all channels');
  }
);

sub.on('message', (channel, message) => {
  try {
    const data = JSON.parse(message);

    switch (channel) {
      case CHANNELS.TERRAIN:   nodeState.terrain  = data; break;
      case CHANNELS.SKY:       nodeState.sky      = data; break;
      case CHANNELS.WEATHER:   nodeState.weather  = data; break;
      case CHANNELS.LIGHTING:  nodeState.lighting = data; break;
      case CHANNELS.AURORA:    nodeState.aurora   = data; break;
      case CHANNELS.SEISMIC:   nodeState.seismic  = data; break;
      case CHANNELS.HEARTBEAT:
        heartbeats[data.nodeId] = {
          lastSeen: Date.now(),
          latencyMs: Date.now() - data.timestamp,
          status: 'online',
        };
        break;
    }
  } catch (err) {
    console.error('Failed to parse message:', err.message);
  }
});

// --- Broadcast to all viewers every 100ms ---
setInterval(() => {
  const scene = assembleScene();
  io.emit('scene', scene);
}, 100);

// --- Log node health every 10s ---
setInterval(() => {
  const statuses = Object.values(NODES).map(n => {
    const hb = heartbeats[n.id];
    const age = hb.lastSeen ? `${Date.now() - hb.lastSeen}ms ago` : 'never';
    return `${n.label}: ${getLatencyEffect(n.id).status} (last: ${age})`;
  });
  console.log('\n🌍 Node Health:\n' + statuses.map(s => '  ' + s).join('\n'));
}, 10000);

// --- Serve the frontend ---
app.use(express.static(path.join(__dirname, '../public')));

app.get('/', (req, res) => {
  res.sendFile(path.join(__dirname, '../public/index.html'));
});

// Health check endpoint
app.get('/health', (req, res) => {
  res.json({
    status: 'ok',
    nodes: Object.fromEntries(
      Object.values(NODES).map(n => [n.id, getLatencyEffect(n.id)])
    ),
  });
});

io.on('connection', (socket) => {
  console.log(`👁️  Viewer connected: ${socket.id}`);
  // Send current scene immediately on connect
  socket.emit('scene', assembleScene());

  socket.on('disconnect', () => {
    console.log(`👁️  Viewer disconnected: ${socket.id}`);
  });
});

server.listen(PORT, () => {
  console.log(`\n🎨 Terra Viva Compositor running on port ${PORT}`);
  console.log(`   Open: http://localhost:${PORT}\n`);
});
