// GalaxyGenerator — builds one deterministic sector of AETHER DRIFTER.
// Sector space is 4000 x 4000 (coords -2000..+2000) around a central star.
// Planet rings, belt, anomalies and the jump gate all use the design doc's
// numbers; nothing here reads the clock or Math.random.
import { DeterministicRNG, MASTER_SEED } from './seedRng.js';

export const SECTOR_HALF = 2000;
export const PLANET_RINGS = [
  [450, 600],
  [850, 1050],
  [1250, 1500],
  [1650, 1850],
];
export const PLANET_RADIUS_MIN = 36;
export const PLANET_RADIUS_MAX = 72;
export const BELT_INNER = 1080;
export const BELT_OUTER = 1220;
export const BELT_COUNT = 45;
export const ANOMALY_COUNT = 3;
export const ANOMALY_MIN_GAP = 500;
export const JUMP_GATE_RADIUS = 1850;
export const JUMP_GATE_THETA = Math.PI * 0.25;
export const STAR_HEAT_RADIUS = 220;

export const BIOMES = [
  'VOLCANIC',
  'CRYO-CRYSTAL',
  'SILICON-JUNGLE',
  'GAS-GIANT',
  'DESERT-RUINS',
];

const PLANET_NAMES = [
  'AURELIA-IV',
  'VULKAN PRIME',
  'SYLVAN-9',
  'GOLIATH',
  'RUIN OF KETH',
  'THALEA MINOR',
  'EMBERFALL',
  'GLACIER WATCH',
];

const BIOME_PALETTES = {
  'VOLCANIC': { ground: '#7c2d12', glow: '#f97316', accent: '#fbbf24' },
  'CRYO-CRYSTAL': { ground: '#164e63', glow: '#38bdf8', accent: '#a5f3fc' },
  'SILICON-JUNGLE': { ground: '#14532d', glow: '#34d399', accent: '#86efac' },
  'GAS-GIANT': { ground: '#78350f', glow: '#f59e0b', accent: '#fde68a' },
  'DESERT-RUINS': { ground: '#713f12', glow: '#d97706', accent: '#fcd34d' },
};

export class GalaxyGenerator {
  constructor(seed = MASTER_SEED) {
    this.rng = new DeterministicRNG(seed);
  }

  generateSector(sectorIndex = 0) {
    const rng = new DeterministicRNG(MASTER_SEED + sectorIndex * 7919);
    const star = this.createStar(rng);
    const planets = this.createPlanets(rng);
    const asteroids = this.createAsteroidBelt(rng);
    const anomalies = this.createAnomalySites(rng);
    const jumpGate = this.createJumpGate();
    const derelicts = this.createDerelictShips(rng);
    return {
      index: sectorIndex,
      name: `SECTOR ${sectorIndex} — ZERO DRIFT`,
      star,
      planets,
      asteroids,
      anomalies,
      jumpGate,
      derelicts,
    };
  }

  createStar(rng) {
    return {
      x: 0,
      y: 0,
      radius: rng.nextRange(110, 150),
      name: 'HELIOS PRIME',
      heatRadius: STAR_HEAT_RADIUS,
    };
  }

  createPlanets(rng) {
    const count = rng.nextInt(3, 5);
    const planets = [];
    const usedNames = new Set();
    for (let i = 0; i < count; i += 1) {
      const [ringMin, ringMax] = PLANET_RINGS[i % PLANET_RINGS.length];
      const orbit = rng.nextRange(ringMin, ringMax);
      const theta = rng.nextFloat() * Math.PI * 2;
      let name = rng.pick(PLANET_NAMES);
      while (usedNames.has(name)) name = rng.pick(PLANET_NAMES);
      usedNames.add(name);
      const biome = rng.pick(BIOMES);
      planets.push({
        id: `planet-${i}`,
        name,
        biome,
        palette: BIOME_PALETTES[biome],
        x: Math.cos(theta) * orbit,
        y: Math.sin(theta) * orbit,
        orbit,
        theta,
        radius: rng.nextRange(PLANET_RADIUS_MIN, PLANET_RADIUS_MAX),
        ringed: biome === 'GAS-GIANT',
        scanned: false,
        artifact: null,
      });
    }
    return planets;
  }

  createAsteroidBelt(rng) {
    const belt = [];
    for (let i = 0; i < BELT_COUNT; i += 1) {
      const orbit = rng.nextRange(BELT_INNER, BELT_OUTER);
      const theta = rng.nextFloat() * Math.PI * 2;
      belt.push({
        id: `rock-${i}`,
        x: Math.cos(theta) * orbit,
        y: Math.sin(theta) * orbit,
        size: rng.nextRange(10, 26),
        spin: rng.nextRange(0, Math.PI * 2),
        mined: false,
      });
    }
    return belt;
  }

  createAnomalySites(rng) {
    const sites = [];
    const kinds = ['PRECURSOR MONOLITH', 'ANCIENT STATION RUINS', 'SIGNAL SPIRE'];
    let guard = 0;
    while (sites.length < ANOMALY_COUNT && guard < 400) {
      guard += 1;
      const theta = rng.nextFloat() * Math.PI * 2;
      const orbit = rng.nextRange(700, 1700);
      const x = Math.cos(theta) * orbit;
      const y = Math.sin(theta) * orbit;
      const farEnough = sites.every((s) => Math.hypot(s.x - x, s.y - y) >= ANOMALY_MIN_GAP);
      if (!farEnough) continue;
      sites.push({
        id: `anomaly-${sites.length}`,
        kind: kinds[sites.length % kinds.length],
        x,
        y,
        radius: 26,
        resolved: false,
      });
    }
    return sites;
  }

  createJumpGate() {
    return {
      x: Math.cos(JUMP_GATE_THETA) * JUMP_GATE_RADIUS,
      y: Math.sin(JUMP_GATE_THETA) * JUMP_GATE_RADIUS,
      radius: 34,
      theta: JUMP_GATE_THETA,
      active: false,
    };
  }

  createDerelictShips(rng) {
    const derelicts = [];
    for (let i = 0; i < 2; i += 1) {
      const theta = rng.nextFloat() * Math.PI * 2;
      const orbit = rng.nextRange(600, 1600);
      derelicts.push({
        id: `derelict-${i}`,
        kind: 'DERELICT FREIGHTER',
        x: Math.cos(theta) * orbit,
        y: Math.sin(theta) * orbit,
        radius: 22,
        salvaged: false,
      });
    }
    return derelicts;
  }
}
