// nodes/san-francisco/index.js
// Role: Seismic & Tectonic activity

import 'dotenv/config';
import Redis from 'ioredis';
import axios from 'axios';
import { normalize } from '../../shared/weather.js';
import { REDIS_CONFIG, CHANNELS, NODES, PUBLISH_INTERVAL } from '../../shared/config.js';

const NODE = NODES.SAN_FRANCISCO;
const pub = new Redis(REDIS_CONFIG);

let recentQuakes    = [];
let activeShockwaves = [];

// USGS Earthquake API — free, no key needed
async function fetchEarthquakes() {
  try {
    const { data } = await axios.get(
      'https://earthquake.usgs.gov/fdsnws/event/1/query',
      {
        params: {
          format:    'geojson',
          latitude:  NODE.lat,
          longitude: NODE.lon,
          maxradius: 3,        // degrees (~300km around SF)
          minmagnitude: 1.0,
          orderby:  'time',
          limit:    10,
          starttime: new Date(Date.now() - 24 * 60 * 60 * 1000).toISOString(),
        },
        timeout: 8000,
      }
    );

    recentQuakes = data.features.map(f => ({
      id:        f.id,
      magnitude: f.properties.mag,
      place:     f.properties.place,
      time:      f.properties.time,
      depth:     f.geometry.coordinates[2],
      lat:       f.geometry.coordinates[1],
      lon:       f.geometry.coordinates[0],
    }));

    console.log(`[${NODE.label}] fetched ${recentQuakes.length} quakes in last 24h`);

    // Spawn shockwaves for recent significant quakes (last 30 min)
    const cutoff = Date.now() - 30 * 60 * 1000;
    recentQuakes
      .filter(q => q.time > cutoff && q.magnitude >= 2.0)
      .forEach(q => spawnShockwave(q));

  } catch (err) {
    console.error(`[${NODE.label}] USGS fetch failed:`, err.message);
  }
}

function spawnShockwave(quake) {
  // Don't duplicate existing shockwaves
  if (activeShockwaves.find(s => s.quakeId === quake.id)) return;

  const intensity = normalize(quake.magnitude, 1, 7, 0.1, 1.0);
  activeShockwaves.push({
    quakeId:   quake.id,
    magnitude: quake.magnitude,
    // Normalize lat/lon offset from SF to scene space (-1 to 1)
    originX:   normalize(quake.lon, NODE.lon - 3, NODE.lon + 3, -1, 1),
    originZ:   normalize(quake.lat, NODE.lat - 3, NODE.lat + 3, -1, 1),
    radius:    0,          // starts at epicenter
    maxRadius: intensity * 2,
    intensity,
    speed:     normalize(quake.magnitude, 1, 7, 0.01, 0.04),
    depth:     quake.depth,
  });

  console.log(`[${NODE.label}] 🔴 SHOCKWAVE spawned: M${quake.magnitude} at ${quake.place}`);
}

function updateShockwaves() {
  activeShockwaves = activeShockwaves
    .map(s => ({ ...s, radius: s.radius + s.speed }))
    .filter(s => s.radius < s.maxRadius); // remove dissipated waves
}

function computeTremorNoise() {
  // Background micro-seismic activity — always present near a fault
  const baseline = recentQuakes.length > 0
    ? normalize(Math.max(...recentQuakes.map(q => q.magnitude)), 1, 6, 0.01, 0.15)
    : 0.02;

  return {
    intensity:   baseline,
    frequency:   normalize(recentQuakes.length, 0, 10, 0.5, 3.0),
    groundBreath: baseline * 0.5,
  };
}

async function tick() {
  updateShockwaves();

  const tremor = computeTremorNoise();
  const biggestRecent = recentQuakes.length > 0
    ? recentQuakes.reduce((a, b) => a.magnitude > b.magnitude ? a : b)
    : null;

  const state = {
    nodeId:    NODE.id,
    timestamp: Date.now(),
    shockwaves: activeShockwaves,
    tremor,
    recentQuakeCount: recentQuakes.length,
    biggestRecent: biggestRecent
      ? { magnitude: biggestRecent.magnitude, place: biggestRecent.place }
      : null,
    // Alert level for the compositor to react to
    alertLevel: activeShockwaves.length > 0
      ? 'active'
      : recentQuakes.some(q => q.magnitude >= 3.5)
      ? 'elevated'
      : 'quiet',
  };

  await pub.publish(CHANNELS.SEISMIC, JSON.stringify(state));
  console.log(`[${NODE.label}] published seismic | shockwaves: ${activeShockwaves.length} | alert: ${state.alertLevel}`);
}

async function heartbeat() {
  await pub.publish(CHANNELS.HEARTBEAT, JSON.stringify({
    nodeId: NODE.id,
    timestamp: Date.now(),
  }));
}

async function main() {
  console.log(`🌋 Terra Viva — ${NODE.label} node starting...`);

  await fetchEarthquakes();

  setInterval(tick, PUBLISH_INTERVAL.SEISMIC);
  setInterval(fetchEarthquakes, 2 * 60 * 1000); // check for new quakes every 2 min
  setInterval(heartbeat, PUBLISH_INTERVAL.HEARTBEAT);

  tick();
}

main().catch(console.error);
