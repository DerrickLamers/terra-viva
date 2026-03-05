// nodes/sydney/index.js
// Role: Aurora & Upper Atmosphere
// Sydney is the furthest node — its latency creates permanent ethereal shimmer

import 'dotenv/config';
import Redis from 'ioredis';
import axios from 'axios';
import { fetchWeather, normalize, getLocalHour, sunIntensity } from '../../shared/weather.js';
import { REDIS_CONFIG, CHANNELS, NODES, PUBLISH_INTERVAL } from '../../shared/config.js';

const NODE = NODES.SYDNEY;
const pub = new Redis(REDIS_CONFIG);

let weatherCache = null;
let auroraPhase  = Math.random() * Math.PI * 2; // evolves over time

// Fetch solar wind / Kp index from NOAA (proxy via open API)
async function fetchKpIndex() {
  try {
    const { data } = await axios.get(
      'https://services.swpc.noaa.gov/products/noaa-planetary-k-index.json',
      { timeout: 5000 }
    );
    // Last entry, Kp index is index 1
    const latest = data[data.length - 1];
    return parseFloat(latest[1]) || 0;
  } catch {
    return 0; // default quiet
  }
}

let kpIndex = 0;

function generateAuroraStreams(kp, phase, isNight) {
  if (!isNight && kp < 5) return [];

  const count    = Math.max(3, Math.round(kp * 2));
  const streams  = [];
  const baseAlpha = normalize(kp, 0, 9, 0.05, 0.8);

  const AURORA_COLORS = [
    '#00ff88', '#00ddff', '#ff00aa',
    '#aaffcc', '#66aaff', '#ff66cc',
  ];

  for (let i = 0; i < count; i++) {
    const t = (i / count) * Math.PI * 2 + phase;
    streams.push({
      startX:    Math.sin(t) * 0.8,
      startZ:    Math.cos(t) * 0.8,
      endX:      Math.sin(t + 0.5) * 1.2,
      endZ:      Math.cos(t + 0.5) * 1.2,
      height:    normalize(kp, 0, 9, 0.6, 1.2),
      color:     AURORA_COLORS[i % AURORA_COLORS.length],
      alpha:     baseAlpha * (0.7 + Math.random() * 0.3),
      waveSpeed: normalize(kp, 0, 9, 0.005, 0.03),
      waveAmp:   normalize(kp, 0, 9, 0.02, 0.15),
    });
  }
  return streams;
}

function computeAtmosphericHaze(cloudCover, temperature, humidity) {
  return {
    // Upper atmosphere glow — subtle colour tint at horizon
    horizonGlow:     normalize(humidity || 50, 0, 100, 0.0, 0.3),
    atmosphericDepth: normalize(cloudCover, 0, 100, 0.02, 0.12),
    // Scattering — affects how stars/aurora look through the atmosphere
    scatterIntensity: normalize(temperature, -10, 35, 0.8, 0.3),
  };
}

async function tick() {
  auroraPhase += 0.008; // slow drift

  const hour    = weatherCache ? getLocalHour(weatherCache.localTime) : 0;
  const sun     = weatherCache ? sunIntensity(hour) : 0;
  const isNight = sun === 0;

  const streams = generateAuroraStreams(kpIndex, auroraPhase, isNight);
  const haze    = weatherCache
    ? computeAtmosphericHaze(weatherCache.cloudCover, weatherCache.temperature, weatherCache.humidity)
    : { horizonGlow: 0.1, atmosphericDepth: 0.05, scatterIntensity: 0.5 };

  const state = {
    nodeId:      NODE.id,
    timestamp:   Date.now(),
    aurora: {
      streams,
      kpIndex,
      active:    streams.length > 0,
      phase:     auroraPhase,
    },
    atmosphere:  haze,
    isNight,
    localHour:   hour,
    weather:     weatherCache,
  };

  await pub.publish(CHANNELS.AURORA, JSON.stringify(state));
  console.log(`[${NODE.label}] published aurora | Kp: ${kpIndex} | streams: ${streams.length} | night: ${isNight}`);
}

async function refreshWeather() {
  const w = await fetchWeather(NODE.lat, NODE.lon);
  if (w) weatherCache = w;
}

async function refreshKpIndex() {
  kpIndex = await fetchKpIndex();
  console.log(`[${NODE.label}] Kp index updated: ${kpIndex}`);
}

async function heartbeat() {
  await pub.publish(CHANNELS.HEARTBEAT, JSON.stringify({
    nodeId: NODE.id,
    timestamp: Date.now(),
  }));
}

async function main() {
  console.log(`🌌 Terra Viva — ${NODE.label} node starting...`);

  await Promise.all([refreshWeather(), refreshKpIndex()]);

  setInterval(tick, PUBLISH_INTERVAL.AURORA);
  setInterval(refreshWeather, 5 * 60 * 1000);
  setInterval(refreshKpIndex, 15 * 60 * 1000); // Kp updates every 15 min
  setInterval(heartbeat, PUBLISH_INTERVAL.HEARTBEAT);

  tick();
}

main().catch(console.error);
