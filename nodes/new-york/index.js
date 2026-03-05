// nodes/new-york/index.js
// Role: Terrain & Water layer publisher
// Also hosts Redis (compositor is a separate process)

import 'dotenv/config';
import Redis from 'ioredis';
import { createNoise2D } from 'simplex-noise';
import { fetchWeather, normalize } from '../../shared/weather.js';
import { REDIS_CONFIG, CHANNELS, NODES, PUBLISH_INTERVAL } from '../../shared/config.js';

const NODE = NODES.NEW_YORK;
const noise2D = createNoise2D();

const pub = new Redis(REDIS_CONFIG);

let weatherCache = null;
let noiseOffset = 0; // slowly drifts over time to evolve terrain

function generateHeightmap(size = 32) {
  const scale = 0.08;
  const erosion = weatherCache
    ? normalize(weatherCache.precipitation, 0, 20, 0, 0.4)
    : 0.1;

  const heightmap = [];
  for (let y = 0; y < size; y++) {
    const row = [];
    for (let x = 0; x < size; x++) {
      // Base terrain
      let h = noise2D((x + noiseOffset) * scale, y * scale);
      // Add detail layer
      h += noise2D((x + noiseOffset) * scale * 3, y * scale * 3) * 0.3;
      // Erosion flattens peaks slightly
      h = h * (1 - erosion * 0.5);
      row.push(parseFloat(h.toFixed(4)));
    }
    heightmap.push(row);
  }
  return heightmap;
}

function getWaterLevel() {
  if (!weatherCache) return 0.05;
  // Heavy rain raises water level
  return normalize(weatherCache.precipitation, 0, 30, 0.02, 0.25);
}

async function tick() {
  noiseOffset += 0.02; // terrain slowly shifts

  const heightmap  = generateHeightmap(32);
  const waterLevel = getWaterLevel();

  const state = {
    nodeId:     NODE.id,
    timestamp:  Date.now(),
    heightmap,
    waterLevel,
    erosionRate: weatherCache
      ? normalize(weatherCache.precipitation, 0, 20, 0, 1)
      : 0.1,
    weather: weatherCache,
  };

  await pub.publish(CHANNELS.TERRAIN, JSON.stringify(state));
  console.log(`[${NODE.label}] published terrain | water: ${waterLevel.toFixed(3)} | offset: ${noiseOffset.toFixed(2)}`);
}

async function refreshWeather() {
  const w = await fetchWeather(NODE.lat, NODE.lon);
  if (w) {
    weatherCache = w;
    console.log(`[${NODE.label}] weather updated | temp: ${w.temperature}°C | precip: ${w.precipitation}mm`);
  }
}

async function heartbeat() {
  await pub.publish(CHANNELS.HEARTBEAT, JSON.stringify({
    nodeId: NODE.id,
    timestamp: Date.now(),
  }));
}

async function main() {
  console.log(`🗽 Terra Viva — ${NODE.label} node starting...`);

  await refreshWeather();

  // Publish terrain state
  setInterval(tick, PUBLISH_INTERVAL.TERRAIN);

  // Refresh weather every 5 minutes
  setInterval(refreshWeather, 5 * 60 * 1000);

  // Heartbeat every 500ms
  setInterval(heartbeat, PUBLISH_INTERVAL.HEARTBEAT);

  // Initial tick
  tick();
}

main().catch(console.error);
