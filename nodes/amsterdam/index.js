// nodes/amsterdam/index.js
// Role: Sky & Clouds layer

import 'dotenv/config';
import Redis from 'ioredis';
import { fetchWeather, normalize, getLocalHour, sunIntensity } from '../../shared/weather.js';
import { REDIS_CONFIG, CHANNELS, NODES, PUBLISH_INTERVAL } from '../../shared/config.js';

const NODE = NODES.AMSTERDAM;
const pub = new Redis(REDIS_CONFIG);

let weatherCache = null;

// Sky gradient colors based on sun angle and cloud cover
function computeSkyColors(hour, cloudCover) {
  const sun = sunIntensity(hour);
  const overcast = cloudCover / 100;

  // Dawn/dusk palette
  if (hour >= 5 && hour <= 7) {
    return { top: '#1a1a3e', horizon: '#ff6b35', sun: '#ffd700' };
  }
  if (hour >= 19 && hour <= 21) {
    return { top: '#0d0d2b', horizon: '#ff4500', sun: '#ff8c00' };
  }
  // Daytime — overcast shifts to grey
  if (sun > 0) {
    const r = Math.round(135 + overcast * 80);
    const g = Math.round(206 + overcast * 30);
    const b = Math.round(235 - overcast * 100);
    return {
      top: `rgb(${Math.round(r * 0.4)}, ${Math.round(g * 0.4)}, ${b})`,
      horizon: `rgb(${r}, ${g}, ${b})`,
      sun: overcast > 0.7 ? '#aaaaaa' : '#fffacd',
    };
  }
  // Night
  return { top: '#020209', horizon: '#0a0a1a', sun: '#ffffff' };
}

function generateClouds(cloudCover, windSpeed, windDir) {
  const count = Math.round(normalize(cloudCover, 0, 100, 0, 20));
  const clouds = [];
  for (let i = 0; i < count; i++) {
    clouds.push({
      x:       Math.random() * 2 - 1,     // -1 to 1 normalized scene space
      y:       Math.random() * 0.4 + 0.3, // height band
      scale:   Math.random() * 0.8 + 0.2,
      opacity: normalize(cloudCover, 0, 100, 0.2, 0.95),
      driftX:  Math.cos((windDir * Math.PI) / 180) * windSpeed * 0.0001,
      driftY:  Math.sin((windDir * Math.PI) / 180) * windSpeed * 0.00005,
    });
  }
  return clouds;
}

async function tick() {
  if (!weatherCache) return;

  const hour       = getLocalHour(weatherCache.localTime);
  const sun        = sunIntensity(hour);
  const skyColors  = computeSkyColors(hour, weatherCache.cloudCover);
  const clouds     = generateClouds(
    weatherCache.cloudCover,
    weatherCache.windSpeed,
    weatherCache.windDirection
  );

  const state = {
    nodeId:      NODE.id,
    timestamp:   Date.now(),
    sunAngle:    (hour / 24) * 360,
    sunIntensity: sun,
    skyColors,
    clouds,
    cloudDensity: weatherCache.cloudCover / 100,
    isNight:     sun === 0,
    localHour:   hour,
    weather:     weatherCache,
  };

  await pub.publish(CHANNELS.SKY, JSON.stringify(state));
  console.log(`[${NODE.label}] published sky | hour: ${hour} | clouds: ${weatherCache.cloudCover}% | sun: ${sun.toFixed(2)}`);
}

async function refreshWeather() {
  const w = await fetchWeather(NODE.lat, NODE.lon);
  if (w) {
    weatherCache = w;
    console.log(`[${NODE.label}] weather updated | clouds: ${w.cloudCover}% | wind: ${w.windSpeed}km/h @ ${w.windDirection}°`);
  }
}

async function heartbeat() {
  await pub.publish(CHANNELS.HEARTBEAT, JSON.stringify({
    nodeId: NODE.id,
    timestamp: Date.now(),
  }));
}

async function main() {
  console.log(`🌤️  Terra Viva — ${NODE.label} node starting...`);

  await refreshWeather();

  setInterval(tick, PUBLISH_INTERVAL.SKY);
  setInterval(refreshWeather, 5 * 60 * 1000);
  setInterval(heartbeat, PUBLISH_INTERVAL.HEARTBEAT);

  tick();
}

main().catch(console.error);
