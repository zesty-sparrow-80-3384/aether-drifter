// ShipController — flight, rover and resource state for AETHER DRIFTER.
// Damped Newtonian space flight (mouse steers the nose, W/S thrust, Shift
// boost) plus a surface rover mode entered with E near a solid planet.
// Balance numbers are the design doc's; upgrade levels scale them.
export const SHIP_BALANCE = {
  maxSpeed: 320,
  boostSpeed: 540,
  accel: 240,
  thrustFuelPerSecond: 0.8,
  boostFuelPerSecond: 2.5,
  roverSpeed: 160,
  roverFuelPerSecond: 0.3,
  scanRange: 180,
  scanSeconds: 2.0,
  scanFuel: 0.5,
  jumpFuel: 25,
  fuelStart: 100,
  fuelMax: 180,
  hullStart: 100,
  hullMax: 200,
  oreStart: 50,
  cargoStart: 250,
  cargoMax: 600,
  creditsStart: 100,
  landingRange: 90,
  asteroidHitSpeed: 200,
  asteroidHitDamage: 15,
  stormDamagePerSecond: 4,
};

export class ShipController {
  constructor() {
    this.reset();
  }

  reset() {
    this.mode = 'SPACE'; // SPACE | SURFACE_ROVER
    this.x = -320;
    this.y = -140;
    this.vx = 0;
    this.vy = 0;
    this.angle = Math.PI * 0.25; // nose heading, radians
    this.thrusting = false;
    this.boosting = false;
    this.fuel = SHIP_BALANCE.fuelStart;
    this.fuelMax = SHIP_BALANCE.fuelStart;
    this.hull = SHIP_BALANCE.hullStart;
    this.hullMax = SHIP_BALANCE.hullStart;
    this.ore = SHIP_BALANCE.oreStart;
    this.cargoMax = SHIP_BALANCE.cargoStart;
    this.credits = SHIP_BALANCE.creditsStart;
    this.artifacts = 0;
    this.roverX = 0;
    this.roverSpeed = 0;
    this.landedPlanet = null;
    this.thrustPhase = 0;
    this.distanceFlown = 0;
  }

  // Upgrade levels (0..3) scale the base numbers. Set by UpgradeManager.
  applyUpgradeStats(levels) {
    const thruster = levels.thruster ?? 0;
    const hull = levels.hull ?? 0;
    const cargo = levels.cargo ?? 0;
    this.fuelMax = SHIP_BALANCE.fuelStart + cargo * 40;
    this.hullMax = SHIP_BALANCE.hullStart + hull * 50;
    this.cargoMax = SHIP_BALANCE.cargoStart + cargo * 175;
    this.thrustFuelScale = 1 - thruster * 0.2;
    if (this.fuel > this.fuelMax) this.fuel = this.fuelMax;
    if (this.hull > this.hullMax) this.hull = this.hullMax;
    if (this.ore > this.cargoMax) this.ore = this.cargoMax;
  }

  get thrustFuelScale() {
    return this._thrustFuelScale ?? 1;
  }

  set thrustFuelScale(value) {
    this._thrustFuelScale = value;
  }

  get maxSpeed() {
    return this.boosting ? SHIP_BALANCE.boostSpeed : SHIP_BALANCE.maxSpeed;
  }

  // One physics step in space mode. input: { thrust, boost, mouseX, mouseY,
  // camera } — mouse position is in screen pixels, camera is the view origin.
  updateSpaceFlight(dt, input, camera) {
    if (this.mode !== 'SPACE') return;
    const worldMouseX = camera.x + input.mouseX;
    const worldMouseY = camera.y + input.mouseY;
    // Steer toward the cursor — but when the cursor sits on the ship the
    // direction is undefined, so keep the last heading instead of jittering.
    const mouseDx = worldMouseX - this.x;
    const mouseDy = worldMouseY - this.y;
    if (Math.hypot(mouseDx, mouseDy) > 8) {
      this.angle = Math.atan2(mouseDy, mouseDx);
    }
    this.thrusting = Boolean(input.thrust) && this.fuel > 0;
    this.boosting = Boolean(input.boost) && this.thrusting;
    if (this.thrusting) {
      const accel = SHIP_BALANCE.accel * dt;
      this.vx += Math.cos(this.angle) * accel;
      this.vy += Math.sin(this.angle) * accel;
      const drain = (this.boosting
        ? SHIP_BALANCE.boostFuelPerSecond
        : SHIP_BALANCE.thrustFuelPerSecond) * this.thrustFuelScale * dt;
      this.fuel = Math.max(0, this.fuel - drain);
      this.thrustPhase += dt * (this.boosting ? 26 : 14);
    }
    this.applySpaceDrag(dt);
    const speed = Math.hypot(this.vx, this.vy);
    const cap = this.maxSpeed;
    if (speed > cap) {
      this.vx = (this.vx / speed) * cap;
      this.vy = (this.vy / speed) * cap;
    }
    const step = Math.hypot(this.vx, this.vy) * dt;
    this.distanceFlown += step;
    this.x += this.vx * dt;
    this.y += this.vy * dt;
    // Sector edge: soft bounce, the sector is a bounded chart.
    const bound = 2000;
    if (Math.abs(this.x) > bound) { this.x = Math.sign(this.x) * bound; this.vx *= -0.4; }
    if (Math.abs(this.y) > bound) { this.y = Math.sign(this.y) * bound; this.vy *= -0.4; }
  }

  applySpaceDrag(dt) {
    const drag = Math.pow(0.55, dt);
    this.vx *= drag;
    this.vy *= drag;
  }

  // Asteroid collision: a fast hit costs hull. Returns damage dealt (0 if none).
  checkAsteroidHit(asteroid) {
    if (this.mode !== 'SPACE' || asteroid.mined) return 0;
    const dist = Math.hypot(asteroid.x - this.x, asteroid.y - this.y);
    const speed = Math.hypot(this.vx, this.vy);
    if (dist < asteroid.size + 14 && speed > SHIP_BALANCE.asteroidHitSpeed) {
      this.hull = Math.max(0, this.hull - SHIP_BALANCE.asteroidHitDamage);
      this.vx *= -0.35;
      this.vy *= -0.35;
      return SHIP_BALANCE.asteroidHitDamage;
    }
    return 0;
  }

  // Heat damage while inside the star's danger radius. Returns damage dealt.
  checkStarHeat(star, dt) {
    if (this.mode !== 'SPACE') return 0;
    const dist = Math.hypot(star.x - this.x, star.y - this.y);
    if (dist < star.heatRadius) {
      const damage = SHIP_BALANCE.stormDamagePerSecond * dt;
      this.hull = Math.max(0, this.hull - damage);
      return damage;
    }
    return 0;
  }

  nearestPlanet(planets) {
    let best = null;
    let bestDist = Infinity;
    for (const planet of planets) {
      const dist = Math.hypot(planet.x - this.x, planet.y - this.y) - planet.radius;
      if (dist < bestDist) { bestDist = dist; best = planet; }
    }
    return { planet: best, distance: bestDist };
  }

  canLand(planets) {
    const { planet, distance } = this.nearestPlanet(planets);
    return planet !== null && distance <= SHIP_BALANCE.landingRange;
  }

  enterSurfaceMode(planet) {
    this.mode = 'SURFACE_ROVER';
    this.landedPlanet = planet;
    this.roverX = 0;
    this.roverSpeed = 0;
    this.vx = 0;
    this.vy = 0;
  }

  exitSurfaceMode() {
    if (!this.landedPlanet) return;
    this.mode = 'SPACE';
    const planet = this.landedPlanet;
    this.x = planet.x + planet.radius + 60;
    this.y = planet.y - planet.radius - 60;
    this.vx = 0;
    this.vy = 0;
    this.landedPlanet = null;
  }

  // Rover physics on the surface: A/D (or arrows) drive, gentle inertia.
  updateRoverPhysics(dt, input) {
    if (this.mode !== 'SURFACE_ROVER') return;
    const drive = (input.right ? 1 : 0) - (input.left ? 1 : 0);
    this.roverSpeed += drive * 420 * dt;
    this.roverSpeed *= Math.pow(0.12, dt);
    const cap = SHIP_BALANCE.roverSpeed;
    if (this.roverSpeed > cap) this.roverSpeed = cap;
    if (this.roverSpeed < -cap) this.roverSpeed = -cap;
    this.roverX += this.roverSpeed * dt;
    if (Math.abs(this.roverSpeed) > 4 && this.fuel > 0) {
      this.fuel = Math.max(0, this.fuel - SHIP_BALANCE.roverFuelPerSecond * dt);
    }
    // Rover range is the landing site's traversable strip.
    if (this.roverX > 560) { this.roverX = 560; this.roverSpeed = 0; }
    if (this.roverX < -560) { this.roverX = -560; this.roverSpeed = 0; }
  }

  consumeFuel(amount) {
    this.fuel = Math.max(0, this.fuel - amount);
  }

  addOre(amount) {
    const room = this.cargoMax - this.ore;
    const taken = Math.min(room, amount);
    this.ore += taken;
    return taken;
  }

  addCredits(amount) {
    this.credits += amount;
    return this.credits;
  }

  get isDead() {
    return this.hull <= 0 || (this.fuel <= 0 && this.mode === 'SPACE');
  }

  get fuelPercent() {
    return (this.fuel / this.fuelMax) * 100;
  }

  get hullPercent() {
    return (this.hull / this.hullMax) * 100;
  }
}
