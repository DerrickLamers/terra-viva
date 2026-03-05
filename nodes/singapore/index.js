// nodes/singapore/index.js
// Role: Weather Systems — wind, rain, storm cells

import 'dotenv/config';
import Redis from 'ioredis';
import { fetchWeather, normalize } from '../../shared/weather.js';
import { REDIS_CONFIG, CHANNELS, NODES, PUBLISH_INTERVAL } from '../../shared/config.js';

const NODE = NODES.SINGAPORE;
const pub = new Redis(REDIS_CONFIG);

let weatherCache = null;

// WMO weather codes for storm detection
const STORM_CODES = new Set([95, 96, 99]); // thunderstorm
const RAIN_CODES  = new Set([51,53,55,61,63,65,80,81,82]);

function computeWindVectors(speed, direction) {
  const radians = (direction * Math.PI) / 180;
  const normalized = normalize(speed, 0, 100, 0, 1);
  return {
    x: Math.sin(radians) * normalized,
    z: Math.cos(radians) * normalized,
    magnitude: normalized,
    gustiness: normalized > 0.6 ? Math.random() * 0.3 : 0,
  };
}

function generateStormCells(weatherCode, temperature, humidity) {
  const isStormy  = STORM_CODES.has(weatherCode);
  const isRainy   = RAIN_CODES.has(weatherCode);
  const heatIndex = normalize(temperature, 20, 40, 0, 1); // tropics baseline

  const cells = [];
  const count = isStormy ? 3 : isRainy ? 1 : 0;

  for (let i = 0; i < count; i++) {
    cells.push({
      x:         Math.random() * 2 - 1,
      z:         Math.random() * 2 - 1,
      radius:    isStormy ? Math.random() * 0.4 + 0.2 : 0.15,
      intensity: isStormy ? Math.random() * 0.5 + 0.5 : 0.3,
      rotation:  Math.random() * Math.PI * 2,
    });
  }

  return { cells, heatIndex, isStormy, isRainy };
}

function computeRainParticles(precipitation, windX, windZ) {
  const intensity = normalize(precipitation, 0, 20, 0, 1);
  return {
    count:     Math.round(intensity * 2000),
    intensity,
    drift: { x: windX * 0.3, z: windZ * 0.3 },
    speed:     normalize(precipitation, 0, 20, 0.02, 0.08),
  };
}

async function tick() {
  if (!weatherCache) return;

  const wind   = computeWindVectors(weatherCache.windSpeed, weatherCache.windDirection);
  const storms = generateStormCells(
    weatherCache.weatherCode,
    weatherCache.temperature,
    weatherCache.humidity
  );
  const rain   = computeRainParticles(weatherCache.precipitation, wind.x, wind.z);

  const state = {
    nodeId:      NODE.id,
    timestamp:   Date.now(),
    wind,
    storms,
    rain,
    temperature: weatherCache.temperature,
    humidity:    weatherCache.humidity / 100,
    // Hot + humid = chaotic particle motion
    chaos:       normalize(weatherCache.temperature * (weatherCache.humidity / 100), 0, 40, 0, 1),
    weather:     weatherCache,
  };

  await pub.publish(CHANNELS.WEATHER, JSON.stringify(state));
  console.log(`[${NODE.label}] published weather | wind: ${weatherCache.windSpeed}km/h | rain: ${rain.count} particles | chaos: ${state.chaos.toFixed(2)}`);
}

async function refreshWeather() {
  const w = await fetchWeather(NODE.lat, NODE.lon);
  if (w) {
    weatherCache = w;
    console.log(`[${NODE.label}] weather updated | temp: ${w.temperature}°C | humidity: ${w.humidity}%`);
  }
}

async function heartbeat() {
  await pub.publish(CHANNELS.HEARTBEAT, JSON.stringify({
    nodeId: NODE.id,
    timestamp: Date.now(),
  }));
}

async function main() {
  console.log(`🌧️  Terra Viva — ${NODE.label} node starting...`);

  await refreshWeather();

  setInterval(tick, PUBLISH_INTERVAL.WEATHER);
  setInterval(refreshWeather, 5 * 60 * 1000);
  setInterval(heartbeat, PUBLISH_INTERVAL.HEARTBEAT);

  tick();
}

main().catch(console.error);
