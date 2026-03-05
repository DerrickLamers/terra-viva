// shared/config.js
// Each node reads from its own .env file but shares this structure

export const REDIS_CONFIG = {
  host: process.env.COMPOSITOR_HOST || 'localhost',
  port: process.env.REDIS_PORT || 6379,
  password: process.env.REDIS_PASSWORD || undefined,
};

export const CHANNELS = {
  TERRAIN:    'terra:terrain',
  SKY:        'terra:sky',
  WEATHER:    'terra:weather',
  LIGHTING:   'terra:lighting',
  AURORA:     'terra:aurora',
  SEISMIC:    'terra:seismic',
  HEARTBEAT:  'terra:heartbeat',
};

export const NODES = {
  NEW_YORK:      { id: 'new-york',      label: 'New York',      lat: 40.71,  lon: -74.01 },
  AMSTERDAM:     { id: 'amsterdam',     label: 'Amsterdam',     lat: 52.37,  lon:   4.90 },
  SINGAPORE:     { id: 'singapore',     label: 'Singapore',     lat:  1.35,  lon: 103.82 },
  BANGALORE:     { id: 'bangalore',     label: 'Bangalore',     lat: 12.97,  lon: 77.59  },
  SYDNEY:        { id: 'sydney',        label: 'Sydney',        lat: -33.87, lon: 151.21 },
  SAN_FRANCISCO: { id: 'san-francisco', label: 'San Francisco', lat: 37.77,  lon: -122.42 },
};

// How often each node publishes its state (ms)
export const PUBLISH_INTERVAL = {
  TERRAIN:    2000,
  SKY:        1000,
  WEATHER:    1500,
  LIGHTING:   1000,
  AURORA:     2000,
  SEISMIC:    3000,
  HEARTBEAT:  500,
};
