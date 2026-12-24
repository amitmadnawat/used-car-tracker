// The virtual drum kit: where each piece sits, how it is painted, and which
// piece is under the pointer. One piece per lane, in canvas units (1080 x 864).

export const STAGE_Y = 288 // where the stands and drums touch the riser

// x, y is the centre of the playing surface (or of the kick's front head).
export const PIECES = {
  hihat: { kind: 'hihat', x: 134, y: 156, w: 136, tilt: -3 },
  crashL: { kind: 'cymbal', x: 262, y: 66, w: 172, tilt: -9 },
  snare: { kind: 'drum', x: 312, y: 186, w: 116, depth: 40, chrome: true },
  rackTom: { kind: 'drum', x: 470, y: 88, w: 112, depth: 58 },
  kickL: { kind: 'kick', x: 451, y: 213, r: 73 },
  kickR: { kind: 'kick', x: 629, y: 213, r: 73 },
  floorTom: { kind: 'drum', x: 770, y: 172, w: 126, depth: 84 },
  crashR: { kind: 'cymbal', x: 672, y: 62, w: 176, tilt: 6 },
  ride: { kind: 'cymbal', x: 874, y: 112, w: 196, tilt: 8, bell: 1.25 },
  china: { kind: 'cymbal', x: 984, y: 48, w: 150, tilt: 12, china: true },
}
const BACK_TO_FRONT = ['crashL', 'crashR', 'china', 'ride', 'rackTom', 'floorTom', 'kickL', 'kickR', 'snare', 'hihat']

export const DRAW_ORDER = BACK_TO_FRONT
export const panOf = (id) => ((PIECES[id].x - 540) / 540) * 0.6

// Which piece is at this point? Front pieces win; `slack` widens thin cymbals.
export function pieceAt(x, y, slack = 7) {
  for (const id of [...BACK_TO_FRONT].reverse()) {
    const p = PIECES[id]
    let dx = x - p.x, dy = y - p.y
    if (p.kind === 'kick') {
      if (Math.hypot(dx, dy) <= p.r + 4) return id
    } else if (p.kind === 'drum') {
      const rim = p.w * 0.15
      if (Math.abs(dx) <= p.w / 2 + 3 && dy >= -rim - 4 && dy <= p.depth + rim + 3) return id
    } else {
      const a = (-p.tilt * Math.PI) / 180
      ;[dx, dy] = [dx * Math.cos(a) - dy * Math.sin(a), dx * Math.sin(a) + dy * Math.cos(a)]
      const rx = p.w / 2 + slack, ry = p.w * 0.1 + slack + (p.kind === 'hihat' ? 5 : 0)
      if ((dx / rx) ** 2 + (dy / ry) ** 2 <= 1) return id
    }
  }
  return null
}

// ---- painting --------------------------------------------------------------

function ramp(g, x0, y0, x1, y1, stops) {
  const grad = g.createLinearGradient(x0, y0, x1, y1)
  for (const [at, colour] of stops) grad.addColorStop(at, colour)
  return grad
}
const chrome = (g, x0, x1) => ramp(g, x0, 0, x1, 0, [
  [0, '#3a3f48'], [0.14, '#aab2be'], [0.26, '#f6f8fb'], [0.4, '#7c8592'], [0.62, '#cfd5dd'], [0.8, '#6b7380'], [1, '#2a2e35'],
])
const shell = (g, x0, x1) => ramp(g, x0, 0, x1, 0, [
  [0, '#08090c'], [0.12, '#2b2f38'], [0.27, '#7a8290'], [0.36, '#3b404b'], [0.7, '#1b1e25'], [0.92, '#343944'], [1, '#0b0c10'],
])

function paintCymbal(g, p, colour) {
  const r = p.w / 2, squash = 0.2, ry = r * squash
  // underside, for thickness
  g.fillStyle = '#3d2a0d'
  g.beginPath(); g.ellipse(0, 2.2, r, ry, 0, 0, 7); g.fill()
  g.save()
  g.scale(1, squash)
  const sheen = g.createConicGradient(0.5, 0, 0)
  const tones = p.china
    ? ['#7a5a26', '#cfa75a', '#6b4c1d', '#a37c38']
    : ['#96702c', '#f3d891', '#8a6424', '#d3a951']
  for (let i = 0; i <= 12; i++) sheen.addColorStop(i / 12, tones[i % 4])
  g.fillStyle = sheen
  g.beginPath(); g.arc(0, 0, r, 0, 7); g.fill()
  for (let q = r * 0.26; q < r - 1; q += 3.4) {
    g.strokeStyle = `rgba(50,30,5,${0.1 + 0.1 * ((q * 7) % 3 > 1.4)})`
    g.lineWidth = 1
    g.beginPath(); g.arc(0, 0, q, 0, 7); g.stroke()
  }
  if (p.china) { // turned-up outer edge
    g.strokeStyle = 'rgba(40,24,4,.55)'; g.lineWidth = 5
    g.beginPath(); g.arc(0, 0, r * 0.78, 0, 7); g.stroke()
    g.strokeStyle = 'rgba(255,232,170,.5)'; g.lineWidth = 3
    g.beginPath(); g.arc(0, 0, r * 0.84, 0, 7); g.stroke()
  }
  g.restore()
  g.strokeStyle = 'rgba(255,244,212,.75)'; g.lineWidth = 1
  g.beginPath(); g.ellipse(0, 0, r - 0.5, ry - 0.5, 0, Math.PI * 1.05, Math.PI * 1.95); g.stroke()
  // bell, felt and wing nut
  const b = r * 0.17 * (p.bell ?? 1)
  g.fillStyle = ramp(g, -b, -b, b, b * 0.4, [[0, '#fff0c0'], [0.45, '#d0a24a'], [1, '#6d4c18']])
  g.beginPath(); g.ellipse(0, -b * 0.12, b, b * 0.55, 0, 0, 7); g.fill()
  g.fillStyle = colour
  g.beginPath(); g.ellipse(0, -b * 0.52, b * 0.36, b * 0.2, 0, 0, 7); g.fill()
  g.fillStyle = '#c9d0d9'
  g.fillRect(-1.3, -b * 0.52 - 8, 2.6, 8)
}

function paintDrum(g, p, colour) {
  const r = p.w / 2, ry = p.w * 0.15, d = p.depth
  const body = () => {
    g.beginPath(); g.moveTo(-r, 0); g.lineTo(-r, d)
    g.ellipse(0, d, r, ry, 0, Math.PI, 0, true)
    g.lineTo(r, 0); g.closePath()
  }
  g.fillStyle = p.chrome ? chrome(g, -r, r) : shell(g, -r, r)
  body(); g.fill()
  g.save(); body(); g.clip()
  if (p.chrome) { g.fillStyle = 'rgba(8,10,14,.28)'; g.fillRect(-r, 0, p.w, d + ry) }
  // inlay in the lane colour
  g.strokeStyle = colour; g.lineWidth = 3.5
  g.beginPath(); g.ellipse(0, d * 0.52, r, ry, 0, 0, Math.PI); g.stroke()
  g.restore()
  for (const a of [0.16, 0.34, 0.5, 0.66, 0.84]) { // lugs follow the curve
    const x = -Math.cos(a * Math.PI) * r * 0.985, y = Math.sin(a * Math.PI) * ry
    g.fillStyle = '#d4dae2'; g.fillRect(x - 1, y + 2, 2, d - 4)
    g.fillStyle = chrome(g, x - 3.5, x + 3.5)
    g.beginPath(); g.roundRect(x - 3.5, y + d * 0.36, 7, d * 0.32, 3); g.fill()
  }
  const hoop = (y, from, to) => {
    g.strokeStyle = 'rgba(0,0,0,.55)'; g.lineWidth = 6.5
    g.beginPath(); g.ellipse(0, y + 1, r, ry, 0, from, to); g.stroke()
    g.strokeStyle = chrome(g, -r, r); g.lineWidth = 4.5
    g.beginPath(); g.ellipse(0, y, r, ry, 0, from, to); g.stroke()
  }
  hoop(d, 0, Math.PI)
  const head = g.createRadialGradient(-r * 0.25, -ry * 0.4, 2, 0, 0, r)
  head.addColorStop(0, '#fbfbf8'); head.addColorStop(0.65, '#d9dbdc'); head.addColorStop(1, '#9ea4ab')
  g.fillStyle = head
  g.beginPath(); g.ellipse(0, 0, r, ry, 0, 0, 7); g.fill()
  g.fillStyle = 'rgba(120,126,134,.22)'
  g.beginPath(); g.ellipse(0, 0, r * 0.45, ry * 0.45, 0, 0, 7); g.fill()
  hoop(0, 0, 7)
}

function paintKick(g, p, colour) {
  const r = p.r
  g.fillStyle = shell(g, -r, r)
  g.beginPath(); g.arc(0, 0, r, 0, 7); g.fill()
  g.strokeStyle = 'rgba(235,240,247,.4)'; g.lineWidth = 1.2
  g.beginPath(); g.arc(0, 0, r - 1, Math.PI * 1.08, Math.PI * 1.75); g.stroke()
  g.strokeStyle = colour; g.lineWidth = 3
  g.beginPath(); g.arc(0, 0, r - 5.5, 0, 7); g.stroke()
  const head = g.createRadialGradient(-r * 0.35, -r * 0.45, 4, 0, 0, r)
  head.addColorStop(0, '#4b515d'); head.addColorStop(0.5, '#1d2027'); head.addColorStop(1, '#0a0b0e')
  g.fillStyle = head
  g.beginPath(); g.arc(0, 0, r - 11, 0, 7); g.fill()
  g.strokeStyle = chrome(g, -r, r); g.lineWidth = 2.5
  g.beginPath(); g.arc(0, 0, r - 10, 0, 7); g.stroke()
  // a soft window reflection across the front head
  g.save()
  g.beginPath(); g.arc(0, 0, r - 12, 0, 7); g.clip()
  g.fillStyle = 'rgba(255,255,255,.06)'
  g.beginPath(); g.moveTo(-r, -r * 0.1); g.lineTo(r * 0.15, -r); g.lineTo(r * 0.6, -r); g.lineTo(-r, r * 0.55); g.fill()
  g.restore()
  g.strokeStyle = 'rgba(214,220,229,.28)'; g.lineWidth = 1.5
  for (const q of [0.34, 0.4]) { g.beginPath(); g.arc(0, 0, r * q, 0, 7); g.stroke() }
  for (let i = 0; i < 8; i++) {
    g.save(); g.rotate(((i + 0.5) / 8) * Math.PI * 2)
    g.fillStyle = '#c6cdd6'
    g.beginPath(); g.roundRect(-3, -r - 2, 6, 13, 2); g.fill()
    g.restore()
  }
}

// Size of the box a piece is painted in, measured from its centre.
export function pieceBox(p) {
  if (p.kind === 'kick') return { l: p.r + 8, t: p.r + 8, r: p.r + 8, b: p.r + 8 }
  const x = p.w / 2 + 8
  if (p.kind === 'drum') return { l: x, t: p.w * 0.15 + 8, r: x, b: p.depth + p.w * 0.15 + 8 }
  return { l: x, t: p.w * 0.1 + 18, r: x, b: p.w * 0.1 + 12 }
}

export function paintPiece(g, p, colour) {
  if (p.kind === 'kick') paintKick(g, p, colour)
  else if (p.kind === 'drum') paintDrum(g, p, colour)
  else paintCymbal(g, p, colour)
}

// Stands, legs and shadows never move, so they go on the static layer.
export function paintHardware(g) {
  g.lineCap = 'round'
  g.lineJoin = 'round'
  const rod = (points, width) => {
    for (const [colour, w, dx] of [['#14161b', width + 1.6, 0], ['#878f9b', width, 0], ['#e6eaef', width * 0.3, -width * 0.18]]) {
      g.strokeStyle = colour; g.lineWidth = w
      g.beginPath()
      points.forEach(([x, y], i) => (i ? g.lineTo(x + dx, y) : g.moveTo(x + dx, y)))
      g.stroke()
    }
  }
  const tripod = (x, spread) => {
    rod([[x, STAGE_Y - 34], [x - spread, STAGE_Y]], 3)
    rod([[x, STAGE_Y - 34], [x + spread, STAGE_Y]], 3)
    rod([[x, STAGE_Y - 34], [x + spread * 0.2, STAGE_Y + 5]], 3)
  }
  const stand = (id, footX) => {
    const p = PIECES[id]
    const knee = p.y + 62
    rod([[p.x, p.y], [footX, knee], [footX, STAGE_Y - 30]], 3.6)
    g.fillStyle = '#c3cad3'
    g.beginPath(); g.arc(footX, knee, 4.5, 0, 7); g.fill()
    tripod(footX, 26)
  }
  g.fillStyle = 'rgba(0,0,0,.45)'
  for (const [x, w] of [[134, 44], [226, 40], [312, 56], [451, 80], [629, 80], [770, 80], [900, 42], [1004, 40]]) {
    g.beginPath(); g.ellipse(x, STAGE_Y + 2, w, 7, 0, 0, 7); g.fill()
  }
  stand('crashL', 226)
  stand('crashR', 706)
  stand('ride', 900)
  stand('china', 1004)
  const hh = PIECES.hihat
  rod([[hh.x, hh.y - 26], [hh.x, STAGE_Y - 30]], 3.6)
  tripod(hh.x, 28)
  const sn = PIECES.snare
  rod([[sn.x, sn.y + 50], [sn.x, STAGE_Y - 30]], 4)
  rod([[sn.x - 46, sn.y + 52], [sn.x, sn.y + 72], [sn.x + 46, sn.y + 52]], 3.4)
  tripod(sn.x, 30)
  const tom = PIECES.rackTom
  rod([[tom.x + 8, tom.y + 60], [540, 168], [540, STAGE_Y - 30]], 4.5)
  tripod(540, 13)
  const ft = PIECES.floorTom
  for (const side of [-1, 1]) {
    const x = ft.x + side * (ft.w / 2 + 3)
    rod([[x, ft.y + 34], [x, ft.y + 74], [x + side * 7, STAGE_Y]], 4)
  }
  rod([[ft.x + 6, ft.y + 92], [ft.x + 6, STAGE_Y + 4]], 4)
  for (const id of ['kickL', 'kickR']) {
    const k = PIECES[id]
    for (const side of [-1, 1]) rod([[k.x + side * 52, k.y + 44], [k.x + side * 70, STAGE_Y + 2]], 3.6)
  }
}
