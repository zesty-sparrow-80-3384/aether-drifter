// ProceduralAudio — every sound in AETHER DRIFTER is synthesized with the
// Web Audio API. No audio files, no network. The context unlocks on the
// first user gesture; until then every call is a silent no-op.
export class ProceduralAudio {
  constructor() {
    this.context = null;
    this.master = null;
    this.thrusterNodes = null;
    this.droneNodes = null;
    this.enabled = true;
  }

  unlockAudio() {
    if (this.context) {
      if (this.context.state === 'suspended') void this.context.resume();
      return;
    }
    try {
      const AudioContext = window.AudioContext || window.webkitAudioContext;
      if (!AudioContext) return;
      this.context = new AudioContext();
      this.master = this.context.createGain();
      this.master.gain.value = 0.35;
      this.master.connect(this.context.destination);
      this.startAmbientDrone();
    } catch {
      this.context = null;
    }
  }

  startAmbientDrone() {
    if (!this.context) return;
    const oscA = this.context.createOscillator();
    const oscB = this.context.createOscillator();
    const gain = this.context.createGain();
    oscA.type = 'sine';
    oscA.frequency.value = 55;
    oscB.type = 'sine';
    oscB.frequency.value = 55.7;
    gain.gain.value = 0.05;
    oscA.connect(gain);
    oscB.connect(gain);
    gain.connect(this.master);
    oscA.start();
    oscB.start();
    this.droneNodes = { oscA, oscB, gain };
  }

  // Continuous engine hum whose pitch follows thrust; call every frame.
  setThrusterHum(active, boost) {
    if (!this.context || !this.enabled) return;
    if (active && !this.thrusterNodes) {
      const osc = this.context.createOscillator();
      const gain = this.context.createGain();
      const filter = this.context.createBiquadFilter();
      osc.type = 'sawtooth';
      osc.frequency.value = boost ? 110 : 82;
      filter.type = 'lowpass';
      filter.frequency.value = 420;
      gain.gain.value = 0.0;
      osc.connect(filter);
      filter.connect(gain);
      gain.connect(this.master);
      osc.start();
      this.thrusterNodes = { osc, gain, filter };
    }
    if (!this.thrusterNodes) return;
    const now = this.context.currentTime;
    const targetGain = active ? (boost ? 0.16 : 0.09) : 0;
    const targetFreq = boost ? 132 : 96;
    this.thrusterNodes.gain.gain.setTargetAtTime(targetGain, now, 0.08);
    this.thrusterNodes.osc.frequency.setTargetAtTime(targetFreq, now, 0.1);
  }

  triggerScanPulse() {
    if (!this.context || !this.enabled) return;
    const now = this.context.currentTime;
    const osc = this.context.createOscillator();
    const gain = this.context.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(1180, now);
    osc.frequency.exponentialRampToValueAtTime(520, now + 0.45);
    gain.gain.setValueAtTime(0.22, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.5);
    osc.connect(gain);
    gain.connect(this.master);
    osc.start(now);
    osc.stop(now + 0.55);
  }

  triggerDiscoveryChime() {
    if (!this.context || !this.enabled) return;
    const now = this.context.currentTime;
    [660, 880, 1320].forEach((freq, i) => {
      const osc = this.context.createOscillator();
      const gain = this.context.createGain();
      osc.type = 'triangle';
      osc.frequency.value = freq;
      const start = now + i * 0.09;
      gain.gain.setValueAtTime(0.0001, start);
      gain.gain.exponentialRampToValueAtTime(0.18, start + 0.02);
      gain.gain.exponentialRampToValueAtTime(0.001, start + 0.5);
      osc.connect(gain);
      gain.connect(this.master);
      osc.start(start);
      osc.stop(start + 0.55);
    });
  }

  triggerJumpWarp() {
    if (!this.context || !this.enabled) return;
    const now = this.context.currentTime;
    const osc = this.context.createOscillator();
    const gain = this.context.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(180, now);
    osc.frequency.exponentialRampToValueAtTime(1400, now + 0.7);
    gain.gain.setValueAtTime(0.2, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.8);
    osc.connect(gain);
    gain.connect(this.master);
    osc.start(now);
    osc.stop(now + 0.85);
  }

  triggerAlertTone() {
    if (!this.context || !this.enabled) return;
    const now = this.context.currentTime;
    const osc = this.context.createOscillator();
    const gain = this.context.createGain();
    osc.type = 'square';
    osc.frequency.value = 220;
    gain.gain.setValueAtTime(0.12, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.3);
    osc.connect(gain);
    gain.connect(this.master);
    osc.start(now);
    osc.stop(now + 0.32);
  }
}
