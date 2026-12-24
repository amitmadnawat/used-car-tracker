// The instrument icons under each lane. One line weight, drawn around (0, 0)
// in a box about 64 units wide, in whatever colour the caller has set.

const line = (g, ...points) => {
  g.beginPath()
  points.forEach(([x, y], i) => (i ? g.lineTo(x, y) : g.moveTo(x, y)))
  g.stroke()
}
const oval = (g, x, y, rx, ry, turn = 0) => { g.beginPath(); g.ellipse(x, y, rx, ry, turn, 0, Math.PI * 2); g.stroke() }
const bump = (g, w, h) => { g.beginPath(); g.ellipse(0, 0, w, h, 0, Math.PI, 0); g.stroke() }

function cymbalOnStand(g, tilt, bell) {
  line(g, [0, -6], [0, 24])
  line(g, [-11, 26], [0, 15], [11, 26])
  g.save()
  g.translate(0, -8); g.rotate(tilt)
  oval(g, 0, 0, 28, 5.5)
  g.translate(0, -4.5)
  bump(g, bell, bell * 0.8)
  g.restore()
}
function drum(g, w, h, y) {
  oval(g, 0, y, w, 6)
  g.beginPath(); g.moveTo(-w, y); g.lineTo(-w, y + h)
  g.ellipse(0, y + h, w, 6, 0, Math.PI, 0, true)
  g.lineTo(w, y); g.stroke()
}
function kick(g, side) {
  oval(g, 0, 0, 24, 24)
  oval(g, 0, 0, 17.5, 17.5)
  // the beater strikes from this foot's side
  g.beginPath(); g.arc(side * 5, 0, 4.5, 0, 7); g.fill()
  line(g, [side * 5, 0], [side * 13, 25])
}

export const ICONS = {
  hihat(g) {
    line(g, [0, -20], [0, -12]); line(g, [0, 6], [0, 24]); line(g, [-11, 26], [0, 15], [11, 26])
    g.beginPath(); g.moveTo(-27, -4); g.quadraticCurveTo(0, -20, 27, -4); g.closePath(); g.stroke()
    g.beginPath(); g.moveTo(-27, 2); g.quadraticCurveTo(0, 14, 27, 2); g.closePath(); g.stroke()
  },
  crashL: (g) => cymbalOnStand(g, -0.3, 6),
  crashR: (g) => cymbalOnStand(g, 0.3, 6),
  ride: (g) => cymbalOnStand(g, 0, 11),
  snare(g) {
    drum(g, 26, 15, -10)
    for (const x of [-13, 0, 13]) line(g, [x, -1 - Math.abs(x) * 0.08], [x, 7 - Math.abs(x) * 0.08])
    line(g, [-15, 24], [0, 17], [15, 24])
  },
  rackTom(g) {
    drum(g, 21, 21, -12)
    line(g, [0, 16], [0, 24]); line(g, [-9, 24], [9, 24])
  },
  floorTom(g) {
    drum(g, 21, 27, -18)
    for (const s of [-1, 1]) line(g, [s * 21, 2], [s * 26, 5], [s * 26, 25])
    line(g, [0, 16], [0, 26])
  },
  kickL: (g) => kick(g, -1),
  kickR: (g) => kick(g, 1),
  china(g) {
    line(g, [0, -2], [0, 24]); line(g, [-11, 26], [0, 15], [11, 26])
    g.beginPath()
    g.moveTo(-29, -15); g.quadraticCurveTo(-23, -3, -16, -4); g.lineTo(-7, -7)
    g.lineTo(-6, -14); g.lineTo(6, -14); g.lineTo(7, -7)
    g.lineTo(16, -4); g.quadraticCurveTo(23, -3, 29, -15)
    g.stroke()
  },
}
