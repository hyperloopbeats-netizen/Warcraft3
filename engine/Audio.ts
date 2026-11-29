class SoundManager {
  private ctx: AudioContext | null = null;
  public muted: boolean = false;

  private ensureContext(): AudioContext | null {
    if (this.muted) return null;
    if (!this.ctx && typeof window !== 'undefined') {
      const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      if (AudioCtx) {
        this.ctx = new AudioCtx();
      }
    }
    if (this.ctx && this.ctx.state === 'suspended') {
      this.ctx.resume().catch(() => {});
    }
    return this.ctx;
  }

  playTone(freq: number, duration: number, type: OscillatorType = 'triangle', volume: number = 0.06, slideTo?: number) {
    const ctx = this.ensureContext();
    if (!ctx) return;

    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, now);
    if (slideTo) {
      osc.frequency.exponentialRampToValueAtTime(slideTo, now + duration);
    }

    gain.gain.setValueAtTime(volume, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + duration);

    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start(now);
    osc.stop(now + duration);
  }

  playBuild() {
    this.playTone(180, 0.12, 'triangle', 0.09, 260);
    setTimeout(() => this.playTone(320, 0.16, 'sine', 0.07, 440), 70);
  }

  playMine(kind: 'WOOD' | 'MINERAL' = 'MINERAL') {
    if (kind === 'WOOD') {
      // Deep resonant axe-chop timber thud
      this.playTone(112 + Math.random() * 16, 0.085, 'triangle', 0.11, 40);
      this.playTone(72 + Math.random() * 10, 0.11, 'sine', 0.10, 30);
    } else {
      // Heavy low-end stone/mineral pick thud + damped strike
      this.playTone(90 + Math.random() * 14, 0.11, 'sine', 0.12, 32);
      this.playTone(148 + Math.random() * 18, 0.055, 'triangle', 0.055, 52);
    }
  }

  playTrapSnap() {
    this.playTone(145, 0.09, 'sawtooth', 0.075, 48);
    setTimeout(() => this.playTone(88, 0.12, 'sine', 0.09, 34), 25);
  }

  playDeposit() {
    this.playTone(587, 0.08, 'sine', 0.05);
    setTimeout(() => this.playTone(880, 0.12, 'sine', 0.05), 60);
  }

  playDepositTick() {
    this.playTone(523.25, 0.045, 'sine', 0.028, 659.25);
  }

  playNodeDepleted() {
    this.playTone(210, 0.12, 'triangle', 0.065, 130);
    setTimeout(() => this.playTone(145, 0.16, 'sine', 0.055, 92), 85);
  }

  playEvolution() {
    const notes = [440, 554.37, 659.25, 880];
    notes.forEach((n, idx) => {
      setTimeout(() => this.playTone(n, 0.14, 'triangle', 0.055), idx * 55);
    });
  }

  playRaidTick(urgent: boolean = false) {
    this.playTone(urgent ? 330 : 240, urgent ? 0.08 : 0.06, 'sawtooth', urgent ? 0.036 : 0.025, urgent ? 290 : 210);
  }

  playUpgrade() {
    const notes = [392, 493.88, 587.33, 783.99];
    notes.forEach((n, idx) => {
      setTimeout(() => this.playTone(n, 0.18, 'triangle', 0.07), idx * 75);
    });
  }

  playCommand() {
    this.playTone(420, 0.06, 'sine', 0.04, 520);
  }

  playAlert() {
    this.playTone(220, 0.14, 'sawtooth', 0.04, 180);
  }

  playPickupChest() {
    this.playTone(523.25, 0.08, 'triangle', 0.06, 659.25);
    setTimeout(() => this.playTone(783.99, 0.12, 'sine', 0.065, 1046.5), 65);
  }

  playShrineBlessing() {
    const notes = [392, 493.88, 587.33, 783.99];
    notes.forEach((n, idx) => {
      setTimeout(() => this.playTone(n, 0.18, 'sine', 0.055), idx * 55);
    });
  }

  playRelicEquip() {
    this.playTone(329.63, 0.1, 'triangle', 0.065, 440);
    setTimeout(() => this.playTone(659.25, 0.16, 'sine', 0.07, 880), 80);
  }

  playScrollCast() {
    this.playTone(440, 0.09, 'sine', 0.06, 740);
    setTimeout(() => this.playTone(660, 0.14, 'triangle', 0.055, 520), 60);
  }

  playScoutPing() {
    this.playTone(698.46, 0.07, 'sine', 0.045, 880);
    setTimeout(() => this.playTone(987.77, 0.1, 'sine', 0.04), 70);
  }
}

export const soundFX = new SoundManager();
