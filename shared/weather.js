// shared/weather.js
// Fetches from Open-Meteo (free, no API key needed)

import axios from 'axios';

const BASE_URL = 'https://api.open-meteo.com/v1/forecast';

export async function fetchWeather(lat, lon) {
  try {
    const { data } = await axios.get(BASE_URL, {
      params: {
        latitude: lat,
        longitude: lon,
        current: [
          'temperature_2m',
          'relative_humidity_2m',
          'cloud_cover',
          'wind_speed_10m',
          'wind_direction_10m',
          'precipitation',
          'weather_code',
        ].join(','),
        timezone: 'auto',
      },
      timeout: 5000,
    });

    const c = data.current;
    return {
      temperature:  c.temperature_2m,        // °C
      humidity:     c.relative_humidity_2m,   // %
      cloudCover:   c.cloud_cover,            // %
      windSpeed:    c.wind_speed_10m,         // km/h
      windDirection:c.wind_direction_10m,     // degrees
      precipitation:c.precipitation,          // mm
      weatherCode:  c.weather_code,           // WMO code
      localTime:    data.current.time,
      timezone:     data.timezone,
    };
  } catch (err) {
    console.error('[weather] fetch failed:', err.message);
    return null;
  }
}

// Normalize a value from [inMin, inMax] to [outMin, outMax]
export function normalize(value, inMin, inMax, outMin = 0, outMax = 1) {
  return outMin + ((value - inMin) / (inMax - inMin)) * (outMax - outMin);
}

// Get hour of day (0-23) from ISO timestamp
export function getLocalHour(isoTime) {
  return new Date(isoTime).getHours();
}

// Sun intensity based on hour (0 at night, 1 at noon)
export function sunIntensity(hour) {
  if (hour < 6 || hour > 20) return 0;
  return Math.sin(((hour - 6) / 14) * Math.PI);
}
