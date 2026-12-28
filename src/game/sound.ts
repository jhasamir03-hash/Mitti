// Every sound is synthesised: no samples. The music is a slow random walk over a pentatonic scale.
export class Sound {
  private ctx: AudioContext | null = null
  private out: GainNode | null = null
  private noise: AudioBuffer | null = null
  private nextNote = 0
  private step = 4
  enabled = true

  unlock() {
    try {
      if (!this.ctx) {
        this.ctx = new AudioContext()
        this.out = this.ctx.createGain()
        this.out.gain.value = 0.5
        this.out.connect(this.ctx.destination)
        const b = this.ctx.createBuffer(1, this.ctx.sampleRate, this.ctx.sampleRate)
        const d = b.getChannelData(0)
        for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1
        this.noise = b
        this.nextNote = this.ctx.currentTime + 4
      }
      if (this.ctx.state === 'suspended') void this.ctx.resume()
    } catch {
      this.ctx = null
    }
  }

  private thud(freq: number, dur: number, vol: number, q = 1) {
    const c = this.ctx
    if (!c || !this.enabled) return
    const s = c.createBufferSource(), f = c.createBiquadFilter(), g = c.createGain()
    s.buffer = this.noise
    f.type = 'bandpass'
    f.frequency.value = freq * (0.9 + Math.random() * 0.2)
    f.Q.value = q
    g.gain.setValueAtTime(vol, c.currentTime)
    g.gain.exponentialRampToValueAtTime(0.001, c.currentTime + dur)
    s.connect(f).connect(g).connect(this.out!)
    s.start(c.currentTime, Math.random() * 0.8, dur)
  }
  private tone(f0: number, f1: number, dur: number, vol: number, type: OscillatorType = 'sine', at = 0) {
    const c = this.ctx
    if (!c || !this.enabled) return
    const t = at || c.currentTime
    const o = c.createOscillator(), g = c.createGain()
    o.type = type
    o.frequency.setValueAtTime(f0, t)
    o.frequency.exponentialRampToValueAtTime(Math.max(20, f1), t + dur)
    g.gain.setValueAtTime(0.0001, t)
    g.gain.exponentialRampToValueAtTime(vol, t + 0.012)
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur)
    o.connect(g).connect(this.out!)
    o.start(t)
    o.stop(t + dur + 0.02)
  }

  dig(hard: boolean) { this.thud(hard ? 1500 : 480, 0.09, 0.35, hard ? 3 : 1) }
  broke(hard: boolean) { this.thud(hard ? 900 : 320, 0.2, 0.7) }
  place() { this.thud(620, 0.11, 0.5, 2); this.tone(170, 90, 0.09, 0.25) }
  stepOn() { this.thud(260, 0.07, 0.12) }
  pickup() { this.tone(520, 880, 0.1, 0.16, 'triangle') }
  craft() { this.tone(392, 392, 0.12, 0.2, 'triangle'); this.tone(588, 588, 0.2, 0.2, 'triangle', (this.ctx?.currentTime ?? 0) + 0.09) }
  equip() { this.thud(760, 0.09, 0.38, 2); this.tone(300, 460, 0.13, 0.16, 'triangle') }
  hit() { this.thud(700, 0.12, 0.6); this.tone(240, 110, 0.12, 0.3, 'square') }
  hurt() { this.tone(300, 120, 0.22, 0.32, 'sawtooth') }
  eat() { this.thud(1100, 0.08, 0.4, 2) }
  splash() { this.thud(1200, 0.35, 0.4, 0.6) }
  creature(pitch: number) { this.tone(pitch, pitch * 0.72, 0.28, 0.12, 'sawtooth') }
  ignite() { this.thud(320, 0.45, 0.5, 0.8); this.tone(130, 430, 0.38, 0.18, 'sine') }
  portal() { this.tone(230, 64, 0.95, 0.3, 'sine'); this.thud(180, 0.85, 0.35, 0.5) }
  eyeThrow() {
    const at = (this.ctx?.currentTime ?? 0) + 0.08
    this.tone(740, 1180, 0.32, 0.14, 'triangle')
    this.tone(980, 1480, 0.4, 0.1, 'sine', at)
  }
  eyePlace() { this.tone(560, 920, 0.2, 0.18, 'triangle'); this.thud(900, 0.12, 0.3, 1.4) }
  barter() {
    const at = (this.ctx?.currentTime ?? 0) + 0.13
    this.tone(172, 118, 0.22, 0.16, 'sawtooth')
    this.tone(232, 158, 0.18, 0.12, 'square', at)
  }
  fireball() { this.thud(900, 0.26, 0.42, 1.2); this.tone(520, 140, 0.3, 0.16, 'sawtooth') }
  roar() { this.tone(120, 44, 1.5, 0.42, 'sawtooth'); this.thud(260, 1.25, 0.5, 0.6) }
  dragonHurt() { this.tone(300, 88, 0.4, 0.32, 'sawtooth'); this.thud(520, 0.3, 0.5) }
  explode() { this.thud(120, 0.7, 0.85, 0.5); this.tone(92, 30, 0.62, 0.4, 'sawtooth') }
  crystal() { this.tone(1200, 360, 0.32, 0.2, 'triangle'); this.thud(1400, 0.2, 0.4, 1.5) }
  endPortal() { this.tone(160, 52, 1.35, 0.34, 'sine'); this.thud(160, 1.15, 0.3, 0.6) }

  /** call every frame */
  tick() {
    const c = this.ctx
    if (!c || !this.enabled || c.currentTime < this.nextNote) return
    const scale = [0, 2, 5, 7, 9]
    this.step = Math.max(0, Math.min(11, this.step + Math.floor(Math.random() * 5) - 2))
    const f = 196 * 2 ** ((scale[this.step % 5] + 12 * Math.floor(this.step / 5)) / 12)
    this.tone(f, f * 0.998, 1.8, 0.07, 'triangle', c.currentTime + 0.01)
    if (Math.random() < 0.3) this.tone(f / 2, f / 2, 2.4, 0.06, 'sine', c.currentTime + 0.01)
    this.nextNote = c.currentTime + (Math.random() < 0.16 ? 5 + Math.random() * 9 : 0.4 + Math.floor(Math.random() * 3) * 0.4)
  }

  dispose() {
    if (!this.ctx) return
    const ctx = this.ctx
    this.ctx = null
    this.out = null
    this.noise = null
    void ctx.close().catch(() => {})
  }
}
