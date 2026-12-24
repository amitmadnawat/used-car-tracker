// Ties everything together: striking the kit, recording, playback and controls.

import { FRAME, LANES, lookOf } from './config.js'
import { panOf, pieceAt } from './kit.js'
import { NOTE_R, Renderer, paintNote } from './renderer.js'
import { Sequence } from './sequence.js'
import { playClick, playEvent, setMuted, silence, wakeAudio } from './audio.js'

const $ = (id) => document.getElementById(id)
const now = () => performance.now() / 1000

// ---- saved settings and sequence -------------------------------------------

const STORE = 'drum-visualiser.v1'
const DEFAULT_COLOURS = LANES.map((l) => l.colour)
const settings = {
  chosen: LANES.map((l) => l.articulations[0].type), // articulation per lane
  colours: [...DEFAULT_COLOURS],
  speed: 1, strength: 100, bpm: 100,
  click: false, loop: false, sound: true, transparent: false,
}
let sequence = new Sequence()
let undoStack = [] // earlier versions of sequence.events

const saveData = () => ({ settings, events: sequence.events })
function save() {
  try { localStorage.setItem(STORE, JSON.stringify(saveData())) } catch { /* private window: carry on unsaved */ }
}
function load(data) {
  if (!data?.settings) {
    try { data = JSON.parse(localStorage.getItem(STORE)) } catch { data = null }
  }
  if (!data) return
  for (const k in settings) if (typeof data.settings?.[k] === typeof settings[k]) settings[k] = data.settings[k]
  settings.chosen = LANES.map((l, i) => l.articulations.find((a) => a.type === settings.chosen[i])?.type ?? l.articulations[0].type)
  settings.colours = DEFAULT_COLOURS.map((c, i) => (/^#[0-9a-f]{6}$/i.test(settings.colours[i]) ? settings.colours[i] : c))
  if (Array.isArray(data.events)) sequence = new Sequence(data.events)
}

// ---- transport -------------------------------------------------------------
// The timeline position always comes from the clock (now - anchor), never from
// adding up frames, so a slow frame cannot push notes out of time.

const TAIL = 1.2 // seconds shown after the last hit
let mode = 'idle' // idle | recording | playing | paused
let anchor = 0 // clock time of timeline zero, while running
let held = 0 // position while not running
let take = [] // events of the recording in progress
let soundedTo = 0 // events before this timeline position have been handed to audio
let clickedTo = 0

const running = () => mode === 'recording' || mode === 'playing'
const position = (at = now()) => (running() ? at - anchor : held)
const travel = () => 1.8 / settings.speed
// Early enough for the first note to come in from the far edge.
const startPoint = () => (sequence.empty ? 0 : Math.min(0, sequence.first - travel()))
const endPoint = () => sequence.last + TAIL

function run(newMode, from) {
  mode = newMode
  anchor = now() - from
  soundedTo = from
  clickedTo = from
  refresh()
}
function halt(newMode, at) {
  mode = newMode
  held = at
  silence()
  refresh()
}

function startRecording() {
  wakeAudio()
  take = []
  // Recording again layers on top: the existing notes play along, so they need
  // their run-up. A click track gets one bar of count-in.
  const lead = Math.max(sequence.empty ? 0 : -startPoint(), settings.click ? (4 * 60) / settings.bpm : 0)
  run('recording', -lead)
}
function stopRecording() {
  if (take.length) {
    remember()
    sequence.add(take)
    take = []
    save()
  }
  halt('idle', startPoint())
}
function playPause() {
  wakeAudio()
  if (mode === 'recording') stopRecording()
  if (mode === 'playing') halt('paused', position())
  else if (!sequence.empty) run('playing', mode === 'paused' && held < endPoint() ? held : startPoint())
}
function restart() {
  wakeAudio()
  if (mode === 'recording') stopRecording()
  if (!sequence.empty) { silence(); run('playing', startPoint()) }
}
function remember() { undoStack = [...undoStack.slice(-19), sequence.events] }
function undo() {
  if (!undoStack.length) return
  sequence = new Sequence(undoStack.pop())
  save()
  halt('idle', startPoint())
}
function clear() {
  if (sequence.empty) return
  remember()
  sequence = new Sequence()
  save()
  halt('idle', 0)
}

// Hand sounds to the audio clock slightly early so they land exactly on time.
const LOOKAHEAD = 0.1
setInterval(() => {
  if (!running()) return
  const at = position(), until = at + LOOKAHEAD
  if (until <= soundedTo) return
  for (const e of sequence.between(soundedTo, until)) playEvent(e, LANES[e.lane - 1].id, panOf(LANES[e.lane - 1].id), e.timestamp - at)
  soundedTo = until
  if (mode === 'recording' && settings.click) {
    const beat = 60 / settings.bpm
    for (let n = Math.ceil(clickedTo / beat - 1e-6); n * beat < until; n++) playClick(n % 4 === 0, n * beat - at)
    clickedTo = until
  }
}, 25)

// ---- striking the kit ------------------------------------------------------

let strikes = [] // recent live hits, only for lighting up the picture

function strike(lane, at = now()) {
  wakeAudio()
  const type = settings.chosen[lane - 1]
  const velocity = Math.max(1, Math.round(settings.strength * (lookOf(lane, type) === 'ghost' ? 0.4 : 1)))
  const hit = { lane, type, velocity }
  playEvent(hit, LANES[lane - 1].id, panOf(LANES[lane - 1].id))
  strikes.push({ ...hit, at })
  if (mode === 'recording') {
    const timestamp = position(at)
    // A first hit a hair before the downbeat still counts as the downbeat.
    if (timestamp > -0.12) take.push({ timestamp: Math.max(0, Math.round(timestamp * 1000) / 1000), ...hit })
  }
}
const laneOf = (id) => LANES.findIndex((l) => l.id === id) + 1

const canvas = $('view')
const g = canvas.getContext('2d')
let hover = 0

function laneUnder(e) {
  const box = canvas.getBoundingClientRect()
  const x = ((e.clientX - box.left) / box.width) * FRAME.width
  const y = ((e.clientY - box.top) / box.height) * FRAME.height
  return laneOf(pieceAt(x, y, e.pointerType === 'touch' ? 14 : 7))
}
canvas.addEventListener('pointerdown', (e) => {
  if (e.button) return
  const lane = laneUnder(e)
  if (lane) strike(lane, e.timeStamp / 1000)
})
canvas.addEventListener('pointermove', (e) => {
  if (e.pointerType === 'touch') return
  setHover(laneUnder(e))
})
canvas.addEventListener('pointerleave', () => setHover(0))
function setHover(lane) {
  if (lane === hover) return
  hover = lane
  canvas.classList.toggle('over', lane > 0)
  stale = true
}

addEventListener('keydown', (e) => {
  if (e.ctrlKey || e.metaKey || e.altKey) return
  const lane = LANES.findIndex((l) => l.key === e.code) + 1
  if (lane) {
    e.preventDefault()
    if (!e.repeat) strike(lane, e.timeStamp / 1000)
    return
  }
  const digit = /^Digit(\d)$/.exec(e.code)
  if (digit && !e.repeat) {
    const l = (Number(digit[1]) + 9) % 10, options = LANES[l].articulations
    const next = (options.findIndex((a) => a.type === settings.chosen[l]) + 1) % options.length
    choose(l, options[next].type)
  }
  // Space plays and pauses, unless someone is tabbing through the controls.
  if (e.code === 'Space' && !e.repeat && !e.target.matches?.('button:focus-visible, input:focus-visible, summary:focus-visible')) {
    e.preventDefault()
    playPause()
  }
})

// Browsers slow hidden tabs down, so never keep running behind another tab.
document.addEventListener('visibilitychange', () => {
  if (!document.hidden) return
  if (mode === 'recording') stopRecording()
  else if (mode === 'playing') halt('paused', position())
})

// ---- picture ---------------------------------------------------------------

const renderer = new Renderer(settings.colours)
let stale = true // something changed while standing still

new ResizeObserver(() => {
  // Never below the native 1080 x 864; sharper on dense screens.
  const wanted = (canvas.clientWidth * devicePixelRatio) / FRAME.width
  const width = Math.round(Math.min(2, Math.max(1, wanted)) * 216) * 5
  if (canvas.width !== width) {
    canvas.width = width
    canvas.height = (width * 4) / 5
  }
  stale = true
}).observe(canvas)

function frame() {
  requestAnimationFrame(frame)
  const clock = now()
  if (mode === 'playing' && position(clock) > endPoint()) {
    if (settings.loop) run('playing', startPoint())
    else halt('idle', startPoint())
  }
  if (!running() && !strikes.length && !stale) return
  stale = false
  strikes = strikes.filter((s) => clock - s.at < 1)
  const time = position(clock)
  renderer.draw(g, {
    time,
    events: sequence.events,
    strikes: strikes.map((s) => ({ ...s, age: Math.max(0, clock - s.at) })),
    travel: travel(),
    transparent: settings.transparent,
    hover,
  })
  showTime(time)
}

// ---- controls --------------------------------------------------------------

const clockText = (s) => `${Math.floor(s / 60)}:${(Math.floor((s % 60) * 10) / 10).toFixed(1).padStart(4, '0')}`

function showTime(time) {
  const t = Math.max(0, time)
  $('clock').textContent = clockText(t)
  if (mode === 'recording') {
    const beats = Math.ceil((-time * settings.bpm) / 60)
    $('countIn').textContent = time >= 0 ? '' : settings.click ? (beats <= 4 ? beats : '') : 'Ready'
    const n = take.length
    $('total').textContent = `${n} ${n === 1 ? 'hit' : 'hits'}`
  } else {
    $('seek').value = t
  }
}

const PLAY_ICON = 'M4 2.5v11l9-5.5z', PAUSE_ICON = 'M3.5 2.5h3v11h-3zM9.5 2.5h3v11h-3z'

function refresh() {
  const recording = mode === 'recording', has = !sequence.empty
  document.body.classList.toggle('recording', recording)
  document.body.classList.toggle('seeThrough', settings.transparent)
  $('record').lastElementChild.textContent = recording ? 'Stop recording' : has ? 'Record a layer' : 'Record'
  $('play').lastElementChild.textContent = mode === 'playing' ? 'Pause' : mode === 'paused' ? 'Resume' : 'Play'
  $('play').querySelector('path').setAttribute('d', mode === 'playing' ? PAUSE_ICON : PLAY_ICON)
  $('play').disabled = $('restart').disabled = $('seek').disabled = recording || !has
  $('clear').disabled = recording || !has
  $('undo').disabled = recording || !undoStack.length
  $('seek').max = has ? endPoint() : 1
  $('total').textContent = has ? clockText(endPoint()) : ''
  $('hint').classList.toggle('off', recording || has)
  if (!recording) $('countIn').textContent = ''
  stale = true
}

$('record').onclick = () => (mode === 'recording' ? stopRecording() : startRecording())
$('play').onclick = playPause
$('restart').onclick = restart
$('undo').onclick = undo
$('clear').onclick = clear
$('seek').oninput = (e) => halt('paused', Number(e.target.value))

function choose(l, type) {
  settings.chosen[l] = type
  save()
  drawArticulations()
}
function drawArticulations() {
  const box = $('articulations')
  const focused = document.activeElement?.dataset?.pick
  box.replaceChildren(...LANES.flatMap((lane, l) => {
    if (lane.articulations.length < 2) return []
    const row = document.createElement('div')
    row.className = 'pick'
    row.setAttribute('role', 'radiogroup')
    row.setAttribute('aria-label', `${lane.name} articulation`)
    row.style.setProperty('--tone', settings.colours[l])
    const name = document.createElement('span')
    name.textContent = lane.name
    const options = document.createElement('div')
    for (const a of lane.articulations) {
      const b = document.createElement('button')
      b.dataset.pick = `${lane.id}-${a.type}`
      b.setAttribute('role', 'radio')
      b.setAttribute('aria-checked', a.type === settings.chosen[l])
      const c = document.createElement('canvas') // the real note, small
      c.width = c.height = 90
      const cg = c.getContext('2d')
      const s = 45 / (NOTE_R + 13)
      cg.setTransform(s, 0, 0, s, 45, 45)
      paintNote(cg, settings.colours[l], a.look)
      b.append(c, a.label)
      b.onclick = () => choose(l, a.type)
      options.append(b)
    }
    row.append(name, options)
    return [row]
  }))
  if (focused) box.querySelector(`[data-pick="${focused}"]`)?.focus()
}

function drawColours() {
  $('colours').replaceChildren(...LANES.map((lane, l) => {
    const label = document.createElement('label')
    const input = document.createElement('input')
    input.type = 'color'
    input.value = settings.colours[l]
    input.oninput = () => { settings.colours[l] = input.value; coloursChanged() }
    label.append(lane.name, input)
    return label
  }))
}
function coloursChanged() {
  renderer.setColours(settings.colours)
  drawArticulations()
  save()
  stale = true
}
$('resetColours').onclick = () => { settings.colours = [...DEFAULT_COLOURS]; coloursChanged(); drawColours() }

function slider(id, key, text) {
  const input = $(id)
  const show = () => { $(`${id}Out`).textContent = text(settings[key]) }
  input.value = settings[key]
  show()
  input.oninput = () => {
    settings[key] = Number(input.value)
    show()
    save()
    if (mode === 'idle') held = startPoint()
    stale = true
  }
}
function toggle(id, key, changed) {
  const input = $(id)
  input.checked = settings[key]
  input.onchange = () => { settings[key] = input.checked; save(); changed?.(); refresh() }
}

function start(data) {
  load(data)
  renderer.setColours(settings.colours)
  held = startPoint()
  slider('speed', 'speed', (v) => `${v.toFixed(1)}×`)
  slider('strength', 'strength', (v) => String(v))
  slider('bpm', 'bpm', (v) => `${v} bpm`)
  toggle('click', 'click')
  toggle('loop', 'loop')
  toggle('sound', 'sound', () => setMuted(!settings.sound))
  toggle('clearBg', 'transparent')
  setMuted(!settings.sound)
  drawArticulations()
  drawColours()
  refresh()
  frame()
  window.claude?.hot?.snapshot?.(saveData)
}
const hot = window.claude?.hot
if (hot?.ready) hot.ready(start)
else start(hot?.data)
