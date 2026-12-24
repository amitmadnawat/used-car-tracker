// Synthesised acoustic-style drum sounds (no recordings are used).

const NOISE_SECONDS = 2
let ctx, drums, noise
let muted = false
const ringing = new Map() // lane -> gain nodes still sounding, so a choke can stop them

export function wakeAudio() {
  if (!ctx) {
    if (navigator.audioSession) navigator.audioSession.type = 'playback' // iPhone
    ctx = new AudioContext({ latencyHint: 'interactive' })
    const limiter = ctx.createDynamicsCompressor()
    limiter.threshold.value = -12
    limiter.ratio.value = 5
    limiter.attack.value = 0.002
    limiter.release.value = 0.12
    limiter.connect(ctx.destination)
    drums = ctx.createGain()
    drums.gain.value = muted ? 0 : 0.85
    drums.connect(limiter)
    const room = ctx.createConvolver()
    room.buffer = roomImpulse(1.3)
    const send = ctx.createGain()
    send.gain.value = 0.22
    drums.connect(send).connect(room).connect(limiter)
    noise = ctx.createBuffer(1, ctx.sampleRate * NOISE_SECONDS, ctx.sampleRate)
    const data = noise.getChannelData(0)
    for (let i = 0; i < data.length; i++) data[i] = Math.random() * 2 - 1
  }
  if (ctx.state !== 'running') ctx.resume()
}

export function setMuted(value) {
  muted = value
  if (drums) drums.gain.setTargetAtTime(muted ? 0 : 0.85, ctx.currentTime, 0.01)
}

function roomImpulse(seconds) {
  const length = ctx.sampleRate * seconds
  const buffer = ctx.createBuffer(2, length, ctx.sampleRate)
  for (let c = 0; c < 2; c++) {
    const d = buffer.getChannelData(c)
    for (let i = 0; i < length; i++) d[i] = (Math.random() * 2 - 1) * (1 - i / length) ** 3.4
  }
  return buffer
}

// ---- building blocks -------------------------------------------------------

function fade(t, peak, decay) {
  const g = ctx.createGain()
  g.gain.setValueAtTime(0.0001, t)
  g.gain.exponentialRampToValueAtTime(Math.max(peak, 0.0002), t + 0.0015)
  g.gain.exponentialRampToValueAtTime(0.0001, t + 0.0015 + decay)
  return g
}
function tone(shape, from, to, glide, t, peak, decay, out) {
  const o = ctx.createOscillator()
  o.type = shape
  o.frequency.setValueAtTime(from, t)
  if (to !== from) o.frequency.exponentialRampToValueAtTime(to, t + glide)
  o.connect(fade(t, peak, decay)).connect(out)
  o.start(t)
  o.stop(t + decay + 0.05)
}
function hiss(filter, freq, q, t, peak, decay, out) {
  const s = ctx.createBufferSource()
  s.buffer = noise
  s.loop = true
  const f = ctx.createBiquadFilter()
  f.type = filter
  f.frequency.value = freq
  f.Q.value = q
  s.connect(f).connect(fade(t, peak, decay)).connect(out)
  s.start(t, Math.random() * NOISE_SECONDS)
  s.stop(t + decay + 0.05)
}
// Six clashing square waves, filtered: the classic recipe for a metallic ring.
function metal(base, band, cut, t, peak, decay, out) {
  const b = ctx.createBiquadFilter()
  b.type = 'bandpass'
  b.frequency.value = band
  b.Q.value = 0.55
  const h = ctx.createBiquadFilter()
  h.type = 'highpass'
  h.frequency.value = cut
  b.connect(h).connect(fade(t, peak, decay)).connect(out)
  for (const ratio of [2, 3, 4.16, 5.43, 6.79, 8.21]) {
    const o = ctx.createOscillator()
    o.type = 'square'
    o.frequency.value = base * ratio
    o.connect(b)
    o.start(t)
    o.stop(t + decay + 0.05)
  }
}

// ---- instruments -----------------------------------------------------------

function kick(t, v, out, f) {
  tone('sine', f * 3.4, f, 0.05, t, 1.1 * v, 0.42, out)
  hiss('bandpass', 2900, 0.9, t, 0.5 * v, 0.022, out)
}
function tom(t, v, out, f) {
  tone('sine', f * 1.55, f, 0.05, t, 0.95 * v, 0.34 + 34 / f, out)
  tone('triangle', f * 1.5, f * 1.4, 0.2, t, 0.16 * v, 0.18, out)
  hiss('lowpass', 1400, 0.7, t, 0.3 * v, 0.05, out)
}
function crash(t, v, out, base) {
  metal(base, 8000, 4500, t, 0.3 * v, 1.9, out)
  hiss('highpass', 4200, 0.7, t, 0.46 * v, 1.8, out)
  hiss('bandpass', 3000, 0.6, t, 0.24 * v, 0.1, out)
}
const PLAY = {
  hihat(t, v, out, type) {
    const decay = type === 'open_hihat' ? 0.55 : type === 'choked_hihat' ? 0.3 : 0.05
    metal(40, 10000, 7000, t, 0.5 * v, decay, out)
    hiss('highpass', 8500, 0.7, t, 0.24 * v, decay * 0.9, out)
  },
  snare(t, v, out, type) {
    const ghost = type === 'ghost'
    tone('triangle', 200, 165, 0.1, t, 0.55 * v, 0.12, out)
    hiss('highpass', ghost ? 2600 : 1600, 0.7, t, 0.8 * v, ghost ? 0.12 : 0.23, out)
    if (!ghost) {
      tone('sine', 880, 860, 0.1, t, 0.2 * v, 0.09, out)
      hiss('bandpass', 5200, 1, t, 0.4 * v, 0.05, out)
    }
  },
  rackTom: (t, v, out) => tom(t, v, out, 152),
  floorTom: (t, v, out) => tom(t, v, out, 88),
  kickL: (t, v, out) => kick(t, v, out, 50),
  kickR: (t, v, out) => kick(t, v, out, 53),
  crashL: (t, v, out) => crash(t, v, out, 61),
  crashR: (t, v, out) => crash(t, v, out, 54),
  ride(t, v, out, type) {
    if (type === 'bell') {
      for (const [f, g] of [[742, 0.2], [1114, 0.14], [1665, 0.1], [2495, 0.06]]) tone('sine', f, f, 0, t, g * v, 1.4, out)
      metal(60, 8000, 5000, t, 0.12 * v, 0.3, out)
      return
    }
    metal(51, 8800, 5500, t, 0.2 * v, 1.3, out)
    tone('sine', 3150, 3150, 0, t, 0.06 * v, 0.8, out)
    hiss('highpass', 9000, 0.7, t, 0.09 * v, 0.35, out)
  },
  china(t, v, out) {
    metal(47, 4600, 2800, t, 0.42 * v, 1.0, out)
    hiss('bandpass', 3400, 0.5, t, 0.75 * v, 1.0, out)
  },
}

function damp(lane, t, seconds) {
  for (const g of ringing.get(lane) ?? []) {
    g.gain.cancelScheduledValues(t)
    g.gain.setTargetAtTime(0, t, seconds)
  }
  ringing.set(lane, [])
}

// Play one event `delay` seconds from now.
export function playEvent(event, laneId, pan, delay = 0) {
  if (!ctx) return
  const t = ctx.currentTime + Math.max(0, delay)
  const v = (event.velocity / 127) ** 1.3 * 1.15
  // A choke grabs whatever is still ringing; closing a hi-hat does the same.
  const choke = event.type.startsWith('choked')
  if (choke || laneId === 'hihat') damp(event.lane, t, 0.01)

  const voice = ctx.createGain()
  const side = ctx.createStereoPanner()
  side.pan.value = pan
  voice.connect(side).connect(drums)
  ringing.set(event.lane, [...(ringing.get(event.lane) ?? []).slice(-7), voice])
  PLAY[laneId](t, v, voice, event.type)
  if (choke) voice.gain.setTargetAtTime(0, t + 0.11, 0.022)
}

export function playClick(accent, delay = 0) {
  if (!ctx) return
  const t = ctx.currentTime + Math.max(0, delay)
  tone('sine', accent ? 1760 : 1180, accent ? 1760 : 1180, 0, t, accent ? 0.35 : 0.2, 0.035, drums)
}

export function silence() {
  if (!ctx) return
  for (const lane of ringing.keys()) damp(lane, ctx.currentTime, 0.02)
}
