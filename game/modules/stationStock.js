// StationStock — the STATION ZERO deposit ledger for AETHER DRIFTER.
// One clear job: ore the player deposits fills the stock bar, and each
// threshold opens the next upgrade tier. Pure state: no clock, no
// randomness, no rendering — the same deposits always give the same tier.
// Deposit is a 25-ore lot (KeyG). Level 2 needs STOCK tier 1 (100 ore),
// level 3 needs STOCK tier 2 (250 ore); level 1 is always open.
export const STOCK_DEPOSIT_CHUNK = 25;
export const STOCK_TIERS = [
  { deposit: 100, name: 'SUPPLY LINE' },
  { deposit: 250, name: 'GUILD CHARTER' },
];
export const STOCK_MAX_DEPOSIT = 250;

export class StationStock {
  constructor() {
    this.deposited = 0;
    this.tier = 0;
  }

  tierFor(deposited) {
    let tier = 0;
    for (const t of STOCK_TIERS) {
      if (deposited >= t.deposit) tier += 1;
    }
    return tier;
  }

  get nextThreshold() {
    return this.tier >= STOCK_TIERS.length ? null : STOCK_TIERS[this.tier].deposit;
  }

  // Fraction of the 250-ore bar that is filled (capped at 1).
  get progress() {
    return Math.max(0, Math.min(1, this.deposited / STOCK_MAX_DEPOSIT));
  }

  // Compact HUD label, e.g. "125/250 T1", "60/100 T0", "250/250 MAX".
  get barLabel() {
    const next = this.nextThreshold;
    if (next === null) return `${this.deposited}/${STOCK_MAX_DEPOSIT} MAX`;
    return `${this.deposited}/${next} T${this.tier}`;
  }

  get currentTierName() {
    return this.tier === 0 ? null : STOCK_TIERS[this.tier - 1].name;
  }

  // The stock tier a given upgrade level needs: L1 none, L2 tier 1, L3 tier 2.
  tierNeededForLevel(level) {
    if (level <= 1) return 0;
    if (level === 2) return 1;
    return 2;
  }

  // Deposit one 25-ore lot from the ship. Returns a result object the
  // caller turns into a banner / discovery-log line.
  deposit(ship) {
    if (ship.ore < STOCK_DEPOSIT_CHUNK) {
      return { ok: false, reason: 'not enough ore' };
    }
    ship.ore -= STOCK_DEPOSIT_CHUNK;
    this.deposited += STOCK_DEPOSIT_CHUNK;
    const tier = this.tierFor(this.deposited);
    const tierUp = tier > this.tier;
    const tierName = tierUp ? STOCK_TIERS[tier - 1].name : null;
    this.tier = tier;
    return {
      ok: true,
      amount: STOCK_DEPOSIT_CHUNK,
      deposited: this.deposited,
      tier: this.tier,
      tierUp,
      tierName,
    };
  }
}
