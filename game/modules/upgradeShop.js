// UpgradeManager — the ship upgrade shop (U key / station panel).
// Four upgrades, three levels each, costs from the design doc. Buying applies
// the new stats to the ShipController immediately; the shop never grants
// credit, it only spends it. Variant F: level 2 needs STATION STOCK tier 1
// (100 ore deposited), level 3 needs tier 2 (250 ore) — the tier check
// runs before the credit check, and only when a stock ledger is passed.
export const UPGRADES = [
  {
    id: 'thruster',
    name: 'THRUSTER EFFICIENCY',
    blurb: '-20% fuel burn per level',
    costs: [120, 250, 420],
    maxLevel: 3,
  },
  {
    id: 'scanner',
    name: 'DEEP-CORE SCANNER',
    blurb: 'Faster scans, +50px range per level',
    costs: [100, 220, 380],
    maxLevel: 3,
  },
  {
    id: 'hull',
    name: 'REINFORCED ALLOY HULL',
    blurb: '+50 max hull per level, full repair',
    costs: [110, 240, 400],
    maxLevel: 3,
  },
  {
    id: 'cargo',
    name: 'EXPANDED CARGO & TANK',
    blurb: '+40 fuel, +175 cargo per level',
    costs: [130, 260, 430],
    maxLevel: 3,
  },
];

export class UpgradeManager {
  constructor() {
    this.levels = { thruster: 0, scanner: 0, hull: 0, cargo: 0 };
  }

  // The stock tier the next level of this upgrade needs: level 1 is
  // always open, level 2 needs tier 1, level 3 needs tier 2.
  tierNeededFor(level) {
    return level <= 0 ? 0 : level;
  }

  getAvailableUpgrades(stock = null) {
    return UPGRADES.map((def) => {
      const level = this.levels[def.id];
      const maxed = level >= def.maxLevel;
      const tierNeeded = maxed ? null : this.tierNeededFor(level);
      const locked = !maxed && stock !== null && stock.tier < tierNeeded;
      return {
        ...def,
        level,
        maxed,
        tierNeeded,
        locked,
        lockReason: locked ? `STOCK TIER ${tierNeeded}` : null,
        cost: maxed ? null : def.costs[level],
      };
    });
  }

  canAfford(upgradeId, credits, stock = null) {
    const def = UPGRADES.find((u) => u.id === upgradeId);
    if (!def) return false;
    const level = this.levels[upgradeId];
    if (level >= def.maxLevel) return false;
    if (stock !== null && stock.tier < this.tierNeededFor(level)) return false;
    return credits >= def.costs[level];
  }

  purchaseUpgrade(upgradeId, ship, stock = null) {
    const def = UPGRADES.find((u) => u.id === upgradeId);
    if (!def) return { ok: false, reason: 'unknown upgrade' };
    const level = this.levels[upgradeId];
    if (level >= def.maxLevel) return { ok: false, reason: 'already maxed' };
    const tierNeeded = this.tierNeededFor(level);
    if (stock !== null && stock.tier < tierNeeded) {
      return { ok: false, reason: `needs stock tier ${tierNeeded}` };
    }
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
    return [2.0, 1.4, 0.9, 0.6][this.levels.scanner];
  }

  get scanRangeBonus() {
    return this.levels.scanner * 50;
  }
}
