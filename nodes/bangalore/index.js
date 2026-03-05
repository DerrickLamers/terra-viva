// nodes/bangalore/index.js
// Role: Lighting & Color Grade

import 'dotenv/config';
import Redis from 'ioredis';
import { fetchWeather, normalize, getLocalHour, sunIntensity } from '../../shared/weather.js';
import { REDIS_CONFIG, CHANNELS, NODES, PUBLISH_INTERVAL } from '../../shared/config.js';

const NODE = NODES.BANGALORE;
const pub = new Redis(REDIS_CONFIG);

let weatherCache = null;

function computeLighting(hour, cloudCover, temperature) {
  const sun      = sunIntensity(hour);
  const overcast = cloudCover / 100;

  // Ambient light — darkens with cloud cover, dims at night
  const ambientIntensity = sun * (1 - overcast * 0.6) + 0.05;

  // Directional light angle follows sun
  const lightAngleX = Math.cos(((hour - 6) / 14) * Math.PI - Math.PI / 2);
  const lightAngleY = Math.sin(((hour - 6) / 14) * Math.PI);

  // Fog density — more fog at dawn, dusk, high humidity
  const isDawnDusk   = (hour >= 5 && hour <= 8) || (hour >= 17 && hour <= 20);
  const fogDensity   = isDawnDusk ? 0.4 : overcast * 0.2;

  // Shadow hardness — soft at dusk/dawn, hard at noon
  const shadowSharpness = sun > 0.8 ? 0.9 : sun * 0.5;

  return {
    ambientIntensity,
    lightDirection: { x: lightAngleX, y: lightAngleY, z: 0.5 },
    fogDensity,
    shadowSharpness,
  };
}

function computeColorGrade(hour, cloudCover, temperature) {
  const sun      = sunIntensity(hour);
  const overcast = cloudCover / 100;
  const heat     = normalize(temperature, -10, 40, 0, 1);

  // Base tint — warm in day, cool at night
  let tint = { r: 1, g: 1, b: 1 };

  if (hour >= 6 && hour <= 8) {
    // Dawn — golden pink
    tint = { r: 1.2, g: 0.9, b: 0.7 };
  } else if (hour >= 11 && hour <= 15) {
    // Midday — slightly warm, high contrast
    tint = { r: 1.0 + heat * 0.1, g: 1.0, b: 0.95 - heat * 0.1 };
  } else if (hour >= 17 && hour <= 20) {
    // Golden hour / dusk
    tint = { r: 1.3, g: 0.85, b: 0.5 };
  } else if (sun === 0) {
    // Night — cool blue cast
    tint = { r: 0.6, g: 0.7, b: 1.0 };
  }

  // Overcast desaturates everything
  const saturation = 1 - overcast * 0.4;
  const contrast   = 1 - overcast * 0.2;

  // Terrain color palette driven by temp
  const terrainPalette = heat > 0.7
    ? { low: '#8B6914', mid: '#C4A35A', high: '#E8D5A3' }  // arid/hot
    : heat > 0.4
    ? { low: '#2d5016', mid: '#4a7c2f', high: '#6fa84a' }  // temperate/green
    : { low: '#1a3a2a', mid: '#2d6b4a', high: '#c8e6c9' }; // cold/snowy peaks

  return { tint, saturation, contrast, terrainPalette };
}

async function tick() {
  if (!weatherCache) return;

  const hour     = getLocalHour(weatherCache.localTime);
  const lighting = computeLighting(hour, weatherCache.cloudCover, weatherCache.temperature);
  const color    = computeColorGrade(hour, weatherCache.cloudCover, weatherCache.temperature);

  const state = {
    nodeId:    NODE.id,
    timestamp: Date.now(),
    lighting,
    color,
    localHour: hour,
    weather:   weatherCache,
  };

  await pub.publish(CHANNELS.LIGHTING, JSON.stringify(state));
  console.log(`[${NODE.label}] published lighting | hour: ${hour} | ambient: ${lighting.ambientIntensity.toFixed(2)} | fog: ${lighting.fogDensity.toFixed(2)}`);
}

async function refreshWeather() {
  const w = await fetchWeather(NODE.lat, NODE.lon);
  if (w) {
    weatherCache = w;
    console.log(`[${NODE.label}] weather updated | temp: ${w.temperature}°C | clouds: ${w.cloudCover}%`);
  }
}

async function heartbeat() {
  await pub.publish(CHANNELS.HEARTBEAT, JSON.stringify({
    nodeId: NODE.id,
    timestamp: Date.now(),
  }));
}

async function main() {
  console.log(`🌅 Terra Viva — ${NODE.label} node starting...`);

  await refreshWeather();

  setInterval(tick, PUBLISH_INTERVAL.LIGHTING);
  setInterval(refreshWeather, 5 * 60 * 1000);
  setInterval(heartbeat, PUBLISH_INTERVAL.HEARTBEAT);

  tick();
}

main().catch(console.error);
