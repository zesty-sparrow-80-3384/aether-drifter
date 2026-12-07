// TrafficSystem — trade lanes, nav beacons and hauler traffic for AETHER DRIFTER.
// One clear job: the living sector. Lanes are straight runs between real
// sector points (the star, planets, the jump gate); beacons mark them; two
// haulers run each lane on a ping-pong schedule that is a pure function of
// game time, so a frozen screenshot preset always shows the same ships in
// the same places and live play always shows them moving. Nothing here reads
// the clock or Math.random: lanes and beacons come from the master seed.
import { DeterministicRNG, MASTER_SEED } from './seedRng.js';

export const TRAFFIC_LANE_COUNT = 3;
export const TRAFFIC_BEACONS_PER_LANE = 3;
export const TRAFFIC_HAULERS_PER_LANE = 2;
export const TRAFFIC_BEACON_COUNT = TRAFFIC_LANE_COUNT * TRAFFIC_BEACONS_PER_LANE;
export const TRAFFIC_HAULER_COUNT = TRAFFIC_LANE_COUNT * TRAFFIC_HAULERS_PER_LANE;
export const TRAFFIC_BEACON_REWARD_CR = 15;

// Lane endpoints are resolved from the sector at construction: star,
// planets by index (clamped — sector 0 always holds 4 planets for this
// seed), and the jump gate. Lanes were chosen so each one crosses at least
// one screenshot preset's frame: lane 0 runs through shot 1, lane 2 through
// shot 2, lane 1 past shot 4's orbit.
const LANE_DEFS = [
  { id: 'lane-0', name: 'HELIOS–GOLIATH RUN', from: 'star', to: 'planet-0' },
  { id: 'lane-1', name: 'SYLVAN GATE LINE', from: 'planet-1', to: 'gate' },
  { id: 'lane-2', name: 'BELT CROSSING', from: 'planet-1', to: 'planet-3' },
];

const HAULER_NAMES = ['MULE-7', 'KITE', 'LONG HAUL', 'OX', 'FERRY-2', 'TUG-9'];

export const BEACON_LORE = [
  'Lane toll paid in full — the convoy keeps this run lit.',
  'Beacon log: three haulers passed since dawn, none turned back.',
  'Old lane, new lights — the Guild still sweeps this route nightly.',
];

export class TrafficSystem {
  constructor(sector) {
    this.sector = sector;
    const rng = new DeterministicRNG(MASTER_SEED + 31);
    this.lanes = LANE_DEFS.map((def, laneIndex) => {
      const a = this.resolvePoint(def.from);
      const b = this.resolvePoint(def.to);
      // Lane endpoints are bodies with a radius: the lane stops short of
      // the body surface (radius + 24px) so no hauler or beacon can sit on
      // top of a star or planet disc — variant A parked one hauler on the
      // star core and one on GOLIATH's limb. Beacons and haulers below use
      // the shortened endpoints, so they stay on the open lane.
      const dx = b.x - a.x;
      const dy = b.y - a.y;
      const len = Math.hypot(dx, dy);
      const ux = dx / len;
      const uy = dy / len;
      const ax = a.x + ux * (a.radius + 24);
      const ay = a.y + uy * (a.radius + 24);
      const bx = b.x - ux * (b.radius + 24);
      const by = b.y - uy * (b.radius + 24);
      const length = Math.hypot(bx - ax, by - ay);
      const angle = Math.atan2(by - ay, bx - ax);
      // Beacons at quarters of the run, stepped a little off the line so
      // they read as markers beside the lane, not dots on it.
      const beacons = [0.25, 0.5, 0.75].map((t, i) => {
        const off = rng.nextRange(-18, 18);
        const px = -Math.sin(angle) * off;
        const py = Math.cos(angle) * off;
        return {
          id: `BCN-${String(laneIndex * TRAFFIC_BEACONS_PER_LANE + i + 1).padStart(2, '0')}`,
          laneId: def.id,
          laneName: def.name,
          x: ax + (bx - ax) * t + px,
          y: ay + (by - ay) * t + py,
          charted: false,
        };
      });
      // Two haulers a half-cycle apart, so one is always somewhere mid-lane.
      const haulers = [0, 1].map((i) => ({
        id: `hauler-${laneIndex}-${i}`,
        name: HAULER_NAMES[(laneIndex * TRAFFIC_HAULERS_PER_LANE + i) % HAULER_NAMES.length],
        laneIndex,
        speed: rng.nextRange(30, 45), // px per second along the lane
        offset: i * length, // half a ping-pong cycle apart
      }));
      return {
        id: def.id,
        name: def.name,
        ax,
        ay,
        bx,
        by,
        length,
        angle,
        beacons,
        haulers,
      };
    });
    this.beacons = this.lanes.flatMap((lane) => lane.beacons);
    this.haulers = this.lanes.flatMap((lane) => lane.haulers);
  }

  resolvePoint(ref) {
    if (ref === 'star') return { x: this.sector.star.x, y: this.sector.star.y, radius: this.sector.star.radius };
    if (ref === 'gate') return { x: this.sector.jumpGate.x, y: this.sector.jumpGate.y, radius: 34 };
    if (ref.startsWith('planet-')) {
      const index = Math.min(Number(ref.slice('planet-'.length)), this.sector.planets.length - 1);
      const planet = this.sector.planets[index];
      return { x: planet.x, y: planet.y, radius: planet.radius };
    }
    return { x: 0, y: 0, radius: 0 };
  }

  // Where a hauler is at game time `timeMs`: out along its lane and back,
  // a triangle wave over a 2x-length cycle. Pure function of time.
  haulerPosition(hauler, timeMs) {
    const lane = this.lanes[hauler.laneIndex];
    const cycle = 2 * lane.length;
    const d = (((timeMs / 1000) * hauler.speed + hauler.offset) % cycle + cycle) % cycle;
    const along = d <= lane.length ? d : cycle - d;
    const u = along / lane.length;
    const returning = d > lane.length;
    return {
      x: lane.ax + (lane.bx - lane.ax) * u,
      y: lane.ay + (lane.by - lane.ay) * u,
      angle: lane.angle + (returning ? Math.PI : 0),
    };
  }

  // All haulers with their current positions, for the renderer and minimap.
  haulerPositions(timeMs) {
    return this.haulers.map((hauler) => ({ hauler, ...this.haulerPosition(hauler, timeMs) }));
  }

  // Nearest uncharted beacon inside range, or null — the scanner's target.
  nearestBeacon(ship, range) {
    let best = null;
    let bestDist = Infinity;
    for (const beacon of this.beacons) {
      if (beacon.charted) continue;
      const dist = Math.hypot(beacon.x - ship.x, beacon.y - ship.y);
      if (dist < bestDist) { bestDist = dist; best = beacon; }
    }
    if (best && bestDist <= range) return { beacon: best, dist: bestDist };
    return null;
  }
}
