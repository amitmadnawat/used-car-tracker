// Everything that describes the kit and the highway lives here, so lanes,
// colours and articulations can change without touching the drawing code.
//
// `look` is how a falling note is drawn:
//   solid  plain circle            rays  circle with short sun rays
//   cross  circle with an X        dot   circle with a small centre dot
//   ghost  smaller, see-through circle

export const FRAME = { width: 1080, height: 864, fps: 60 }

const REGULAR = { type: 'regular', label: 'Regular', look: 'solid' }
const CHOKED = { type: 'choked', label: 'Choked', look: 'cross' }
const BELL = { type: 'bell', label: 'Bell', look: 'dot' }

// Left to right. A lane's number is its position in this list, counting from 1.
export const LANES = [
  {
    id: 'hihat', name: 'Hi-hat', colour: '#2563EB', key: 'KeyA',
    articulations: [
      { type: 'closed_hihat', label: 'Closed', look: 'solid' },
      { type: 'open_hihat', label: 'Open', look: 'rays' },
      { type: 'choked_hihat', label: 'Choke', look: 'cross' },
    ],
  },
  { id: 'crashL', name: 'Left crash', colour: '#D97706', key: 'KeyS', articulations: [REGULAR, CHOKED] },
  {
    id: 'snare', name: 'Snare', colour: '#DC2626', key: 'KeyD',
    articulations: [
      { type: 'rimshot', label: 'Rimshot', look: 'solid' },
      { type: 'ghost', label: 'Ghost', look: 'ghost' },
    ],
  },
  { id: 'rackTom', name: 'Rack tom', colour: '#9333EA', key: 'KeyF', articulations: [REGULAR] },
  { id: 'kickL', name: 'Left kick', colour: '#16A34A', key: 'KeyG', articulations: [REGULAR] },
  { id: 'kickR', name: 'Right kick', colour: '#0D9488', key: 'KeyH', articulations: [REGULAR] },
  { id: 'floorTom', name: 'Floor tom', colour: '#A16207', key: 'KeyJ', articulations: [REGULAR] },
  { id: 'crashR', name: 'Right crash', colour: '#EA580C', key: 'KeyK', articulations: [REGULAR, CHOKED] },
  { id: 'ride', name: 'Ride', colour: '#0891B2', key: 'KeyL', articulations: [REGULAR, BELL, CHOKED] },
  { id: 'china', name: 'China', colour: '#7C3AED', key: 'Semicolon', articulations: [REGULAR, CHOKED] },
]

export const lookOf = (lane, type) =>
  LANES[lane - 1].articulations.find((a) => a.type === type)?.look ?? 'solid'
