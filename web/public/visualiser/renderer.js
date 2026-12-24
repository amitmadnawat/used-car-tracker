// Draws one complete frame of the visualiser.
//
// draw() depends only on what it is given (time, events, settings). It keeps no
// moving state between frames, so the same inputs always give the same picture.
// That is what a frame-by-frame video export needs.

import { FRAME, LANES, lookOf } from './config.js'
import { DRAW_ORDER, PIECES, STAGE_Y, paintHardware, paintPiece, pieceBox } from './kit.js'
import { ICONS } from './icons.js'

const { width: W, height: H } = FRAME
const COUNT = LANES.length

// Highway geometry. Depth 0 is the hit zone; depth FAR is the distant edge.
const CENTRE = W / 2
const HIT_Y = 738
const TOP_Y = 306
const FAR_SCALE = 0.4
const LANE_W = 102
const HORIZON = (TOP_Y - FAR_SCALE * HIT_Y) / (1 - FAR_SCALE)
const FAR = 1 / FAR_SCALE - 1
const NEAR = -0.045
const ICON_Y = 816
export const NOTE_R = 34

const EFFECT_SECONDS = 0.6

const scaleAt = (depth) => 1 / (1 + depth)
const yAt = (depth) => HORIZON + (HIT_Y - HORIZON) * scaleAt(depth)
const xAt = (edge, depth) => CENTRE + (edge - COUNT / 2) * LANE_W * scaleAt(depth) // edge 0..10
const clamp = (v, lo = 0, hi = 1) => Math.min(hi, Math.max(lo, v))

// ---- colour ----------------------------------------------------------------

const parse = (hex) => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16))
function mix(hex, other, amount) {
  const a = parse(hex), b = parse(other)
  return `rgb(${a.map((v, i) => Math.round(v + (b[i] - v) * amount)).join(',')})`
}
const alpha = (hex, a) => `rgba(${parse(hex).join(',')},${a})`
// Same hue at full brightness, for light rather than paint.
function lit(hex) {
  const c = parse(hex), top = Math.max(...c)
  return '#' + c.map((v) => Math.round((v * 255) / top * 0.86 + 36).toString(16).padStart(2, '0')).join('')
}

// Repeatable "random" number for sparks.
const chance = (seed) => {
  const s = Math.sin(seed * 127.1 + 311.7) * 43758.5453
  return s - Math.floor(s)
}

// ---- notes -----------------------------------------------------------------

export function paintNote(g, colour, look) {
  const ghost = look === 'ghost'
  const r = ghost ? NOTE_R * 0.64 : NOTE_R
  g.save()
  if (ghost) g.globalAlpha *= 0.6
  if (look === 'rays') {
    g.strokeStyle = lit(colour); g.lineWidth = 4.6; g.lineCap = 'round'
    for (let i = 0; i < 12; i++) {
      const a = (i / 12) * Math.PI * 2, c = Math.cos(a), s = Math.sin(a)
      g.beginPath(); g.moveTo(c * (r + 5), s * (r + 5)); g.lineTo(c * (r + 11), s * (r + 11)); g.stroke()
    }
  }
  g.fillStyle = 'rgba(4,5,9,.85)' // dark edge keeps stacked notes apart
  g.beginPath(); g.arc(0, 0, r + 2, 0, 7); g.fill()
  const body = g.createLinearGradient(0, -r, 0, r)
  body.addColorStop(0, mix(colour, '#ffffff', ghost ? 0.45 : 0.3))
  body.addColorStop(0.45, ghost ? mix(colour, '#ffffff', 0.18) : colour)
  body.addColorStop(1, mix(colour, '#000000', 0.28))
  g.fillStyle = body
  g.beginPath(); g.arc(0, 0, r, 0, 7); g.fill()
  g.strokeStyle = mix(colour, '#ffffff', ghost ? 0.75 : 0.55); g.lineWidth = 2.6
  g.beginPath(); g.arc(0, 0, r - 1.6, 0, 7); g.stroke()
  if (look === 'cross') {
    const q = r * 0.4
    g.lineCap = 'round'
    for (const [stroke, width] of [['rgba(4,5,9,.6)', 12], ['#ffffff', 7]]) {
      g.strokeStyle = stroke; g.lineWidth = width
      g.beginPath(); g.moveTo(-q, -q); g.lineTo(q, q); g.moveTo(q, -q); g.lineTo(-q, q); g.stroke()
    }
  }
  if (look === 'dot') {
    g.fillStyle = 'rgba(4,5,9,.6)'; g.beginPath(); g.arc(0, 0, r * 0.31, 0, 7); g.fill()
    g.fillStyle = '#ffffff'; g.beginPath(); g.arc(0, 0, r * 0.23, 0, 7); g.fill()
  }
  g.restore()
}

// ---- renderer --------------------------------------------------------------

export class Renderer {
  #scale = 0
  #cache = new Map()

  constructor(colours) { this.colours = colours }

  setColours(colours) { this.colours = colours; this.#cache.clear() }

  // Paint something once at the current resolution and reuse it. The drawing
  // is centred on (0, 0) inside a box reaching l, t, r, b away from it.
  #sprite(key, box, paint) {
    let s = this.#cache.get(key)
    if (!s) {
      const k = this.#scale
      const canvas = document.createElement('canvas')
      canvas.width = Math.ceil((box.l + box.r) * k)
      canvas.height = Math.ceil((box.t + box.b) * k)
      const g = canvas.getContext('2d')
      g.setTransform(k, 0, 0, k, box.l * k, box.t * k)
      paint(g)
      s = { canvas, x: -box.l, y: -box.t, w: canvas.width / k, h: canvas.height / k }
      this.#cache.set(key, s)
    }
    return s
  }
  #stamp(g, s) { g.drawImage(s.canvas, s.x, s.y, s.w, s.h) }

  // The canvas may be any size with a 5:4 shape; 1080 x 864 is scale 1.
  //   time    playhead in seconds
  //   events  recorded sequence, sorted by timestamp
  //   strikes live hits on the kit: [{ lane, type, velocity, age }], age in seconds
  //   travel  seconds a note takes from the far edge to the hit zone
  draw(g, { time, events, strikes = [], travel, transparent = false, hover = 0 }) {
    const scale = g.canvas.width / W
    if (scale !== this.#scale) { this.#scale = scale; this.#cache.clear() }
    g.setTransform(scale, 0, 0, scale, 0, 0)
    g.clearRect(0, 0, W, H)

    const falling = [], hits = strikes.filter((s) => s.age < EFFECT_SECONDS).map((s, i) => ({ ...s, seed: 9000 + i }))
    for (let i = 0; i < events.length; i++) {
      const e = events[i], ahead = e.timestamp - time
      if (ahead > travel) break
      if (ahead > 0) falling.push(e)
      else if (-ahead < EFFECT_SECONDS) hits.push({ ...e, age: -ahead, seed: i })
    }
    // Brightest current hit per lane drives the lane, icon and kit glow.
    const glow = new Array(COUNT + 1).fill(0), latest = new Array(COUNT + 1).fill(null)
    for (const h of hits) {
      glow[h.lane] = Math.max(glow[h.lane], (0.45 + 0.55 * (h.velocity / 127)) * Math.exp(-h.age * 7.5))
      if (!latest[h.lane] || h.age < latest[h.lane].age) latest[h.lane] = h
    }

    const full = { l: 0, t: 0, r: W, b: H }
    if (!transparent) this.#stamp(g, this.#sprite('backdrop', full, (c) => this.#paintBackdrop(c)))
    this.#stamp(g, this.#sprite('stage', full, (c) => this.#paintStage(c)))
    this.#drawTravelLines(g, time, travel)
    this.#drawLaneLight(g, glow)
    this.#stamp(g, this.#sprite('hitzone', full, (c) => this.#paintHitZone(c)))
    this.#drawKit(g, glow, latest, hover)
    for (let i = falling.length - 1; i >= 0; i--) this.#drawNote(g, falling[i], time, travel)
    for (const h of hits) this.#drawHit(g, h)
    this.#drawIcons(g, glow)
  }

  // ---- static layers ----

  #paintBackdrop(g) {
    const bg = g.createLinearGradient(0, 0, 0, H)
    bg.addColorStop(0, '#0c0e14'); bg.addColorStop(0.36, '#12151d'); bg.addColorStop(0.42, '#090a0f'); bg.addColorStop(1, '#040507')
    g.fillStyle = bg; g.fillRect(0, 0, W, H)
    // two cool stage lamps crossing behind the kit
    g.globalCompositeOperation = 'lighter'
    for (const [x, lean] of [[250, 250], [830, -250]]) {
      const beam = g.createLinearGradient(0, 0, 0, 300)
      beam.addColorStop(0, 'rgba(150,172,210,.17)'); beam.addColorStop(1, 'rgba(150,172,210,0)')
      g.fillStyle = beam
      g.beginPath(); g.moveTo(x - 16, -10); g.lineTo(x + 16, -10); g.lineTo(x + lean + 170, 300); g.lineTo(x + lean - 170, 300); g.fill()
    }
    const haze = g.createRadialGradient(CENTRE, 230, 20, CENTRE, 230, 560)
    haze.addColorStop(0, 'rgba(120,142,184,.22)'); haze.addColorStop(1, 'rgba(120,142,184,0)')
    g.fillStyle = haze; g.fillRect(0, 0, W, H)
    g.globalCompositeOperation = 'source-over'
    const edge = g.createRadialGradient(CENTRE, H * 0.5, H * 0.5, CENTRE, H * 0.5, H * 0.86)
    edge.addColorStop(0, 'rgba(0,0,0,0)'); edge.addColorStop(1, 'rgba(0,0,0,.6)')
    g.fillStyle = edge; g.fillRect(0, 0, W, H)
  }

  #quad(g, e0, e1, d0, d1) {
    g.beginPath()
    g.moveTo(xAt(e0, d1), yAt(d1)); g.lineTo(xAt(e1, d1), yAt(d1))
    g.lineTo(xAt(e1, d0), yAt(d0)); g.lineTo(xAt(e0, d0), yAt(d0))
    g.closePath()
  }

  #paintStage(g) {
    // riser: the kit stands on it and the highway runs out from under its lip
    const top = g.createLinearGradient(0, 262, 0, 300)
    top.addColorStop(0, '#171a22'); top.addColorStop(1, '#2a2f3a')
    g.fillStyle = top
    g.beginPath(); g.moveTo(96, 262); g.lineTo(984, 262); g.lineTo(1050, 300); g.lineTo(30, 300); g.closePath(); g.fill()
    g.fillStyle = '#0b0d12'; g.fillRect(30, 300, 1020, 12)
    const lip = g.createLinearGradient(30, 0, 1050, 0)
    lip.addColorStop(0, 'rgba(205,218,240,0)'); lip.addColorStop(0.5, 'rgba(215,226,245,.85)'); lip.addColorStop(1, 'rgba(205,218,240,0)')
    g.fillStyle = lip; g.fillRect(30, 299, 1020, 1.6)

    // road surface
    const road = g.createLinearGradient(0, TOP_Y, 0, yAt(NEAR))
    road.addColorStop(0, '#0a0c11'); road.addColorStop(0.6, '#10131a'); road.addColorStop(1, '#1a1e28')
    g.fillStyle = road; this.#quad(g, 0, COUNT, NEAR, FAR); g.fill()
    for (let l = 0; l < COUNT; l++) {
      if (l % 2) { g.fillStyle = 'rgba(255,255,255,.022)'; this.#quad(g, l, l + 1, NEAR, FAR); g.fill() }
      const tint = g.createLinearGradient(0, TOP_Y + 120, 0, HIT_Y)
      tint.addColorStop(0, alpha(this.colours[l], 0)); tint.addColorStop(1, alpha(this.colours[l], 0.13))
      g.fillStyle = tint; this.#quad(g, l, l + 1, NEAR, FAR); g.fill()
    }
    for (let e = 1; e < COUNT; e++) {
      const s = g.createLinearGradient(0, TOP_Y, 0, HIT_Y)
      s.addColorStop(0, 'rgba(170,186,214,.1)'); s.addColorStop(1, 'rgba(170,186,214,.34)')
      g.strokeStyle = s; g.lineWidth = 1.2
      g.beginPath(); g.moveTo(xAt(e, FAR), TOP_Y); g.lineTo(xAt(e, NEAR), yAt(NEAR)); g.stroke()
    }
    // lit rails
    g.lineCap = 'round'
    for (const e of [0, COUNT]) {
      for (const [w, a] of [[13, 0.07], [6, 0.16], [2.2, 0.95]]) {
        g.strokeStyle = `rgba(206,222,250,${a})`; g.lineWidth = w
        g.beginPath(); g.moveTo(xAt(e, FAR), TOP_Y + 1); g.lineTo(xAt(e, NEAR), yAt(NEAR)); g.stroke()
      }
    }
    const shade = g.createLinearGradient(0, TOP_Y, 0, TOP_Y + 46)
    shade.addColorStop(0, 'rgba(5,6,9,.85)'); shade.addColorStop(1, 'rgba(5,6,9,0)')
    g.fillStyle = shade; this.#quad(g, 0, COUNT, NEAR, FAR); g.fill()
    paintHardware(g)
  }

  #paintHitZone(g) {
    const y = HIT_Y, x0 = xAt(0, 0), x1 = xAt(COUNT, 0)
    const bar = g.createLinearGradient(0, y - 46, 0, y + 46)
    bar.addColorStop(0, 'rgba(190,208,240,0)'); bar.addColorStop(0.5, 'rgba(190,208,240,.12)'); bar.addColorStop(1, 'rgba(190,208,240,0)')
    g.fillStyle = bar; g.fillRect(x0, y - 46, x1 - x0, 92)
    for (let l = 0; l < COUNT; l++) {
      const x = xAt(l + 0.5, 0), c = this.colours[l]
      g.fillStyle = 'rgba(4,5,8,.72)'
      g.beginPath(); g.arc(x, y, NOTE_R + 3, 0, 7); g.fill()
      g.strokeStyle = alpha(lit(c), 0.2); g.lineWidth = 8
      g.beginPath(); g.arc(x, y, NOTE_R + 1, 0, 7); g.stroke()
      g.strokeStyle = mix(c, '#ffffff', 0.18); g.lineWidth = 3
      g.beginPath(); g.arc(x, y, NOTE_R + 1, 0, 7); g.stroke()
      g.strokeStyle = 'rgba(225,234,250,.55)'; g.lineWidth = 2
      const a = NOTE_R + 5, b = LANE_W / 2 - 1
      g.beginPath(); g.moveTo(x - b, y); g.lineTo(x - a, y); g.moveTo(x + a, y); g.lineTo(x + b, y); g.stroke()
    }
  }

  // ---- moving parts ----

  #drawTravelLines(g, time, travel) {
    // faint half-second lines give the road its sense of speed
    const step = 0.5
    for (let n = Math.ceil((time + NEAR * travel) / step); n * step < time + travel; n++) {
      const depth = ((n * step - time) / travel) * FAR
      const fade = clamp((FAR - depth) / (FAR * 0.3))
      g.strokeStyle = `rgba(190,206,236,${(n % 4 === 0 ? 0.2 : 0.08) * fade})`
      g.lineWidth = 2 * scaleAt(depth)
      g.beginPath(); g.moveTo(xAt(0, depth), yAt(depth)); g.lineTo(xAt(COUNT, depth), yAt(depth)); g.stroke()
    }
  }

  #drawLaneLight(g, glow) {
    g.save()
    g.globalCompositeOperation = 'lighter'
    for (let l = 0; l < COUNT; l++) {
      const a = glow[l + 1]
      if (a < 0.01) continue
      const c = lit(this.colours[l])
      const beam = g.createLinearGradient(0, TOP_Y, 0, HIT_Y)
      beam.addColorStop(0, alpha(c, 0.02 * a)); beam.addColorStop(0.55, alpha(c, 0.14 * a)); beam.addColorStop(1, alpha(c, 0.55 * a))
      g.fillStyle = beam; this.#quad(g, l, l + 1, NEAR, FAR); g.fill()
    }
    g.restore()
  }

  #drawNote(g, e, time, travel) {
    const depth = ((e.timestamp - time) / travel) * FAR
    const look = lookOf(e.lane, e.type), colour = this.colours[e.lane - 1]
    const b = NOTE_R + 15
    const sprite = this.#sprite(`note${e.lane}${look}`, { l: b, t: b, r: b, b }, (c) => paintNote(c, colour, look))
    const s = scaleAt(depth)
    g.save()
    g.globalAlpha = clamp((FAR - depth) / (FAR * 0.1))
    g.translate(xAt(e.lane - 0.5, depth), yAt(depth))
    g.scale(s, s)
    this.#stamp(g, sprite)
    g.restore()
  }

  #drawHit(g, h) {
    const look = lookOf(h.lane, h.type), c = lit(this.colours[h.lane - 1])
    const x = xAt(h.lane - 0.5, 0), y = HIT_Y
    const force = (look === 'ghost' ? 0.45 : 1) * (0.6 + 0.4 * (h.velocity / 127))
    const k = h.age / EFFECT_SECONDS, out = 1 - (1 - k) ** 3
    g.save()
    g.globalCompositeOperation = 'lighter'
    g.translate(x, y)

    // burst of light, whitest at the first instant
    const flash = Math.exp(-h.age * 13) * force
    if (flash > 0.01) {
      const r = NOTE_R * (1.35 + 0.5 * out)
      const core = g.createRadialGradient(0, 0, 0, 0, 0, r)
      core.addColorStop(0, `rgba(255,255,255,${flash})`); core.addColorStop(0.4, alpha(c, 0.85 * flash)); core.addColorStop(1, alpha(c, 0))
      g.fillStyle = core
      g.beginPath(); g.arc(0, 0, r, 0, 7); g.fill()
      // flame rising up the lane
      const tall = 130 * force
      const flame = g.createLinearGradient(0, 0, 0, -tall)
      flame.addColorStop(0, alpha(c, 0)); flame.addColorStop(0.28, alpha(c, 0.5 * flash)); flame.addColorStop(1, alpha(c, 0))
      g.fillStyle = flame
      g.beginPath(); g.moveTo(-NOTE_R * 0.9, 0); g.quadraticCurveTo(-NOTE_R * 0.7, -tall * 0.5, 0, -tall); g.quadraticCurveTo(NOTE_R * 0.7, -tall * 0.5, NOTE_R * 0.9, 0); g.fill()
    }
    // shock ring; a choked hit snaps shut instead of opening out
    const ring = look === 'cross' ? NOTE_R * (1.25 - 0.75 * out) : NOTE_R * (1 + 0.55 * out * force)
    g.strokeStyle = alpha(c, (1 - k) ** 2 * 0.95 * force); g.lineWidth = 5 * (1 - k) + 0.6
    g.beginPath(); g.arc(0, 0, ring, 0, 7); g.stroke()
    // sparks
    const sparks = look === 'ghost' ? 4 : look === 'cross' ? 6 : 11
    for (let i = 0; i < sparks; i++) {
      const seed = h.seed * 31 + i * 7 + h.lane
      const a = -Math.PI / 2 + (chance(seed) - 0.5) * 2.1
      const reach = (46 + 84 * chance(seed + 0.5)) * force * out
      const sx = Math.cos(a) * reach, sy = Math.sin(a) * reach + 60 * k * k
      const size = (1.4 + 2 * chance(seed + 0.8)) * (1 - k)
      g.fillStyle = i % 3 ? alpha(c, 1 - k) : `rgba(255,255,255,${1 - k})`
      g.beginPath(); g.arc(sx, sy, Math.max(size, 0.1), 0, 7); g.fill()
    }
    g.restore()
  }

  #drawIcons(g, glow) {
    const b = 42, box = { l: b, t: b, r: b, b }
    LANES.forEach((lane, l) => {
      const paint = (colour, halo) => (c) => {
        c.lineWidth = 2.6; c.lineCap = 'round'; c.lineJoin = 'round'
        if (halo) { c.shadowColor = halo; c.shadowBlur = 11 * this.#scale }
        c.strokeStyle = colour; c.fillStyle = colour
        ICONS[lane.id](c)
      }
      const light = lit(this.colours[l])
      g.save()
      g.translate(xAt(l + 0.5, 0), ICON_Y)
      this.#stamp(g, this.#sprite(`icon${l}`, box, paint('#7d8696')))
      const a = clamp(glow[l + 1] * 1.25)
      if (a > 0.01) { g.globalAlpha = a; this.#stamp(g, this.#sprite(`iconlit${l}`, box, paint(light, light))) }
      g.restore()
    })
  }

  #drawKit(g, glow, latest, hover) {
    for (const id of DRAW_ORDER) {
      const l = LANES.findIndex((x) => x.id === id), p = PIECES[id], colour = this.colours[l]
      const hit = latest[l + 1], a = glow[l + 1], age = hit?.age ?? 9
      const metalPiece = p.kind === 'cymbal' || p.kind === 'hihat'
      const box = pieceBox(p)
      const base = this.#sprite(`kit${id}`, box, (c) => paintPiece(c, p, colour))
      const tint = this.#sprite(`kitlit${id}`, box, (c) => {
        paintPiece(c, p, colour)
        c.globalCompositeOperation = 'source-atop'
        c.fillStyle = alpha(lit(colour), 0.62)
        c.fillRect(-box.l, -box.t, box.l + box.r, box.t + box.b)
      })

      if (a > 0.01) { // light spilling around the piece
        const r = (p.r ?? p.w / 2) * 1.5
        g.save()
        g.globalCompositeOperation = 'lighter'
        g.translate(p.x, p.y + (p.depth ?? 0) / 2)
        if (metalPiece) g.scale(1, 0.5)
        const halo = g.createRadialGradient(0, 0, r * 0.3, 0, 0, r)
        halo.addColorStop(0, alpha(lit(colour), 0.5 * a)); halo.addColorStop(1, alpha(lit(colour), 0))
        g.fillStyle = halo
        g.beginPath(); g.arc(0, 0, r, 0, 7); g.fill()
        g.restore()
      }

      const layer = () => {
        this.#stamp(g, base)
        const light = Math.max(a * 0.85, hover === l + 1 ? 0.2 : 0)
        if (light > 0.01) {
          g.save(); g.globalAlpha = light
          this.#stamp(g, tint); g.restore()
        }
      }
      const force = hit ? hit.velocity / 127 : 0
      const swing = metalPiece ? Math.sin(age * 26) * Math.exp(-age * 6.5) * 0.1 * force : 0
      const pulse = metalPiece ? 1 : 1 + 0.035 * force * Math.exp(-age * 16)
      g.save()
      g.translate(p.x, p.y)
      if (metalPiece) g.rotate((p.tilt * Math.PI) / 180 + (p.kind === 'hihat' ? swing * 0.4 : swing))
      g.scale(pulse, pulse)
      if (p.kind === 'hihat') {
        const gap = hit?.type === 'open_hihat' ? 12 * clamp(1.3 - age * 2.4) : 0
        g.save(); g.translate(0, 9); g.scale(1, -1); layer(); g.restore()
        g.translate(0, -gap)
      }
      layer()
      g.restore()
    }
  }
}
