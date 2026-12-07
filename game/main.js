// SpaceExplorationGame — AETHER DRIFTER: SECTOR ZERO.
// Owns the loop, input and the scan -> travel -> extract -> lore core loop.
// Space mode: mouse steers the nose, W/S thrust, Shift boost, Space scans,
// E lands near a planet, G deposits ore to STATION ZERO. Surface mode: A/D
// drive the rover, Space scans the artefact, E lifts off. M opens the star
// map, U the upgrade shop.
// ?preset=shot1..shot4 sets a fixed debug scene for screenshots only;
// normal play never reads a preset.
import { DeterministicRNG, MASTER_SEED } from './modules/seedRng.js';
import { GalaxyGenerator } from './modules/galaxyGen.js';
import { ShipController, SHIP_BALANCE } from './modules/shipController.js';
import { ScannerSystem } from './modules/scannerSystem.js';
import { TrafficSystem } from './modules/trafficSystem.js';
import { StationStock } from './modules/stationStock.js';
import { UpgradeManager } from './modules/upgradeShop.js';
import { ProceduralAudio } from './modules/audioSynth.js';
import { RenderEngine } from './modules/renderEngine.js';

const VIEW_W = 1280;
const VIEW_H = 480;

export class SpaceExplorationGame {
  constructor(canvas) {
    this.canvas = canvas;
    this.rng = new DeterministicRNG(MASTER_SEED);
    this.galaxy = new GalaxyGenerator(MASTER_SEED);
    this.sector = this.galaxy.generateSector(0);
    // Variant A: trade lanes + beacons + haulers, attached to the sector so
    // the scanner, renderer and minimap all read the same traffic.
    this.traffic = new TrafficSystem(this.sector);
    this.sector.traffic = this.traffic;
    this.ship = new ShipController();
    this.scanner = new ScannerSystem(new DeterministicRNG(MASTER_SEED + 7));
    // Variant F: the STATION ZERO deposit ledger — deposited ore fills the
    // stock bar and each threshold opens the next upgrade tier.
    this.stock = new StationStock();
    this.upgrades = new UpgradeManager();
    this.audio = new ProceduralAudio();
    this.renderer = new RenderEngine(canvas);
    this.camera = { x: -800, y: -310 };
    this.keys = new Set();
    this.mouse = { x: VIEW_W / 2, y: VIEW_H / 2 };
    this.showMap = false;
    this.showUpgrades = false;
    this.banner = null;
    this.bannerUntil = 0;
    this.surfaceSite = null;
    this.time = 0;
    this.frozenTime = null;
    this.preset = null;
    this.lastTimestamp = 0;
    this.running = false;
    this.discoveryFlash = null;
  }

  initGame() {
    const params = new URLSearchParams(window.location.search);
    this.preset = params.get('preset');
    this.bindInput();
    if (this.preset) this.applyPreset(this.preset);
    this.running = true;
    requestAnimationFrame((t) => this.gameLoop(t));
  }

  bindInput() {
    window.addEventListener('keydown', (event) => {
      this.audio.unlockAudio();
      if (event.repeat) return;
      this.keys.add(event.code);
      this.handleInput(event.code, event);
    });
    window.addEventListener('keyup', (event) => {
      this.keys.delete(event.code);
    });
    window.addEventListener('mousemove', (event) => {
      const rect = this.canvas.getBoundingClientRect();
      this.mouse.x = event.clientX - rect.left;
      this.mouse.y = event.clientY - rect.top;
    });
    window.addEventListener('mousedown', (event) => {
      this.audio.unlockAudio();
      const rect = this.canvas.getBoundingClientRect();
      this.mouse.x = event.clientX - rect.left;
      this.mouse.y = event.clientY - rect.top;
      this.handleClick(this.mouse.x, this.mouse.y);
    });
    window.addEventListener('blur', () => this.keys.clear());
  }

  handleInput(code, event) {
    if (code === 'KeyM') {
      this.showMap = !this.showMap;
      if (this.showMap) this.showUpgrades = false;
      return;
    }
    if (code === 'KeyU') {
      this.showUpgrades = !this.showUpgrades;
      if (this.showUpgrades) this.showMap = false;
      return;
    }
    if (code === 'KeyE') {
      if (this.ship.mode === 'SPACE') this.tryLand();
      else this.liftOff();
      return;
    }
    if (code === 'KeyG') {
      this.tryDeposit();
      return;
    }
    if (code === 'Space') {
      event.preventDefault();
      this.tryScan();
      return;
    }
    if (this.showUpgrades && ['Digit1', 'Digit2', 'Digit3', 'Digit4'].includes(code)) {
      const ids = ['thruster', 'scanner', 'hull', 'cargo'];
      this.buyUpgrade(ids[Number(code.slice(-1)) - 1]);
    }
  }

  handleClick(x, y) {
    if (this.showUpgrades) {
      const panelX = this.showMap ? 660 : 340;
      const panelW = this.showMap ? 560 : 600;
      if (x >= panelX + 20 && x <= panelX + panelW - 20) {
        const index = Math.floor((y - 128) / 68);
        const ids = ['thruster', 'scanner', 'hull', 'cargo'];
        if (index >= 0 && index < 4) this.buyUpgrade(ids[index]);
      }
      return;
    }
    if (this.showMap) {
      // Clicking a sector node jumps there for 25 fuel.
      const nodes = [
        { x: 180, y: 180, dx: -320, dy: -140 },
        { x: 340, y: 140, dx: 900, dy: -600 },
        { x: 460, y: 260, dx: 1300, dy: 900 },
        { x: 300, y: 340, dx: 1308, dy: 1308 },
      ];
      for (const node of nodes) {
        if (Math.hypot(x - node.x, y - node.y) <= 22) {
          this.jumpToNode(node);
          return;
        }
      }
      return;
    }
    this.tryScan();
  }

  jumpToNode(node) {
    if (this.ship.fuel < SHIP_BALANCE.jumpFuel) {
      this.setBanner('NOT ENOUGH FUEL FOR THE JUMP — 25 FUEL NEEDED');
      this.audio.triggerAlertTone();
      return;
    }
    this.ship.consumeFuel(SHIP_BALANCE.jumpFuel);
    this.ship.x = node.dx;
    this.ship.y = node.dy;
    this.ship.vx = 0;
    this.ship.vy = 0;
    this.showMap = false;
    this.audio.triggerJumpWarp();
    this.scanner.appendLogEntry(`Jump complete — new chart region, fuel -${SHIP_BALANCE.jumpFuel}.`);
  }

  tryLand() {
    const { planet, distance } = this.ship.nearestPlanet(this.sector.planets);
    if (planet && distance <= SHIP_BALANCE.landingRange) {
      this.ship.enterSurfaceMode(planet);
      this.surfaceSite = { x: 200, collected: false };
      this.scanner.appendLogEntry(`Landed on ${planet.name} — rover deployed, artefact signal ahead.`);
      this.audio.triggerDiscoveryChime();
    } else {
      this.setBanner('NO LANDABLE WORLD IN RANGE — FLY CLOSER TO A PLANET');
    }
  }

  liftOff() {
    this.ship.exitSurfaceMode();
    this.surfaceSite = null;
    this.scanner.appendLogEntry('Liftoff — back in deep space, rover stowed.');
  }

  tryScan() {
    if (this.scanner.scanning) return;
    if (this.ship.mode === 'SURFACE_ROVER') {
      this.scanSurfaceSite();
      return;
    }
    const target = this.scanner.lockTarget(this.ship, this.sector);
    if (!target) {
      this.setBanner('NOTHING IN SCAN RANGE — FLY CLOSER (180px)');
      return;
    }
    this.scanner.startScan(target);
    this.audio.triggerScanPulse();
  }

  scanSurfaceSite() {
    if (!this.surfaceSite || this.surfaceSite.collected) return;
    const dist = Math.abs(this.surfaceSite.x - this.ship.roverX);
    if (dist > 120) {
      this.setBanner('ARTIFACT OUT OF SCAN RANGE — DRIVE CLOSER');
      return;
    }
    this.surfaceSite.collected = true;
    const discovery = this.scanner.resolveSurfaceSite(this.ship, this.ship.landedPlanet);
    this.audio.triggerDiscoveryChime();
    this.setBanner(`ARTIFACT RECOVERED  +${discovery.ore} ORE  +${discovery.credits} CR`);
  }

  // Deposit one 25-ore lot to STATION ZERO (KeyG). Fills the stock bar;
  // each threshold opens the next upgrade tier. Works in both modes — the
  // beam is remote, the rover does not need to lift off first.
  tryDeposit() {
    const result = this.stock.deposit(this.ship);
    if (!result.ok) {
      this.setBanner('NOT ENOUGH ORE TO DEPOSIT — 25 ORE PER LOT');
      this.audio.triggerAlertTone();
      return;
    }
    this.scanner.appendLogEntry(`Deposited 25 ore — STATION STOCK ${result.deposited}/250.`);
    if (result.tierUp) {
      this.setBanner(`STOCK TIER ${result.tier} — ${result.tierName} — NEXT UPGRADE LEVEL UNLOCKED`);
      this.scanner.appendLogEntry(`STOCK TIER ${result.tier} reached — ${result.tierName}. Next upgrade level unlocked.`);
      this.audio.triggerDiscoveryChime();
    }
  }

  buyUpgrade(upgradeId) {
    const result = this.upgrades.purchaseUpgrade(upgradeId, this.ship, this.stock);
    if (result.ok) {
      this.scanner.appendLogEntry(`Upgrade installed: ${result.name} Lv${result.level} (-${result.cost} CR).`);
      this.audio.triggerDiscoveryChime();
    } else {
      this.setBanner(`UPGRADE FAILED — ${result.reason.toUpperCase()}`);
      this.audio.triggerAlertTone();
    }
  }

  setBanner(text) {
    this.banner = text;
    this.bannerUntil = this.time + 2600;
  }

  gameLoop(timestamp) {
    if (!this.running) return;
    const dt = Math.min(0.05, (timestamp - (this.lastTimestamp || timestamp)) / 1000 || 0.016);
    this.lastTimestamp = timestamp;
    if (this.frozenTime === null) this.time += dt * 1000;
    // Presets are frozen scenes: no physics, no scan advance, so the shot
    // the builder captures is the shot the preset describes.
    if (this.frozenTime === null) this.update(dt);
    this.renderer.render({
      sector: this.sector,
      ship: this.ship,
      scanner: this.scanner,
      upgrades: this.upgrades,
      stock: this.stock,
      camera: this.camera,
      mode: this.ship.mode,
      showMap: this.showMap,
      showUpgrades: this.showUpgrades,
      banner: this.banner && this.time < this.bannerUntil ? this.banner : null,
      surfaceSite: this.surfaceSite,
      time: this.frozenTime !== null ? this.frozenTime : this.time,
    });
    requestAnimationFrame((t) => this.gameLoop(t));
  }

  update(dt) {
    if (this.ship.isDead) {
      this.setBanner('SHIP LOST — HULL OR FUEL DEPLETED. RESTART TO FLY AGAIN.');
      return;
    }
    const input = {
      thrust: this.keys.has('KeyW') || this.keys.has('ArrowUp'),
      boost: this.keys.has('ShiftLeft') || this.keys.has('ShiftRight'),
      mouseX: this.mouse.x,
      mouseY: this.mouse.y,
      left: this.keys.has('KeyA') || this.keys.has('ArrowLeft'),
      right: this.keys.has('KeyD') || this.keys.has('ArrowRight'),
    };
    if (this.ship.mode === 'SPACE') {
      this.ship.updateSpaceFlight(dt, input, this.camera);
      for (const rock of this.sector.asteroids) {
        const damage = this.ship.checkAsteroidHit(rock);
        if (damage > 0) {
          this.scanner.appendLogEntry(`Asteroid strike! Hull -${damage}. Slow down in the belt.`);
          this.audio.triggerAlertTone();
        }
      }
      const heat = this.ship.checkStarHeat(this.sector.star, dt);
      if (heat > 0.5) this.setBanner('WARNING — STELLAR HEAT, HULL BURNING');
      if (this.scanner.scanning) {
        const discovery = this.scanner.advanceScan(dt, this.ship, this.upgrades.scanSeconds);
        if (discovery) {
          this.audio.triggerDiscoveryChime();
          if (discovery.ore > 0 || discovery.credits > 0) {
            this.setBanner(`DISCOVERY: ${discovery.label}  +${discovery.ore} ORE  +${discovery.credits} CR`);
          }
        }
      }
      // Camera follows the ship, clamped to the sector chart.
      const targetX = this.ship.x - VIEW_W / 2;
      const targetY = this.ship.y - VIEW_H / 2;
      this.camera.x += (targetX - this.camera.x) * Math.min(1, dt * 4);
      this.camera.y += (targetY - this.camera.y) * Math.min(1, dt * 4);
    } else {
      this.ship.updateRoverPhysics(dt, input);
    }
    this.audio.setThrusterHum(this.ship.thrusting, this.ship.boosting);
    // Mission 3 completes at the Core Jump Gate with 500 credits.
    if (this.scanner.missionIndex === 2 && this.ship.credits >= 500) {
      const gateDist = Math.hypot(this.sector.jumpGate.x - this.ship.x, this.sector.jumpGate.y - this.ship.y);
      if (gateDist < 120 && !this.sector.jumpGate.active) {
        this.sector.jumpGate.active = true;
        this.scanner.appendLogEntry('AETHER SYNTHESIS COMPLETE — Core Jump Gate active. Sector Zero is yours.');
        this.setBanner('MISSION COMPLETE — AETHER SYNTHESIS');
      }
    }
  }

  // ---------- screenshot presets (debug-only; never used in normal play) ----------

  applyPreset(name) {
    this.frozenTime = 12000;
    if (name === 'shot1') this.presetOrbit();
    else if (name === 'shot2') this.presetAnomalyScan();
    else if (name === 'shot3') this.presetSurfaceRover();
    else if (name === 'shot4') this.presetStarMapUpgrades();
  }

  presetOrbit() {
    // Ship mid-frame with GOLIATH's full disc at lower right and HELIOS
    // PRIME's disc just right of the resources panel — variant A framed the
    // star alone, the ship small, and GOLIATH only as a limb behind the log
    // panel, so the cover read as empty space. Camera (-450, 10) puts the
    // star at screen (450, -10), the ship at (700, 240) and GOLIATH at
    // (813, 337), clear of every HUD panel.
    this.ship.x = 250;
    this.ship.y = 250;
    this.ship.angle = 0.71; // nose toward GOLIATH
    this.ship.thrusting = true;
    this.ship.thrustPhase = 2.4;
    this.ship.fuel = 92.4;
    this.ship.hull = 100;
    this.ship.ore = 115;
    this.ship.credits = 240;
    this.stock.deposited = 125;
    this.stock.tier = 1;
    this.camera.x = -450;
    this.camera.y = 10;
    this.scanner.clearLog();
    this.scanner.appendLogEntry('Scanned AURELIA-IV: CRYO-CRYSTAL world.');
    this.scanner.appendLogEntry('HELIOS–GOLIATH traffic — beacons lit.');
    this.scanner.appendLogEntry('Deposited 25 ore — STATION STOCK 125/250.');
  }

  presetAnomalyScan() {
    // Ship inside the densest stretch of the asteroid belt (14 rocks in
    // frame), beam locked on the Precursor Monolith 110px away.
    this.ship.x = -14;
    this.ship.y = -1150;
    this.ship.angle = 0;
    this.ship.thrusting = false;
    this.ship.fuel = 78.0;
    this.ship.hull = 95;
    this.ship.ore = 160;
    this.ship.credits = 320;
    this.stock.deposited = 60;
    this.stock.tier = 0;
    const monolith = this.sector.anomalies[0];
    monolith.x = this.ship.x + 110;
    monolith.y = this.ship.y;
    monolith.kind = 'PRECURSOR MONOLITH';
    this.camera.x = this.ship.x - VIEW_W / 2;
    this.camera.y = this.ship.y - VIEW_H / 2;
    this.scanner.startScan({ kind: 'anomaly', ref: monolith, label: monolith.kind });
    this.scanner.scanProgress = 0.82;
    this.scanner.clearLog();
    this.scanner.appendLogEntry('Belt transit — asteroids thick.');
    this.scanner.appendLogEntry('Lock on Precursor Monolith — glyphs.');
    this.scanner.appendLogEntry('Scan at 82% — the monolith hums.');
  }

  presetSurfaceRover() {
    // Rover mode on the cryo-crystal world AURELIA-IV.
    const planet = this.sector.planets[0];
    planet.name = 'AURELIA-IV';
    planet.biome = 'CRYO-CRYSTAL';
    planet.palette = { ground: '#164e63', glow: '#38bdf8', accent: '#a5f3fc' };
    this.ship.enterSurfaceMode(planet);
    this.ship.roverX = 40;
    this.ship.fuel = 71.5;
    this.ship.hull = 95;
    this.ship.ore = 210;
    this.ship.credits = 440;
    this.stock.deposited = 210;
    this.stock.tier = 1;
    this.surfaceSite = { x: 200, collected: false };
    this.scanner.clearLog();
    this.scanner.appendLogEntry('Landed on AURELIA-IV — rover out.');
    this.scanner.appendLogEntry('Crystal seams glow in the headlights.');
    this.scanner.appendLogEntry('Surface cache 160m ahead — drive.');
  }

  presetStarMapUpgrades() {
    // Outer orbit near the Jump Gate, star map + upgrade shop open.
    // STOCK tier 1 (125/250): thruster Lv1 bought, scanner Lv2 bought — so
    // the scanner's level-3 card shows LOCKED — STOCK TIER 2, the visible
    // proof that depositing ore opens the next tier.
    this.ship.x = 1180;
    this.ship.y = 1180;
    this.ship.angle = -Math.PI * 0.75;
    this.upgrades.levels.thruster = 1;
    this.upgrades.levels.scanner = 2;
    this.upgrades.applyShipStats(this.ship);
    this.ship.fuel = 64.0;
    this.ship.hull = 88;
    this.ship.ore = 260;
    this.ship.credits = 520;
    this.stock.deposited = 125;
    this.stock.tier = 1;
    this.camera.x = this.ship.x - VIEW_W / 2;
    this.camera.y = this.ship.y - VIEW_H / 2;
    this.showMap = true;
    this.showUpgrades = true;
    this.scanner.clearLog();
    this.scanner.appendLogEntry('Sector Survey complete — 3 planets.');
    this.scanner.appendLogEntry('Precursor Trail: 2 of 3 artifacts.');
    this.scanner.appendLogEntry('Route plotted to the Core Jump Gate.');
  }

  exportStateForScreenshot() {
    return {
      mode: this.ship.mode,
      ship: {
        x: Math.round(this.ship.x),
        y: Math.round(this.ship.y),
        fuel: Math.round(this.ship.fuel * 10) / 10,
        hull: Math.round(this.ship.hull),
        ore: Math.round(this.ship.ore),
        credits: Math.round(this.ship.credits),
        artifacts: this.ship.artifacts,
      },
      scanProgress: Math.round(this.scanner.scanProgress * 100) / 100,
      scanning: this.scanner.scanning,
      stockDeposited: this.stock.deposited,
      stockTier: this.stock.tier,
      stockNext: this.stock.nextThreshold,
      logEntries: this.scanner.discoveryLog.length,
      mission: this.scanner.currentMission.name,
      showMap: this.showMap,
      showUpgrades: this.showUpgrades,
      planets: this.sector.planets.length,
      asteroids: this.sector.asteroids.length,
      anomalies: this.sector.anomalies.length,
      lanes: this.sector.traffic.lanes.length,
      beacons: this.sector.traffic.beacons.length,
      haulers: this.sector.traffic.haulers.length,
      beaconsCharted: this.sector.traffic.beacons.filter((b) => b.charted).length,
    };
  }
}
