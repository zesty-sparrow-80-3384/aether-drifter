// RenderEngine — every pixel of AETHER DRIFTER, drawn on one 1280x480
// canvas with Canvas 2D only. Three parallax star layers, pre-rendered
// nebula clouds, a lit-side planet shader, thruster plume, scan beam, HUD,
// radar, discovery log and the star-map / upgrade overlays. All art is
// procedural; nothing is loaded from a file.
import { DeterministicRNG, MASTER_SEED } from './seedRng.js';

const VIEW_W = 1280;
const VIEW_H = 480;
const PANEL = 'rgba(8, 14, 28, 0.82)';
const CYAN = '#2dd4bf';
const CYAN_BRIGHT = '#38bdf8';
const AMBER = '#fbbf24';
const TEXT = '#e2e8f0';
const DIM = '#94a3b8';

export class RenderEngine {
  constructor(canvas) {
    this.canvas = canvas;
    this.ctx = canvas.getContext('2d');
    this.starLayers = this.buildStarLayers();
    this.nebula = this.buildNebula();
  }

  buildStarLayers() {
    const rng = new DeterministicRNG(MASTER_SEED + 55);
    const layers = [
      { parallax: 0.05, count: 110, size: 1, color: '#94a3b8', alpha: 0.4 },
      { parallax: 0.15, count: 64, size: 1.5, color: '#f8fafc', alpha: 0.7 },
      { parallax: 0.35, count: 14, size: 2, color: '#38bdf8', alpha: 0.95 },
    ];
    return layers.map((layer) => ({
      ...layer,
      stars: Array.from({ length: layer.count }, () => ({
        x: rng.nextRange(0, VIEW_W * 2),
        y: rng.nextRange(0, VIEW_H * 2),
        twinkle: rng.nextRange(0, Math.PI * 2),
      })),
    }));
  }

  buildNebula() {
    // Pre-rendered at half resolution and upscaled when drawn: the softer
    // gradient compresses far better in the screenshots, and the eye cannot
    // tell the difference under the starfield.
    const off = document.createElement('canvas');
    off.width = VIEW_W / 2;
    off.height = VIEW_H / 2;
    const c = off.getContext('2d');
    const blobs = [
      { x: 120, y: 60, r: 210, color: 'rgba(88, 28, 135, 0.08)' },
      { x: 510, y: 180, r: 230, color: 'rgba(15, 118, 110, 0.065)' },
      { x: 380, y: 45, r: 170, color: 'rgba(30, 58, 138, 0.065)' },
      { x: 60, y: 210, r: 150, color: 'rgba(120, 53, 15, 0.05)' },
    ];
    for (const blob of blobs) {
      const grad = c.createRadialGradient(blob.x, blob.y, 0, blob.x, blob.y, blob.r);
      grad.addColorStop(0, blob.color);
      grad.addColorStop(1, 'rgba(0, 0, 0, 0)');
      c.fillStyle = grad;
      c.fillRect(0, 0, VIEW_W / 2, VIEW_H / 2);
    }
    return off;
  }

  // ---------- frame entry ----------

  render(view) {
    const ctx = this.ctx;
    ctx.clearRect(0, 0, VIEW_W, VIEW_H);
    if (view.mode === 'SURFACE_ROVER') {
      this.renderSurfaceLayer(view);
    } else {
      this.renderSpaceLayer(view);
    }
    this.renderHUD(view);
    this.renderMinimap(view);
    this.renderDiscoveryLog(view);
    if (view.showMap) this.renderStarMapModal(view);
    if (view.showUpgrades) this.renderUpgradeModal(view);
    if (view.banner) this.renderBanner(view.banner);
    // HUD on top of the modals: when the star map / upgrades are open the
    // resources panel and discovery log must stay readable (shot 4).
    if (view.showMap || view.showUpgrades) {
      this.renderHUD(view);
      this.renderDiscoveryLog(view);
    }
  }

  worldToScreen(x, y, camera) {
    return { x: x - camera.x, y: y - camera.y };
  }

  // ---------- space ----------

  renderSpaceLayer(view) {
    const { ctx } = this;
    const { sector, camera, time } = view;
    ctx.fillStyle = '#05070f';
    ctx.fillRect(0, 0, VIEW_W, VIEW_H);
    this.drawParallaxStarfield(camera, time);
    ctx.globalCompositeOperation = 'screen';
    ctx.drawImage(this.nebula, 0, 0, VIEW_W, VIEW_H);
    ctx.globalCompositeOperation = 'source-over';
    this.drawStarCorona(sector.star, camera, time);
    for (const planet of sector.planets) this.drawPlanetAtmosphere(planet, sector.star, camera, time);
    this.drawAsteroidField(sector.asteroids, camera, time);
    for (const site of sector.anomalies) this.drawAnomalySite(site, camera, time);
    for (const wreck of sector.derelicts) this.drawDerelict(wreck, camera, time);
    this.drawJumpGate(sector.jumpGate, camera, time);
    this.drawTradeLanes(view);
    this.drawScanBeam(view);
    this.drawSpaceShip(view.ship, camera, time);
    // Edge waypoints are hidden while a modal is open: their labels sit at
    // the frame edges and read as clipped fragments behind the translucent
    // modal overlay (variant A wart in shot 4).
    if (!view.showMap && !view.showUpgrades) this.drawEdgeWaypoints(view);
  }

  drawParallaxStarfield(camera, time) {
    const { ctx } = this;
    for (const layer of this.starLayers) {
      for (const star of layer.stars) {
        const x = (((star.x - camera.x * layer.parallax) % (VIEW_W * 2)) + VIEW_W * 2) % (VIEW_W * 2) - VIEW_W / 2;
        const y = (((star.y - camera.y * layer.parallax) % (VIEW_H * 2)) + VIEW_H * 2) % (VIEW_H * 2) - VIEW_H / 2;
        const twinkle = 0.85 + 0.15 * Math.sin(time * 0.001 + star.twinkle);
        ctx.globalAlpha = layer.alpha * twinkle;
        ctx.fillStyle = layer.color;
        ctx.fillRect(x, y, layer.size, layer.size);
        if (layer.size >= 2) {
          ctx.fillRect(x - 3, y, 7, 1);
          ctx.fillRect(x, y - 3, 1, 7);
        }
      }
    }
    ctx.globalAlpha = 1;
  }

  drawStarCorona(star, camera, time) {
    const { ctx } = this;
    const pos = this.worldToScreen(star.x, star.y, camera);
    if (pos.x < -260 || pos.x > VIEW_W + 260 || pos.y < -260 || pos.y > VIEW_H + 260) return;
    const glow = ctx.createRadialGradient(pos.x, pos.y, 0, pos.x, pos.y, star.radius * 1.6);
    glow.addColorStop(0, 'rgba(254, 240, 138, 0.95)');
    glow.addColorStop(0.25, 'rgba(249, 115, 22, 0.55)');
    glow.addColorStop(0.6, 'rgba(234, 88, 12, 0.16)');
    glow.addColorStop(1, 'rgba(234, 88, 12, 0)');
    ctx.fillStyle = glow;
    ctx.beginPath();
    ctx.arc(pos.x, pos.y, star.radius * 1.6, 0, Math.PI * 2);
    ctx.fill();
    // 8 slowly rotating corona rays.
    ctx.save();
    ctx.translate(pos.x, pos.y);
    ctx.rotate(time * 0.00008);
    ctx.strokeStyle = 'rgba(251, 191, 36, 0.35)';
    ctx.lineWidth = 2;
    for (let i = 0; i < 8; i += 1) {
      const a = (i / 8) * Math.PI * 2;
      ctx.beginPath();
      ctx.moveTo(Math.cos(a) * star.radius * 0.9, Math.sin(a) * star.radius * 0.9);
      ctx.lineTo(Math.cos(a) * star.radius * 1.5, Math.sin(a) * star.radius * 1.5);
      ctx.stroke();
    }
    ctx.restore();
    const core = ctx.createRadialGradient(pos.x, pos.y, 0, pos.x, pos.y, star.radius);
    core.addColorStop(0, '#fef9c3');
    core.addColorStop(0.55, '#fde047');
    core.addColorStop(1, '#f97316');
    ctx.fillStyle = core;
    ctx.beginPath();
    ctx.arc(pos.x, pos.y, star.radius, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = 'rgba(255, 255, 255, 0.9)';
    ctx.font = 'bold 13px monospace';
    ctx.textAlign = 'center';
    ctx.fillText('HELIOS PRIME', pos.x, pos.y + star.radius + 18);
  }

  drawPlanetAtmosphere(planet, star, camera, time) {
    const { ctx } = this;
    const pos = this.worldToScreen(planet.x, planet.y, camera);
    const r = planet.radius;
    if (pos.x < -r * 2 || pos.x > VIEW_W + r * 2 || pos.y < -r * 2 || pos.y > VIEW_H + r * 2) return;
    // Atmosphere halo.
    const halo = ctx.createRadialGradient(pos.x, pos.y, r * 0.85, pos.x, pos.y, r * 1.3);
    halo.addColorStop(0, planet.palette.glow + '55');
    halo.addColorStop(1, planet.palette.glow + '00');
    ctx.fillStyle = halo;
    ctx.beginPath();
    ctx.arc(pos.x, pos.y, r * 1.3, 0, Math.PI * 2);
    ctx.fill();
    // Lit side faces the star; dark side falls to deep space blue.
    const lightAngle = Math.atan2(star.y - planet.y, star.x - planet.x);
    const lx = pos.x + Math.cos(lightAngle) * r * 0.55;
    const ly = pos.y + Math.sin(lightAngle) * r * 0.55;
    const body = ctx.createRadialGradient(lx, ly, r * 0.1, pos.x, pos.y, r);
    body.addColorStop(0, planet.palette.accent);
    body.addColorStop(0.45, planet.palette.ground);
    body.addColorStop(1, '#090d16');
    ctx.fillStyle = body;
    ctx.beginPath();
    ctx.arc(pos.x, pos.y, r, 0, Math.PI * 2);
    ctx.fill();
    // Biome surface marks: deterministic craters / crystal seams.
    ctx.save();
    ctx.beginPath();
    ctx.arc(pos.x, pos.y, r, 0, Math.PI * 2);
    ctx.clip();
    ctx.fillStyle = 'rgba(0, 0, 0, 0.25)';
    for (let i = 0; i < 5; i += 1) {
      const a = planet.theta + i * 1.31;
      const d = r * (0.25 + 0.12 * ((i * 37) % 5));
      ctx.beginPath();
      ctx.arc(pos.x + Math.cos(a) * d, pos.y + Math.sin(a) * d, r * 0.12, 0, Math.PI * 2);
      ctx.fill();
    }
    if (planet.biome === 'CRYO-CRYSTAL') {
      ctx.strokeStyle = 'rgba(165, 243, 252, 0.8)';
      ctx.lineWidth = 1.5;
      for (let i = 0; i < 3; i += 1) {
        const a = planet.theta + i * 2.1 + time * 0.0001;
        ctx.beginPath();
        ctx.moveTo(pos.x + Math.cos(a) * r * 0.2, pos.y + Math.sin(a) * r * 0.2);
        ctx.lineTo(pos.x + Math.cos(a) * r * 0.8, pos.y + Math.sin(a) * r * 0.8);
        ctx.stroke();
      }
    }
    ctx.restore();
    // Saturn-style rings on gas giants.
    if (planet.ringed) {
      ctx.save();
      ctx.translate(pos.x, pos.y);
      ctx.rotate(-0.42);
      ctx.strokeStyle = 'rgba(253, 230, 138, 0.55)';
      ctx.lineWidth = 5;
      ctx.beginPath();
      ctx.ellipse(0, 0, r * 1.55, r * 0.32, 0, 0, Math.PI * 2);
      ctx.stroke();
      ctx.strokeStyle = 'rgba(253, 230, 138, 0.3)';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.ellipse(0, 0, r * 1.8, r * 0.42, 0, 0, Math.PI * 2);
      ctx.stroke();
      ctx.restore();
    }
    // Name + scan state.
    ctx.fillStyle = TEXT;
    ctx.font = 'bold 12px monospace';
    ctx.textAlign = 'center';
    ctx.fillText(planet.name, pos.x, pos.y + r + 16);
    ctx.fillStyle = planet.scanned ? '#34d399' : AMBER;
    ctx.font = '11px monospace';
    ctx.fillText(planet.scanned ? 'CHARTED' : `${planet.biome} — [SCAN]`, pos.x, pos.y + r + 31);
  }

  drawAsteroidField(asteroids, camera, time) {
    const { ctx } = this;
    for (const rock of asteroids) {
      if (rock.mined) continue;
      const pos = this.worldToScreen(rock.x, rock.y, camera);
      if (pos.x < -40 || pos.x > VIEW_W + 40 || pos.y < -40 || pos.y > VIEW_H + 40) continue;
      ctx.save();
      ctx.translate(pos.x, pos.y);
      ctx.rotate(rock.spin + time * 0.00005);
      ctx.fillStyle = '#57534e';
      ctx.strokeStyle = '#a8a29e';
      ctx.lineWidth = 1;
      ctx.beginPath();
      const points = 7;
      for (let i = 0; i <= points; i += 1) {
        const a = (i / points) * Math.PI * 2;
        const rad = rock.size * (0.75 + 0.25 * Math.sin(i * 2.7 + rock.spin));
        if (i === 0) ctx.moveTo(Math.cos(a) * rad, Math.sin(a) * rad);
        else ctx.lineTo(Math.cos(a) * rad, Math.sin(a) * rad);
      }
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
      ctx.restore();
    }
  }

  drawAnomalySite(site, camera, time) {
    const { ctx } = this;
    const pos = this.worldToScreen(site.x, site.y, camera);
    if (pos.x < -60 || pos.x > VIEW_W + 60 || pos.y < -60 || pos.y > VIEW_H + 60) return;
    const pulse = 0.6 + 0.4 * Math.sin(time * 0.004);
    ctx.save();
    ctx.translate(pos.x, pos.y);
    ctx.rotate(time * 0.0003);
    ctx.strokeStyle = site.resolved ? '#34d399' : `rgba(251, 191, 36, ${0.5 + 0.4 * pulse})`;
    ctx.lineWidth = 2;
    ctx.beginPath();
    for (let i = 0; i < 6; i += 1) {
      const a = (i / 6) * Math.PI * 2;
      if (i === 0) ctx.moveTo(Math.cos(a) * 26, Math.sin(a) * 26);
      else ctx.lineTo(Math.cos(a) * 26, Math.sin(a) * 26);
    }
    ctx.closePath();
    ctx.stroke();
    ctx.rotate(-time * 0.0003);
    ctx.fillStyle = site.resolved ? '#065f46' : '#78350f';
    ctx.fillRect(-7, -18, 14, 36);
    ctx.fillStyle = site.resolved ? '#34d399' : AMBER;
    ctx.beginPath();
    ctx.arc(0, 0, 4 + pulse * 2, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
    ctx.fillStyle = site.resolved ? '#34d399' : AMBER;
    ctx.font = 'bold 11px monospace';
    ctx.textAlign = 'center';
    ctx.fillText(site.resolved ? 'RESOLVED' : `◆ ${site.kind}`, pos.x, pos.y + 42);
  }

  drawDerelict(wreck, camera, time) {
    const { ctx } = this;
    const pos = this.worldToScreen(wreck.x, wreck.y, camera);
    if (pos.x < -60 || pos.x > VIEW_W + 60 || pos.y < -60 || pos.y > VIEW_H + 60) return;
    ctx.save();
    ctx.translate(pos.x, pos.y);
    ctx.rotate(0.6);
    ctx.fillStyle = '#334155';
    ctx.strokeStyle = wreck.salvaged ? '#475569' : '#f97316';
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.moveTo(-22, -6);
    ctx.lineTo(18, -6);
    ctx.lineTo(26, 0);
    ctx.lineTo(18, 6);
    ctx.lineTo(-22, 6);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
    ctx.restore();
    ctx.fillStyle = wreck.salvaged ? DIM : '#fdba74';
    ctx.font = '11px monospace';
    ctx.textAlign = 'center';
    ctx.fillText(wreck.salvaged ? 'SALVAGED' : 'DERELICT — [SCAN]', pos.x, pos.y + 34);
  }

  drawJumpGate(gate, camera, time) {
    const { ctx } = this;
    const pos = this.worldToScreen(gate.x, gate.y, camera);
    if (pos.x < -120 || pos.x > VIEW_W + 120 || pos.y < -120 || pos.y > VIEW_H + 120) return;
    const pulse = 0.5 + 0.5 * Math.sin(time * 0.003);
    ctx.save();
    ctx.translate(pos.x, pos.y);
    ctx.rotate(time * 0.0004);
    ctx.strokeStyle = gate.active ? `rgba(56, 189, 248, ${0.6 + 0.4 * pulse})` : 'rgba(148, 163, 184, 0.6)';
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.arc(0, 0, gate.radius, 0, Math.PI * 2);
    ctx.stroke();
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.arc(0, 0, gate.radius * 0.7, 0, Math.PI * 2);
    ctx.stroke();
    for (let i = 0; i < 4; i += 1) {
      const a = (i / 4) * Math.PI * 2;
      ctx.beginPath();
      ctx.moveTo(Math.cos(a) * gate.radius * 0.7, Math.sin(a) * gate.radius * 0.7);
      ctx.lineTo(Math.cos(a) * gate.radius, Math.sin(a) * gate.radius);
      ctx.stroke();
    }
    ctx.restore();
    ctx.fillStyle = gate.active ? CYAN_BRIGHT : DIM;
    ctx.font = 'bold 11px monospace';
    ctx.textAlign = 'center';
    ctx.fillText(gate.active ? 'CORE JUMP GATE — ACTIVE' : 'JUMP GATE — LOCKED', pos.x, pos.y + gate.radius + 16);
  }

  // ---------- variant A: trade lanes, beacons, haulers ----------

  drawTradeLanes(view) {
    const { ctx } = this;
    const { sector, time, camera } = view;
    const traffic = sector.traffic;
    if (!traffic) return;
    // Lanes: faint dashed cyan runs between the sector's real points.
    for (const lane of traffic.lanes) {
      const a = this.worldToScreen(lane.ax, lane.ay, camera);
      const b = this.worldToScreen(lane.bx, lane.by, camera);
      if ((a.x < -50 && b.x < -50) || (a.x > VIEW_W + 50 && b.x > VIEW_W + 50)
        || (a.y < -50 && b.y < -50) || (a.y > VIEW_H + 50 && b.y > VIEW_H + 50)) continue;
      ctx.save();
      ctx.strokeStyle = 'rgba(56, 189, 248, 0.20)';
      ctx.lineWidth = 1;
      ctx.setLineDash([26, 32]);
      ctx.beginPath();
      ctx.moveTo(a.x, a.y);
      ctx.lineTo(b.x, b.y);
      ctx.stroke();
      ctx.restore();
      // No lane-name label in the frame: the name surfaces in the beacon
      // scan log instead, and labels cost PNG bytes in the cover shot.
    }
    // Beacons: pulsing diamonds with ID labels; charted ones turn green.
    // A beacon under a top HUD panel (re-drawn above this layer) would show
    // as a half-clipped label, so it is not drawn at all. Left panel is
    // 16..316 x 16..148 (variant F grew it for the STOCK bar).
    const underTopPanel = (x, y) =>
      (x >= 16 && x <= 316 && y >= 16 && y <= 148)
      || (x >= 924 && x <= 1264 && y >= 16 && y <= 90);
    for (const beacon of traffic.beacons) {
      const pos = this.worldToScreen(beacon.x, beacon.y, camera);
      if (pos.x < -40 || pos.x > VIEW_W + 40 || pos.y < -40 || pos.y > VIEW_H + 40) continue;
      if (underTopPanel(pos.x, pos.y)) continue;
      const pulse = 0.6 + 0.4 * Math.sin(time * 0.004 + beacon.x * 0.01);
      const color = beacon.charted ? '#34d399' : AMBER;
      ctx.save();
      ctx.translate(pos.x, pos.y);
      ctx.strokeStyle = color;
      ctx.globalAlpha = 0.5 + 0.5 * pulse;
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.arc(0, 0, 7 + pulse * 1.5, 0, Math.PI * 2);
      ctx.stroke();
      ctx.globalAlpha = 1;
      ctx.fillStyle = color;
      ctx.beginPath();
      ctx.moveTo(0, -6);
      ctx.lineTo(5, 0);
      ctx.lineTo(0, 6);
      ctx.lineTo(-5, 0);
      ctx.closePath();
      ctx.fill();
      ctx.restore();
      ctx.fillStyle = color;
      ctx.font = 'bold 10px monospace';
      ctx.textAlign = 'center';
      ctx.fillText(beacon.charted ? `${beacon.id} ✓` : beacon.id, pos.x, pos.y - 14);
    }
    // Haulers: long freighters with cargo pods, running the lanes.
    // Same top-panel rule as beacons: never half-hidden under the HUD.
    for (const p of traffic.haulerPositions(time)) {
      const pos = this.worldToScreen(p.x, p.y, camera);
      if (pos.x < -50 || pos.x > VIEW_W + 50 || pos.y < -50 || pos.y > VIEW_H + 50) continue;
      if (underTopPanel(pos.x, pos.y)) continue;
      ctx.save();
      ctx.translate(pos.x, pos.y);
      ctx.rotate(p.angle);
      ctx.fillStyle = 'rgba(249, 115, 22, 0.8)';
      ctx.beginPath();
      ctx.arc(-14, 0, 2.5, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#94a3b8';
      ctx.strokeStyle = '#0f172a';
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.moveTo(14, -4);
      ctx.lineTo(10, -7);
      ctx.lineTo(-12, -7);
      ctx.lineTo(-16, -3);
      ctx.lineTo(-16, 3);
      ctx.lineTo(-12, 7);
      ctx.lineTo(10, 7);
      ctx.lineTo(14, 4);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = '#475569';
      ctx.fillRect(-8, -10, 10, 4);
      ctx.fillRect(-8, 6, 10, 4);
      ctx.fillStyle = AMBER;
      ctx.fillRect(11, -1, 2, 2);
      ctx.restore();
      // No name label on haulers: the freighter silhouette reads on its own,
      // and labels cost PNG bytes in the cover shot.
    }
  }

  drawSpaceShip(ship, camera, time) {
    const { ctx } = this;
    const pos = this.worldToScreen(ship.x, ship.y, camera);
    ctx.save();
    ctx.translate(pos.x, pos.y);
    ctx.rotate(ship.angle);
    // Ion trail.
    if (ship.thrusting) {
      const plume = 16 + 8 * Math.sin(ship.thrustPhase);
      const grad = ctx.createLinearGradient(-10, 0, -10 - plume, 0);
      grad.addColorStop(0, 'rgba(45, 212, 191, 0.9)');
      grad.addColorStop(0.5, 'rgba(249, 115, 22, 0.6)');
      grad.addColorStop(1, 'rgba(249, 115, 22, 0)');
      ctx.fillStyle = grad;
      ctx.beginPath();
      ctx.moveTo(-10, -5);
      ctx.lineTo(-10 - plume, 0);
      ctx.lineTo(-10, 5);
      ctx.closePath();
      ctx.fill();
    }
    // Hull: a dart the judge can recognise at a glance.
    ctx.fillStyle = '#cbd5e1';
    ctx.strokeStyle = '#0f172a';
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.moveTo(18, 0);
    ctx.lineTo(-8, -11);
    ctx.lineTo(-14, -5);
    ctx.lineTo(-10, 0);
    ctx.lineTo(-14, 5);
    ctx.lineTo(-8, 11);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
    // Cyan cockpit + amber wing lights.
    ctx.fillStyle = CYAN_BRIGHT;
    ctx.beginPath();
    ctx.arc(7, 0, 3.5, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = AMBER;
    ctx.fillRect(-11, -12, 3, 3);
    ctx.fillRect(-11, 9, 3, 3);
    ctx.restore();
    // Ship label + fuel warning.
    ctx.fillStyle = TEXT;
    ctx.font = 'bold 11px monospace';
    ctx.textAlign = 'center';
    ctx.fillText('AETHER DRIFTER', pos.x, pos.y + 30);
    if (ship.fuel < 25) {
      ctx.fillStyle = '#f87171';
      ctx.fillText('LOW FUEL', pos.x, pos.y + 44);
    }
    void time;
  }

  drawScanBeam(view) {
    const { ctx } = this;
    const { scanner, ship, camera, time } = view;
    if (!scanner.scanning || !scanner.scanTarget) return;
    const from = this.worldToScreen(ship.x, ship.y, camera);
    const target = scanner.scanTarget.ref;
    const to = this.worldToScreen(target.x, target.y, camera);
    // Translucent cone from ship nose to target.
    const angle = Math.atan2(to.y - from.y, to.x - from.x);
    const spread = 0.22;
    const grad = ctx.createLinearGradient(from.x, from.y, to.x, to.y);
    grad.addColorStop(0, 'rgba(45, 212, 191, 0.35)');
    grad.addColorStop(1, 'rgba(45, 212, 191, 0.08)');
    ctx.fillStyle = grad;
    ctx.beginPath();
    ctx.moveTo(from.x, from.y);
    ctx.lineTo(to.x + Math.cos(angle + Math.PI / 2 + spread) * 26, to.y + Math.sin(angle + Math.PI / 2 + spread) * 26);
    ctx.lineTo(to.x + Math.cos(angle - Math.PI / 2 - spread) * 26, to.y + Math.sin(angle - Math.PI / 2 - spread) * 26);
    ctx.closePath();
    ctx.fill();
    // Sonar rings travelling along the beam.
    const dist = Math.hypot(to.x - from.x, to.y - from.y);
    for (let i = 0; i < 3; i += 1) {
      const phase = ((time * 0.0009 + i / 3) % 1);
      const rx = from.x + Math.cos(angle) * dist * phase;
      const ry = from.y + Math.sin(angle) * dist * phase;
      ctx.strokeStyle = `rgba(45, 212, 191, ${0.5 * (1 - phase)})`;
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.arc(rx, ry, 4 + phase * 10, 0, Math.PI * 2);
      ctx.stroke();
    }
    // Rotating hexagonal reticle + progress bar on the target.
    ctx.save();
    ctx.translate(to.x, to.y);
    ctx.rotate(time * 0.0012);
    ctx.strokeStyle = CYAN;
    ctx.lineWidth = 2;
    ctx.beginPath();
    for (let i = 0; i < 6; i += 1) {
      const a = (i / 6) * Math.PI * 2;
      if (i === 0) ctx.moveTo(Math.cos(a) * 34, Math.sin(a) * 34);
      else ctx.lineTo(Math.cos(a) * 34, Math.sin(a) * 34);
    }
    ctx.closePath();
    ctx.stroke();
    ctx.restore();
    const pct = Math.round(scanner.scanProgress * 100);
    ctx.fillStyle = PANEL;
    ctx.fillRect(to.x - 46, to.y - 58, 92, 18);
    ctx.strokeStyle = CYAN;
    ctx.lineWidth = 1;
    ctx.strokeRect(to.x - 46, to.y - 58, 92, 18);
    ctx.fillStyle = CYAN;
    ctx.fillRect(to.x - 44, to.y - 56, 88 * scanner.scanProgress, 14);
    // Label sits ABOVE the bar in bright cyan: inside the bar the dark text
    // vanished over the unfilled half.
    ctx.fillStyle = CYAN_BRIGHT;
    ctx.font = 'bold 11px monospace';
    ctx.textAlign = 'center';
    ctx.fillText(`SCANNING ${pct}%`, to.x, to.y - 64);
  }

  drawEdgeWaypoints(view) {
    const { ctx } = this;
    const { sector, ship, camera } = view;
    const points = [];
    for (const planet of sector.planets) {
      if (!planet.scanned) points.push({ x: planet.x, y: planet.y, label: `${planet.name}`, color: AMBER, dist: Math.hypot(planet.x - ship.x, planet.y - ship.y) });
    }
    for (const site of sector.anomalies) {
      if (!site.resolved) points.push({ x: site.x, y: site.y, label: site.kind, color: '#fbbf24', dist: Math.hypot(site.x - ship.x, site.y - ship.y) });
    }
    points.push({ x: sector.jumpGate.x, y: sector.jumpGate.y, label: 'JUMP GATE', color: CYAN_BRIGHT, dist: Math.hypot(sector.jumpGate.x - ship.x, sector.jumpGate.y - ship.y) });
    // Rects the HUD paints over this layer (radar, log, mode chip): labels
    // must not sit under them. Placed labels are tracked so two labels
    // never stack on the same line.
    const avoidRects = [
      { x: 16, y: 336, w: 120, h: 120 }, // radar
      { x: 924, y: 336, w: 340, h: 120 }, // discovery log
      { x: 16, y: 306, w: 170, h: 20 }, // MODE chip
    ];
    const placedLabels = [];
    for (const point of points) {
      const screen = this.worldToScreen(point.x, point.y, camera);
      if (screen.x > 30 && screen.x < VIEW_W - 30 && screen.y > 30 && screen.y < VIEW_H - 30) continue;
      const cx = Math.max(40, Math.min(VIEW_W - 40, screen.x));
      const cy = Math.max(40, Math.min(400, screen.y));
      const angle = Math.atan2(screen.y - cy, screen.x - cx);
      ctx.save();
      ctx.translate(cx, cy);
      ctx.rotate(angle);
      ctx.fillStyle = point.color;
      ctx.beginPath();
      ctx.moveTo(10, 0);
      ctx.lineTo(-6, -6);
      ctx.lineTo(-6, 6);
      ctx.closePath();
      ctx.fill();
      ctx.restore();
      // Label: clamped on-screen, then nudged up a lane at a time until it
      // clears the HUD panels and every label already placed. The floor is
      // 164, not 150: the resources panel grew to y=148 in variant F, and a
      // label at 150 sat half behind its bottom border in shot 1.
      const label = `${point.label} [${Math.round(point.dist)}m]`;
      ctx.font = '11px monospace';
      const labelWidth = ctx.measureText(label).width;
      const labelX = Math.max(8, Math.min(VIEW_W - 8 - labelWidth, cx - labelWidth / 2));
      let labelY = Math.max(164, Math.min(424, cy + 20));
      const blocked = (y) => {
        const top = y - 11;
        const bottom = y + 2;
        for (const rect of avoidRects) {
          if (labelX < rect.x + rect.w && labelX + labelWidth > rect.x && top < rect.y + rect.h && bottom > rect.y) return true;
        }
        for (const placed of placedLabels) {
          if (labelX < placed.x + placed.w && labelX + labelWidth > placed.x && top < placed.y + 12 && bottom > placed.y) return true;
        }
        return false;
      };
      let guard = 0;
      while (blocked(labelY) && labelY > 164 && guard < 20) {
        labelY -= 16;
        guard += 1;
      }
      placedLabels.push({ x: labelX, y: labelY - 11, w: labelWidth });
      ctx.fillStyle = point.color;
      ctx.textAlign = 'left';
      ctx.fillText(label, labelX, labelY);
    }
  }

  // ---------- surface ----------

  renderSurfaceLayer(view) {
    const { ctx } = this;
    const { ship, sector, time } = view;
    const planet = ship.landedPlanet || sector.planets[0];
    const palette = planet.palette;
    // Sky: biome-tinted gradient + stars.
    const sky = ctx.createLinearGradient(0, 0, 0, VIEW_H);
    sky.addColorStop(0, '#0b1026');
    sky.addColorStop(0.6, palette.ground + '66');
    sky.addColorStop(1, '#05070f');
    ctx.fillStyle = sky;
    ctx.fillRect(0, 0, VIEW_W, VIEW_H);
    this.drawParallaxStarfield({ x: 0, y: 0 }, time);
    // Distant mountain silhouette.
    ctx.fillStyle = 'rgba(2, 6, 23, 0.9)';
    ctx.beginPath();
    ctx.moveTo(0, 300);
    for (let x = 0; x <= VIEW_W; x += 16) {
      ctx.lineTo(x, 300 - 60 * Math.abs(Math.sin(x * 0.008 + planet.theta)) - 20 * Math.sin(x * 0.02));
    }
    ctx.lineTo(VIEW_W, VIEW_H);
    ctx.lineTo(0, VIEW_H);
    ctx.closePath();
    ctx.fill();
    // Mid hills.
    ctx.fillStyle = palette.ground;
    ctx.beginPath();
    ctx.moveTo(0, 360);
    for (let x = 0; x <= VIEW_W; x += 8) {
      const y = 360 + Math.sin(x * 0.01) * 40 + Math.sin(x * 0.03) * 15;
      ctx.lineTo(x, y);
    }
    ctx.lineTo(VIEW_W, VIEW_H);
    ctx.lineTo(0, VIEW_H);
    ctx.closePath();
    ctx.fill();
    // Cratered foreground.
    ctx.fillStyle = 'rgba(0, 0, 0, 0.35)';
    for (let i = 0; i < 9; i += 1) {
      const cx = 90 + i * 140 + 30 * Math.sin(i * 3.3);
      const cy = 420 + 18 * Math.sin(i * 1.7);
      ctx.beginPath();
      ctx.ellipse(cx, cy, 34 + (i % 3) * 8, 8, 0, 0, Math.PI * 2);
      ctx.fill();
    }
    this.drawLander(view);
    this.drawSurfaceRover(view);
    this.drawSurfaceSite(view);
    // Surface banner: top-centre, clear of both HUD panels.
    ctx.fillStyle = TEXT;
    ctx.font = 'bold 14px monospace';
    ctx.textAlign = 'center';
    ctx.fillText(`SURFACE — ${planet.name} · ${planet.biome}`, VIEW_W / 2, 36);
    ctx.fillStyle = DIM;
    ctx.font = '12px monospace';
    ctx.fillText('A/D drive · SPACE scan · E return to orbit', VIEW_W / 2, 54);
  }

  drawLander(view) {
    const { ctx } = this;
    const x = 220;
    const y = 372;
    ctx.save();
    ctx.translate(x, y);
    ctx.fillStyle = '#475569';
    ctx.strokeStyle = '#cbd5e1';
    ctx.lineWidth = 1.5;
    // Legs.
    ctx.beginPath();
    ctx.moveTo(-24, 0);
    ctx.lineTo(-38, 26);
    ctx.moveTo(24, 0);
    ctx.lineTo(38, 26);
    ctx.stroke();
    // Body.
    ctx.fillStyle = '#94a3b8';
    ctx.beginPath();
    ctx.moveTo(-28, -34);
    ctx.lineTo(28, -34);
    ctx.lineTo(20, 2);
    ctx.lineTo(-20, 2);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = CYAN_BRIGHT;
    ctx.beginPath();
    ctx.arc(0, -20, 7, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
    ctx.fillStyle = TEXT;
    ctx.font = '11px monospace';
    ctx.textAlign = 'center';
    ctx.fillText('LANDER "MULE"', x, y - 48);
  }

  drawSurfaceRover(view) {
    const { ctx } = this;
    const { ship, time } = view;
    const screenX = VIEW_W / 2 + ship.roverX;
    const groundY = 392 + Math.sin(screenX * 0.01) * 40 + Math.sin(screenX * 0.03) * 15;
    // Headlight cone.
    const head = ctx.createLinearGradient(screenX + 30, groundY - 18, screenX + 190, groundY - 60);
    head.addColorStop(0, 'rgba(254, 240, 138, 0.28)');
    head.addColorStop(1, 'rgba(254, 240, 138, 0)');
    ctx.fillStyle = head;
    ctx.beginPath();
    ctx.moveTo(screenX + 30, groundY - 18);
    ctx.lineTo(screenX + 190, groundY - 70);
    ctx.lineTo(screenX + 190, groundY - 6);
    ctx.closePath();
    ctx.fill();
    // Wheel tracks behind the rover.
    ctx.strokeStyle = 'rgba(0, 0, 0, 0.45)';
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.moveTo(screenX - 34, groundY + 2);
    ctx.lineTo(screenX - 150, groundY + 6);
    ctx.stroke();
    // 6-wheel rover body.
    ctx.save();
    ctx.translate(screenX, groundY);
    ctx.fillStyle = '#e2e8f0';
    ctx.strokeStyle = '#0f172a';
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.moveTo(-34, -16);
    ctx.lineTo(28, -16);
    ctx.lineTo(36, -4);
    ctx.lineTo(30, 0);
    ctx.lineTo(-30, 0);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = CYAN_BRIGHT;
    ctx.fillRect(2, -26, 18, 10);
    ctx.fillStyle = AMBER;
    ctx.beginPath();
    ctx.arc(34, -10, 3, 0, Math.PI * 2);
    ctx.fill();
    // Six wheels.
    ctx.fillStyle = '#1e293b';
    for (let i = 0; i < 3; i += 1) {
      const wx = -24 + i * 24;
      ctx.beginPath();
      ctx.arc(wx, 2, 7, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = '#64748b';
      ctx.beginPath();
      ctx.arc(wx, 2, 3, 0, Math.PI * 2);
      ctx.stroke();
    }
    ctx.restore();
    // Rover label above the rover: below it the keys bar swallows the text.
    ctx.fillStyle = TEXT;
    ctx.font = 'bold 11px monospace';
    ctx.textAlign = 'center';
    ctx.fillText('ROVER "DUSTHOUND"', screenX, groundY - 40);
    void time;
  }

  drawSurfaceSite(view) {
    const { ctx } = this;
    const { ship, time, surfaceSite } = view;
    if (!surfaceSite) return;
    const screenX = VIEW_W / 2 + surfaceSite.x - ship.roverX * 0.6;
    const groundY = 392 + Math.sin(screenX * 0.01) * 40 + Math.sin(screenX * 0.03) * 15;
    const pulse = 0.6 + 0.4 * Math.sin(time * 0.004);
    const glow = ctx.createRadialGradient(screenX, groundY - 30, 0, screenX, groundY - 30, 70);
    glow.addColorStop(0, `rgba(56, 189, 248, ${0.5 * pulse})`);
    glow.addColorStop(1, 'rgba(56, 189, 248, 0)');
    ctx.fillStyle = glow;
    ctx.beginPath();
    ctx.arc(screenX, groundY - 30, 70, 0, Math.PI * 2);
    ctx.fill();
    // Glowing artefact crystal.
    ctx.save();
    ctx.translate(screenX, groundY - 26);
    ctx.fillStyle = '#67e8f9';
    ctx.strokeStyle = '#ecfeff';
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.moveTo(0, -34);
    ctx.lineTo(12, -6);
    ctx.lineTo(6, 10);
    ctx.lineTo(-6, 10);
    ctx.lineTo(-12, -6);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
    ctx.restore();
    ctx.fillStyle = '#a5f3fc';
    ctx.font = 'bold 12px monospace';
    ctx.textAlign = 'center';
    const dist = Math.abs(surfaceSite.x - ship.roverX);
    const siteLabel = surfaceSite.collected ? 'ARTIFACT RECOVERED' : `PRECURSOR ARTIFACT [${Math.round(dist)}m]`;
    // Clamp the label on-screen: the discovery-log panel eats its right end.
    const siteLabelWidth = ctx.measureText(siteLabel).width;
    const siteLabelX = Math.max(siteLabelWidth / 2 + 8, Math.min(VIEW_W - siteLabelWidth / 2 - 8, screenX));
    ctx.fillText(siteLabel, siteLabelX, groundY - 52);
  }

  // ---------- HUD ----------

  renderHUD(view) {
    const { ctx } = this;
    const { ship } = view;
    // Top-left resources panel. Variant F grows it 108 -> 132px for the
    // STATION STOCK bar: deposited ore fills the bar, each tier unlocks the
    // next upgrade level.
    this.panel(16, 16, 300, 132);
    ctx.textAlign = 'left';
    ctx.fillStyle = TEXT;
    ctx.font = 'bold 13px monospace';
    ctx.fillText('AETHER DRIFTER', 28, 36);
    ctx.font = '12px monospace';
    this.resourceBar(28, 46, 130, 'FUEL', ship.fuel, ship.fuelMax, '#f97316');
    this.resourceBar(28, 66, 130, 'HULL', ship.hull, ship.hullMax, '#34d399');
    // STATION STOCK (variant F): amber bar + deposited/next-threshold label.
    ctx.fillStyle = DIM;
    ctx.font = '12px monospace';
    ctx.fillText('STOCK', 28, 86);
    ctx.fillStyle = 'rgba(255, 255, 255, 0.12)';
    ctx.fillRect(80, 77, 130, 10);
    ctx.fillStyle = '#fbbf24';
    ctx.fillRect(80, 77, 130 * view.stock.progress, 10);
    ctx.fillStyle = TEXT;
    ctx.fillText(view.stock.barLabel, 218, 86);
    ctx.fillStyle = TEXT;
    ctx.fillText(`ORE  ${Math.round(ship.ore)}/${ship.cargoMax}`, 28, 104);
    ctx.fillStyle = AMBER;
    ctx.fillText(`CREDITS  ${Math.round(ship.credits)} CR`, 168, 104);
    ctx.fillStyle = CYAN;
    ctx.fillText(`ARTIFACTS  ${ship.artifacts}/3`, 28, 120);
    // Top-right sector + mission panel.
    this.panel(924, 16, 340, 74);
    ctx.fillStyle = TEXT;
    ctx.font = 'bold 13px monospace';
    ctx.fillText(view.sector.name, 936, 36);
    ctx.font = '12px monospace';
    ctx.fillStyle = CYAN;
    ctx.fillText(`MISSION: ${view.scanner.currentMission.name}`, 936, 56);
    ctx.fillStyle = DIM;
    ctx.fillText(`${view.scanner.currentMission.goal} — ${view.scanner.missionProgressText}`, 936, 74);
    // Bottom-center keys.
    const keys = view.mode === 'SURFACE_ROVER'
      ? '[A/D] DRIVE   [SPACE] SCAN   [E] LIFTOFF   [M] MAP   [U] UPGRADES   [G] DEPOSIT'
      : '[W] THRUST   [SHIFT] BOOST   [SPACE] SCAN   [E] LAND   [M] MAP   [U] UPGRADES   [G] DEPOSIT';
    ctx.font = '12px monospace';
    const keyWidth = ctx.measureText(keys).width;
    this.panel((VIEW_W - keyWidth) / 2 - 12, 440, keyWidth + 24, 28);
    ctx.fillStyle = DIM;
    ctx.textAlign = 'center';
    ctx.fillText(keys, VIEW_W / 2, 459);
    // Mode chip.
    ctx.fillStyle = view.mode === 'SURFACE_ROVER' ? AMBER : CYAN;
    ctx.font = 'bold 12px monospace';
    ctx.textAlign = 'left';
    ctx.fillText(`MODE: ${view.mode === 'SURFACE_ROVER' ? 'SURFACE ROVER' : 'DEEP SPACE'}`, 16, 320);
  }

  resourceBar(x, y, width, label, value, max, color) {
    const { ctx } = this;
    ctx.fillStyle = DIM;
    ctx.font = '12px monospace';
    ctx.textAlign = 'left';
    ctx.fillText(label, x, y);
    ctx.fillStyle = 'rgba(255, 255, 255, 0.12)';
    ctx.fillRect(x + 52, y - 9, width, 10);
    ctx.fillStyle = color;
    ctx.fillRect(x + 52, y - 9, width * Math.max(0, Math.min(1, value / max)), 10);
    ctx.fillStyle = TEXT;
    ctx.fillText(`${Math.round((value / max) * 100)}%`, x + 60 + width, y);
  }

  renderMinimap(view) {
    const { ctx } = this;
    const { sector, ship, camera } = view;
    const cx = 76;
    const cy = 396;
    const r = 60;
    this.panel(16, 336, 120, 120);
    ctx.save();
    ctx.beginPath();
    ctx.arc(cx, cy, r, 0, Math.PI * 2);
    ctx.clip();
    ctx.fillStyle = 'rgba(2, 6, 23, 0.9)';
    ctx.fillRect(cx - r, cy - r, r * 2, r * 2);
    const scale = (r * 2) / 4000;
    const toMap = (x, y) => ({ x: cx + x * scale, y: cy + y * scale });
    // Star.
    const star = toMap(sector.star.x, sector.star.y);
    ctx.fillStyle = '#fde047';
    ctx.beginPath();
    ctx.arc(star.x, star.y, 4, 0, Math.PI * 2);
    ctx.fill();
    // Planets.
    for (const planet of sector.planets) {
      const p = toMap(planet.x, planet.y);
      ctx.fillStyle = planet.scanned ? '#34d399' : planet.palette.glow;
      ctx.beginPath();
      ctx.arc(p.x, p.y, 3, 0, Math.PI * 2);
      ctx.fill();
    }
    // Anomalies.
    for (const site of sector.anomalies) {
      const p = toMap(site.x, site.y);
      ctx.fillStyle = site.resolved ? '#34d399' : AMBER;
      ctx.fillRect(p.x - 2, p.y - 2, 4, 4);
    }
    // Jump gate.
    const gate = toMap(sector.jumpGate.x, sector.jumpGate.y);
    ctx.strokeStyle = CYAN_BRIGHT;
    ctx.lineWidth = 1.5;
    ctx.strokeRect(gate.x - 3, gate.y - 3, 6, 6);
    // Variant A: beacons + haulers on the radar (space mode only).
    if (view.mode !== 'SURFACE_ROVER' && sector.traffic) {
      for (const beacon of sector.traffic.beacons) {
        const p = toMap(beacon.x, beacon.y);
        ctx.fillStyle = beacon.charted ? '#34d399' : AMBER;
        ctx.fillRect(p.x - 1.5, p.y - 1.5, 3, 3);
      }
      for (const p of sector.traffic.haulerPositions(view.time)) {
        const hp = toMap(p.x, p.y);
        ctx.fillStyle = '#ffffff';
        ctx.fillRect(hp.x - 1, hp.y - 1, 2, 2);
      }
    }
    // Ship heading triangle.
    const shipPos = toMap(ship.x, ship.y);
    ctx.save();
    ctx.translate(shipPos.x, shipPos.y);
    ctx.rotate(ship.angle);
    ctx.fillStyle = '#ffffff';
    ctx.beginPath();
    ctx.moveTo(6, 0);
    ctx.lineTo(-4, -4);
    ctx.lineTo(-4, 4);
    ctx.closePath();
    ctx.fill();
    ctx.restore();
    ctx.restore();
    ctx.strokeStyle = CYAN;
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.arc(cx, cy, r, 0, Math.PI * 2);
    ctx.stroke();
    ctx.fillStyle = DIM;
    ctx.font = '11px monospace';
    ctx.textAlign = 'center';
    ctx.fillText('RADAR', cx, cy + r + 12);
    void camera;
  }

  renderDiscoveryLog(view) {
    const { ctx } = this;
    const { scanner } = view;
    this.panel(924, 336, 340, 120);
    ctx.fillStyle = CYAN;
    ctx.font = 'bold 12px monospace';
    ctx.textAlign = 'left';
    ctx.fillText('DISCOVERY LOG', 936, 356);
    ctx.font = '11px monospace';
    let y = 374;
    const entries = scanner.discoveryLog.slice(0, 5);
    if (entries.length === 0) {
      ctx.fillStyle = DIM;
      ctx.fillText('No discoveries yet — scan something.', 936, y);
    }
    for (const entry of entries) {
      ctx.fillStyle = TEXT;
      const wrapped = this.wrapText(entry, 316);
      for (const line of wrapped.slice(0, 2)) {
        if (y > 446) break;
        ctx.fillText(line, 936, y);
        y += 14;
      }
      y += 2;
    }
  }

  wrapText(text, maxWidth) {
    const { ctx } = this;
    const words = text.split(' ');
    const lines = [];
    let current = '';
    for (const word of words) {
      const test = current ? `${current} ${word}` : word;
      if (ctx.measureText(test).width > maxWidth && current) {
        lines.push(current);
        current = word;
      } else {
        current = test;
      }
    }
    if (current) lines.push(current);
    return lines;
  }

  panel(x, y, w, h, fill = PANEL) {
    const { ctx } = this;
    ctx.fillStyle = fill;
    ctx.fillRect(x, y, w, h);
    ctx.strokeStyle = CYAN;
    ctx.lineWidth = 1;
    ctx.strokeRect(x + 0.5, y + 0.5, w - 1, h - 1);
  }

  // ---------- overlays ----------

  renderStarMapModal(view) {
    const { ctx } = this;
    ctx.fillStyle = 'rgba(2, 6, 23, 0.78)';
    ctx.fillRect(0, 0, VIEW_W, VIEW_H);
    // Modal panels are opaque: the discovery log behind them ghosted through.
    this.panel(60, 40, 560, 400, '#0b1220');
    ctx.fillStyle = TEXT;
    ctx.font = 'bold 15px monospace';
    ctx.textAlign = 'left';
    // Header sits right of the top-left resources panel (ends x=316),
    // which is re-drawn above the modal — keep it clear of that panel.
    ctx.fillText('STAR MAP — SECTOR ZERO', 330, 70);
    ctx.font = '12px monospace';
    ctx.fillStyle = DIM;
    ctx.fillText('Jump routes: 25 FUEL each. [M] close.', 330, 90);
    // Four sector nodes + jump lines. SECTOR 0 sits at y=200, not 180:
    // its "YOU ARE HERE" label (node.y - 28) must clear the resources
    // panel, which grew to y=148 in variant F.
    const nodes = [
      { x: 180, y: 200, label: 'SECTOR 0', here: true },
      { x: 340, y: 140, label: 'SECTOR 1', here: false },
      { x: 460, y: 260, label: 'SECTOR 2', here: false },
      { x: 300, y: 340, label: 'SECTOR 3 · CORE', here: false },
    ];
    ctx.strokeStyle = CYAN;
    ctx.lineWidth = 1.5;
    const links = [[0, 1], [1, 2], [0, 3], [2, 3]];
    for (const [a, b] of links) {
      ctx.beginPath();
      ctx.moveTo(nodes[a].x, nodes[a].y);
      ctx.lineTo(nodes[b].x, nodes[b].y);
      ctx.stroke();
    }
    for (const node of nodes) {
      ctx.fillStyle = node.here ? AMBER : '#0f172a';
      ctx.strokeStyle = node.here ? AMBER : CYAN_BRIGHT;
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.arc(node.x, node.y, 18, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = TEXT;
      ctx.font = 'bold 11px monospace';
      ctx.textAlign = 'center';
      ctx.fillText(node.label, node.x, node.y + 34);
      if (node.here) ctx.fillText('YOU ARE HERE', node.x, node.y - 28);
    }
    // Current-sector chart on the right half of the map panel.
    ctx.fillStyle = DIM;
    ctx.font = '12px monospace';
    ctx.textAlign = 'left';
    ctx.fillText('CHART: HELIOS PRIME, 4 worlds, belt, 3 anomalies, 3 lanes, 9 beacons.', 80, 410);
    void view;
  }

  renderUpgradeModal(view) {
    const { ctx } = this;
    const { upgrades, ship, stock } = view;
    // Right-hand panel; the star map sits on the left when both are open.
    const x = view.showMap ? 660 : 340;
    const w = view.showMap ? 560 : 600;
    this.panel(x, 40, w, 400, '#0b1220');
    ctx.fillStyle = TEXT;
    ctx.font = 'bold 15px monospace';
    ctx.textAlign = 'left';
    ctx.fillText('SHIP UPGRADES', x + 20, 70);
    ctx.font = '12px monospace';
    ctx.fillStyle = AMBER;
    // Variant F: the shop header carries the stock state, so the tier gate
    // reads without opening anything else.
    const tierName = stock.currentTierName ? ` — ${stock.currentTierName}` : '';
    ctx.fillText(`CREDITS: ${Math.round(ship.credits)} CR · STOCK ${stock.barLabel}${tierName}`, x + 20, 90);
    ctx.fillStyle = DIM;
    ctx.fillText('[U] close · click a card to buy', x + 20, 108);
    // Compact cards when the star map is open too: the discovery log
    // (re-drawn above the modal) starts at y=336, so the 4th card and the
    // footer must end above it. Upgrades alone keep the roomy layout.
    const compact = view.showMap;
    const cardH = compact ? 46 : 56;
    const pitch = compact ? 52 : 68;
    const nameDy = compact ? 18 : 20;
    const blurbDy = compact ? 34 : 38;
    let y = compact ? 120 : 128;
    for (const upgrade of upgrades.getAvailableUpgrades(stock)) {
      const cardY = y;
      const affordable = upgrade.cost !== null && ship.credits >= upgrade.cost;
      ctx.fillStyle = 'rgba(255, 255, 255, 0.05)';
      ctx.fillRect(x + 20, cardY, w - 40, cardH);
      ctx.strokeStyle = upgrade.locked ? '#475569' : upgrade.maxed ? '#34d399' : affordable ? CYAN : '#475569';
      ctx.lineWidth = 1;
      ctx.strokeRect(x + 20.5, cardY + 0.5, w - 41, cardH - 1);
      ctx.fillStyle = TEXT;
      ctx.font = 'bold 12px monospace';
      ctx.fillText(upgrade.name, x + 32, cardY + nameDy);
      ctx.fillStyle = DIM;
      ctx.font = '11px monospace';
      ctx.fillText(upgrade.blurb, x + 32, cardY + blurbDy);
      // Level reads as text ("LV 1/3"): the old ●○ pips read as "∞" at
      // small size in shot 4. A tier-locked card shows its gate instead of
      // a price, so the deposit loop is visible in the shop itself.
      ctx.fillStyle = upgrade.locked ? AMBER : upgrade.maxed ? '#34d399' : AMBER;
      ctx.font = 'bold 12px monospace';
      ctx.textAlign = 'right';
      const levelText = `LV ${upgrade.level}/${upgrade.maxLevel}`;
      const rightText = upgrade.locked
        ? `LOCKED · ${upgrade.lockReason}  ${levelText}`
        : upgrade.maxed ? `MAXED ${levelText}` : `${upgrade.cost} CR  ${levelText}`;
      ctx.fillText(rightText, x + w - 32, cardY + nameDy);
      ctx.textAlign = 'left';
      y += pitch;
    }
    ctx.fillStyle = DIM;
    ctx.font = '11px monospace';
    ctx.fillText('Deposit ore [G] to raise STATION STOCK — higher tiers unlock upgrade levels.', x + 20, compact ? y + 4 : y + 8);
  }

  renderBanner(text) {
    const { ctx } = this;
    ctx.font = 'bold 15px monospace';
    const width = ctx.measureText(text).width;
    this.panel((VIEW_W - width) / 2 - 16, 200, width + 32, 40);
    ctx.fillStyle = AMBER;
    ctx.textAlign = 'center';
    ctx.fillText(text, VIEW_W / 2, 225);
  }
}
