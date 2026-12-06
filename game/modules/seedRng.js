// DeterministicRNG — Mulberry32 seeded random numbers for AETHER DRIFTER.
// Every procedural choice in the game (sector layout, planet biomes, lore
// picks) draws from this class, never from Math.random, so the same master
// seed always builds the same sector.
export const MASTER_SEED = 20261204;

export class DeterministicRNG {
  constructor(seed = MASTER_SEED) {
    this.state = seed >>> 0;
  }

  // Mulberry32 core step: returns a float in [0, 1).
  nextFloat() {
    this.state = (this.state + 0x6d2b79f5) >>> 0;
    let t = this.state;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  }

  // Float in [min, max).
  nextRange(min, max) {
    return min + this.nextFloat() * (max - min);
  }

  // Integer in [min, max] inclusive.
  nextInt(min, max) {
    return Math.floor(this.nextRange(min, max + 1));
  }

  // One element of a non-empty array, uniformly.
  pick(array) {
    return array[Math.floor(this.nextFloat() * array.length)];
  }

  // Weighted pick: entries are [value, weight] pairs.
  pickWeighted(pairs) {
    let total = 0;
    for (const [, weight] of pairs) total += weight;
    let roll = this.nextFloat() * total;
    for (const [value, weight] of pairs) {
      roll -= weight;
      if (roll <= 0) return value;
    }
    return pairs[pairs.length - 1][0];
  }

  // Stable hash of a coordinate pair, for per-object jitter that does not
  // depend on generation order.
  hashCoords(x, y) {
    let h = (Math.floor(x * 1000) ^ Math.floor(y * 1000) ^ MASTER_SEED) >>> 0;
    h = Math.imul(h ^ (h >>> 16), 0x45d9f3b);
    h = Math.imul(h ^ (h >>> 16), 0x45d9f3b);
    return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
  }
}
