// ScannerSystem — target lock, scan beam, discovery log and missions.
// Scan loop: lock a target in range -> hold the beam -> discovery resolves
// into resources plus a lore fragment in the log. The log keeps the 6 most
// recent entries; missions track the three-step campaign.
import { SHIP_BALANCE } from './shipController.js';
import { BEACON_LORE, TRAFFIC_BEACON_REWARD_CR } from './trafficSystem.js';

export const MISSIONS = [
  { id: 'survey', name: 'SECTOR SURVEY', goal: 'Scan 3 planets', target: 3 },
  { id: 'trail', name: 'PRECURSOR TRAIL', goal: 'Recover 3 artifacts', target: 3 },
  { id: 'synthesis', name: 'AETHER SYNTHESIS', goal: 'Hold 500 CR, reach the Core Jump Gate', target: 1 },
];

const LORE_FRAGMENTS = [
  'Glyphs older than the star chart. They count the same three moons we do.',
  'A dead language, still warm. The monolith hums at 41 hertz when scanned.',
  'The builders left no bodies — only doors, all of them open inward.',
  'Star-chart etched in crystal: this sector was a harbour, not a frontier.',
  'A log entry, untranslated: "We were never the first crew here."',
  'The alloy remembers being a ship. It folds back when the beam touches it.',
];

const SCAN_REWARDS = {
  asteroid: { oreMin: 35, oreMax: 60 },
  anomaly: { credits: 80, artifacts: 1 },
  surfaceSite: { ore: 90, credits: 120 },
  derelict: { fuel: 20, credits: 65 },
};

export class ScannerSystem {
  constructor(rng) {
    this.rng = rng;
    this.scanTarget = null; // { kind, ref, label }
    this.scanProgress = 0;
    this.scanning = false;
    this.discoveryLog = [];
    this.planetsScanned = 0;
    this.artifactsFound = 0;
    this.clockMinutes = 14 * 60 + 2; // in-fiction clock starts 14:02
    this.missionIndex = 0;
    this.loreIndex = 0;
  }

  // In-fiction clock, advanced one minute per discovery.
  nextTimestamp() {
    const minutes = this.clockMinutes;
    this.clockMinutes += 1;
    const hours = Math.floor(minutes / 60) % 24;
    const mins = minutes % 60;
    return `${String(hours).padStart(2, '0')}:${String(mins).padStart(2, '0')}`;
  }

  appendLogEntry(text) {
    const entry = `[${this.nextTimestamp()}] ${text}`;
    this.discoveryLog.unshift(entry);
    if (this.discoveryLog.length > 6) this.discoveryLog.length = 6;
    return entry;
  }

  // Screenshot presets reset the log so a shot renders the same entries
  // whether or not live play ran before it.
  clearLog() {
    this.discoveryLog = [];
  }

  // Nearest scannable thing inside the scan range, or null.
  lockTarget(ship, sector) {
    const range = SHIP_BALANCE.scanRange;
    const candidates = [];
    for (const planet of sector.planets) {
      if (!planet.scanned) {
        candidates.push({ kind: 'planet', ref: planet, label: planet.name, dist: Math.hypot(planet.x - ship.x, planet.y - ship.y) - planet.radius });
      }
    }
    for (const rock of sector.asteroids) {
      if (!rock.mined) {
        candidates.push({ kind: 'asteroid', ref: rock, label: 'MINERAL ASTEROID', dist: Math.hypot(rock.x - ship.x, rock.y - ship.y) });
      }
    }
    for (const site of sector.anomalies) {
      if (!site.resolved) {
        candidates.push({ kind: 'anomaly', ref: site, label: site.kind, dist: Math.hypot(site.x - ship.x, site.y - ship.y) });
      }
    }
    for (const wreck of sector.derelicts) {
      if (!wreck.salvaged) {
        candidates.push({ kind: 'derelict', ref: wreck, label: wreck.kind, dist: Math.hypot(wreck.x - ship.x, wreck.y - ship.y) });
      }
    }
    // Variant A: nav beacons are scannable — charting one pays a small lane
    // toll in credits and logs the lane's story.
    if (sector.traffic) {
      for (const beacon of sector.traffic.beacons) {
        if (!beacon.charted) {
          candidates.push({ kind: 'beacon', ref: beacon, label: beacon.id, dist: Math.hypot(beacon.x - ship.x, beacon.y - ship.y) });
        }
      }
    }
    candidates.sort((a, b) => a.dist - b.dist);
    const best = candidates[0];
    if (best && best.dist <= range) return best;
    return null;
  }

  startScan(target) {
    this.scanTarget = target;
    this.scanProgress = 0;
    this.scanning = true;
  }

  cancelScan() {
    this.scanning = false;
    this.scanTarget = null;
    this.scanProgress = 0;
  }

  // Advance the beam by dt seconds. Returns a discovery object when the
  // scan completes, otherwise null. scanSeconds come from the upgrade level.
  advanceScan(dt, ship, scanSeconds) {
    if (!this.scanning || !this.scanTarget) return null;
    this.scanProgress += dt / scanSeconds;
    if (this.scanProgress < 1) return null;
    this.scanning = false;
    const target = this.scanTarget;
    this.scanTarget = null;
    this.scanProgress = 0;
    ship.consumeFuel(SHIP_BALANCE.scanFuel);
    return this.resolveDiscovery(target, ship);
  }

  resolveDiscovery(target, ship) {
    const { kind, ref, label } = target;
    if (kind === 'planet') {
      ref.scanned = true;
      this.planetsScanned += 1;
      const lore = LORE_FRAGMENTS[this.loreIndex % LORE_FRAGMENTS.length];
      this.loreIndex += 1;
      const entry = this.appendLogEntry(`Scanned ${label}: ${ref.biome} world — ${lore}`);
      this.checkMissionProgress(ship);
      return { kind, label, entry, ore: 0, credits: 0, artifacts: 0, lore };
    }
    if (kind === 'asteroid') {
      ref.mined = true;
      const ore = this.rng.nextInt(SCAN_REWARDS.asteroid.oreMin, SCAN_REWARDS.asteroid.oreMax);
      const taken = ship.addOre(ore);
      const entry = this.appendLogEntry(`Mined asteroid: +${taken} Xeno-Ore (cargo ${Math.round(ship.ore)}/${ship.cargoMax})`);
      return { kind, label, entry, ore: taken, credits: 0, artifacts: 0, lore: null };
    }
    if (kind === 'anomaly') {
      ref.resolved = true;
      this.artifactsFound += 1;
      ship.artifacts += 1;
      ship.addCredits(SCAN_REWARDS.anomaly.credits);
      const lore = LORE_FRAGMENTS[this.loreIndex % LORE_FRAGMENTS.length];
      this.loreIndex += 1;
      const entry = this.appendLogEntry(`${label} resolved: +${SCAN_REWARDS.anomaly.credits} CR, artifact ${this.artifactsFound}/3 — ${lore}`);
      this.checkMissionProgress(ship);
      return { kind, label, entry, ore: 0, credits: SCAN_REWARDS.anomaly.credits, artifacts: 1, lore };
    }
    if (kind === 'derelict') {
      ref.salvaged = true;
      ship.fuel = Math.min(ship.fuelMax, ship.fuel + SCAN_REWARDS.derelict.fuel);
      ship.addCredits(SCAN_REWARDS.derelict.credits);
      const entry = this.appendLogEntry(`Salvaged ${label}: +${SCAN_REWARDS.derelict.fuel} fuel, +${SCAN_REWARDS.derelict.credits} CR`);
      return { kind, label, entry, ore: 0, credits: SCAN_REWARDS.derelict.credits, artifacts: 0, lore: null };
    }
    if (kind === 'beacon') {
      ref.charted = true;
      ship.addCredits(TRAFFIC_BEACON_REWARD_CR);
      const lore = BEACON_LORE[this.loreIndex % BEACON_LORE.length];
      this.loreIndex += 1;
      const entry = this.appendLogEntry(`Beacon ${label} charted on ${ref.laneName}: +${TRAFFIC_BEACON_REWARD_CR} CR — ${lore}`);
      return { kind, label, entry, ore: 0, credits: TRAFFIC_BEACON_REWARD_CR, artifacts: 0, lore };
    }
    return null;
  }

  // Rover surface-site pickup: the rover reaches a glowing artefact.
  resolveSurfaceSite(ship, planet) {
    const taken = ship.addOre(SCAN_REWARDS.surfaceSite.ore);
    ship.addCredits(SCAN_REWARDS.surfaceSite.credits);
    ship.artifacts += 1;
    this.artifactsFound += 1;
    const lore = LORE_FRAGMENTS[this.loreIndex % LORE_FRAGMENTS.length];
    this.loreIndex += 1;
    const entry = this.appendLogEntry(`Surface cache on ${planet.name}: +${taken} ore, +${SCAN_REWARDS.surfaceSite.credits} CR — ${lore}`);
    this.checkMissionProgress(ship);
    return { kind: 'surfaceSite', label: planet.name, entry, ore: taken, credits: SCAN_REWARDS.surfaceSite.credits, artifacts: 1, lore };
  }

  checkMissionProgress(ship) {
    const mission = MISSIONS[this.missionIndex];
    if (!mission) return;
    if (mission.id === 'survey' && this.planetsScanned >= mission.target) {
      this.appendLogEntry('MISSION COMPLETE: Sector Survey — all three planets charted.');
      this.missionIndex = 1;
    } else if (mission.id === 'trail' && this.artifactsFound >= mission.target) {
      this.appendLogEntry('MISSION COMPLETE: Precursor Trail — the monoliths form a star map.');
      this.missionIndex = 2;
    }
  }

  get currentMission() {
    return MISSIONS[Math.min(this.missionIndex, MISSIONS.length - 1)];
  }

  get missionProgressText() {
    const mission = this.currentMission;
    if (mission.id === 'survey') return `${this.planetsScanned}/${mission.target} planets`;
    if (mission.id === 'trail') return `${this.artifactsFound}/${mission.target} artifacts`;
    return 'gate pending';
  }

  get missionComplete() {
    return this.missionIndex >= MISSIONS.length;
  }
}
