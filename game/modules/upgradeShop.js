// UpgradeManager — the ship upgrade shop (U key / station panel).
// Four upgrades, three levels each, costs from the design doc. Buying applies
// the new stats to the ShipController immediately; the shop never grants
// credit, it only spends it.
export const UPGRADES = [
  {
    id: 'thruster',
    name: 'THRUSTER EFFICIENCY',
    blurb: '-20% fuel burn per level',
    costs: [120, 250],
    maxLevel: 2,
  },
  {
    id: 'scanner',
    name: 'DEEP-CORE SCANNER',
    blurb: 'Faster scans, +50px range per level',
    costs: [100, 220],
    maxLevel: 2,
  },
  {
    id: 'hull',
    name: 'REINFORCED ALLOY HULL',
    blurb: '+50 max hull per level, full repair',
    costs: [110, 240],
    maxLevel: 2,
  },
  {
    id: 'cargo',
    name: 'EXPANDED CARGO & TANK',
    blurb: '+40 fuel, +175 cargo per level',
    costs: [130, 260],
    maxLevel: 2,
  },
];

export class UpgradeManager {
  constructor() {
    this.levels = { thruster: 0, scanner: 0, hull: 0, cargo: 0 };
  }

  getAvailableUpgrades() {
    return UPGRADES.map((def) => {
      const level = this.levels[def.id];
      const maxed = level >= def.maxLevel;
      return {
        ...def,
        level,
        maxed,
        cost: maxed ? null : def.costs[level],
      };
    });
  }

  canAfford(upgradeId, credits) {
    const def = UPGRADES.find((u) => u.id === upgradeId);
    if (!def) return false;
    const level = this.levels[upgradeId];
    if (level >= def.maxLevel) return false;
    return credits >= def.costs[level];
  }

  purchaseUpgrade(upgradeId, ship) {
    const def = UPGRADES.find((u) => u.id === upgradeId);
    if (!def) return { ok: false, reason: 'unknown upgrade' };
    const level = this.levels[upgradeId];
    if (level >= def.maxLevel) return { ok: false, reason: 'already maxed' };
    const cost = def.costs[level];
    if (ship.credits < cost) return { ok: false, reason: 'not enough credits' };
    ship.credits -= cost;
    this.levels[upgradeId] = level + 1;
    this.applyShipStats(ship);
    if (upgradeId === 'hull') ship.hull = ship.hullMax;
    return { ok: true, cost, level: level + 1, name: def.name };
  }

  applyShipStats(ship) {
    ship.applyUpgradeStats(this.levels);
  }

  // Scanner timing/range for the current scanner level.
  get scanSeconds() {
    return [2.0, 1.4, 0.9][this.levels.scanner];
  }

  get scanRangeBonus() {
    return this.levels.scanner * 50;
  }
}
