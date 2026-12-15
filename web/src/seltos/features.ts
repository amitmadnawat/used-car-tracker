// The content of the Seltos showcase: every ADAS feature of the 2026 Kia
// Seltos HTX(A), grouped by how useful it is in Bangalore traffic.
//
// Source for the feature list: Kia India's 2026 Seltos brochure, which lists
// "ADAS Level 2 (21 features)" for HTX(A) and GTX(A). Counting the brochure's
// combined lines one by one (FCA Car / Pedestrian / Cyclist = 3, LKA & LFA = 2,
// 360 camera & Blind View Monitor = 2) gives exactly 21.
// Smart Cruise Control with Stop & Go and Parking Collision-Avoidance Assist
// (Reverse) are listed for automatic cars only, which is what HTX(A) is.
//
// "How useful" is our own opinion for Bangalore roads, not Kia's.

/** Where the feature's sensor sits on the 3D car (see carModel.ts ANCHORS). */
export type AnchorId =
  | 'frontRadar'
  | 'frontCam'
  | 'headlamp'
  | 'cabin'
  | 'rearRadarL'
  | 'rearRadarR'
  | 'mirrorCam'
  | 'door'
  | 'rearSensors'
  | 'roofCam'

export type Category = 'daily' | 'sometimes' | 'rarely'

export interface Feature {
  id: string
  /** Short code Kia uses, e.g. FCA-Ped. */
  code: string
  name: string
  /** One line shown on the hero labels and the side rail. */
  short: string
  category: Category
  anchor: AnchorId
  /** The big headline line in the feature's fold. */
  tagline: string
  what: string
  bangalore: string
  limits: string
  /** Three steps shown under the animation; they follow the scroll. */
  steps: [string, string, string]
}

export const CATEGORIES: Record<Category, { title: string; kicker: string; blurb: string }> = {
  daily: {
    title: 'Useful every single day',
    kicker: 'Tier 1',
    blurb:
      'Crawling down Outer Ring Road, squeezing out of a mall basement, scooters on both sides. These are the ones that earn their keep on every trip.',
  },
  sometimes: {
    title: 'Occasionally useful',
    kicker: 'Tier 2',
    blurb:
      'Brilliant on the airport road, a night run to Mysuru or a weekend in Coorg. In city traffic they mostly stay quiet in the background.',
  },
  rarely: {
    title: 'Not so useful here',
    kicker: 'Tier 3',
    blurb:
      'Clever tech that needs clean, painted lanes. On most Bangalore roads you will probably switch these off or ignore them.',
  },
}

export const FEATURES: Feature[] = [
  // ---------------------------------------------------------------- daily
  {
    id: 'scc',
    code: 'SCC S&G',
    name: 'Smart Cruise Control with Stop & Go',
    short: 'Keeps your gap, stops and goes in traffic',
    category: 'daily',
    anchor: 'frontRadar',
    tagline: 'Silk Board, on autopilot for your feet.',
    what:
      'You set a speed and a following gap. The front radar and camera lock on to the car ahead: the Seltos slows when it slows, brakes all the way to a stop, and pulls away again when traffic moves.',
    bangalore:
      'The single biggest stress saver in stop-start traffic. On ORR or Hosur Road your right foot gets to rest while the car handles the crawl.',
    limits:
      'Bikes cutting into the gap make it brake often. After a longer stop you may need to tap the accelerator or the switch to resume.',
    steps: ['Locks on to the car ahead', 'Brakes to a full stop behind it', 'Moves off again with traffic'],
  },
  {
    id: 'fcw',
    code: 'FCW',
    name: 'Forward Collision Warning',
    short: 'Warns before you hit the car in front',
    category: 'daily',
    anchor: 'frontRadar',
    tagline: 'A shout before the crunch.',
    what:
      'Watches how fast you are closing in on what is ahead. If a crash looks likely, it flashes a warning in the cluster and sounds a chime so you brake in time.',
    bangalore:
      'Buses stop without warning, autos brake for a passenger, the car ahead swerves around a pothole. That half second of extra warning matters.',
    limits:
      'It can be jumpy with vehicles cutting in close, which is normal in Bangalore. You can set the warning timing to Late in the settings.',
    steps: ['Car ahead brakes hard', 'Cluster flashes and chimes', 'You brake in time'],
  },
  {
    id: 'fca-car',
    code: 'FCA-Car',
    name: 'Forward Collision-Avoidance Assist: Car',
    short: 'Brakes by itself for vehicles ahead',
    category: 'daily',
    anchor: 'frontRadar',
    tagline: 'When you do not brake, it does.',
    what:
      'The next step after the warning. If you still do not react, the Seltos brakes on its own, hard, to avoid the car ahead or at least cut the speed of the impact.',
    bangalore:
      'The classic moment: you glance at Maps, traffic ahead stops dead. This is the feature that saves the bumper and much more.',
    limits:
      'It is a last resort, not a driving style. It works best on vehicles it can clearly see; odd shapes like handcarts or fallen loads may not count.',
    steps: ['Stopped traffic ahead', 'Warning, then no reaction', 'Car brakes itself to a stop'],
  },
  {
    id: 'fca-ped',
    code: 'FCA-Ped',
    name: 'Forward Collision-Avoidance Assist: Pedestrian',
    short: 'Brakes for people stepping out',
    category: 'daily',
    anchor: 'frontRadar',
    tagline: 'Someone steps out. The car sees them.',
    what:
      'The front camera is trained to recognise people. If someone walks into your path and you do not respond, the car warns and then brakes for them.',
    bangalore:
      'People cross wherever there is a gap, often from behind a parked bus or auto. Around markets and bus stops this is genuinely reassuring.',
    limits:
      'Works within the camera\'s view and at city speeds. Someone darting out from right beside the bumper may be too close for it to help.',
    steps: ['Person steps out from behind a bus', 'Warning in the cluster', 'Automatic braking'],
  },
  {
    id: 'fca-cyc',
    code: 'FCA-Cyc',
    name: 'Forward Collision-Avoidance Assist: Cyclist',
    short: 'Brakes for cyclists in your path',
    category: 'daily',
    anchor: 'frontRadar',
    tagline: 'Two wheels, still detected.',
    what:
      'Extends the automatic braking to cyclists. It tracks a slower cyclist ahead of you and steps in if you are about to run into them.',
    bangalore:
      'Delivery cyclists, schoolkids, early-morning riders on Cubbon Park roads. They ride close to the kerb and wobble around potholes.',
    limits:
      'Kia lists cyclists, not motorbikes. Scooters ahead are usually seen like any vehicle, but do not rely on it for a rider weaving through the gap.',
    steps: ['Slow cyclist ahead', 'You close in fast', 'Car brakes and settles behind'],
  },
  {
    id: 'bcw',
    code: 'BCW',
    name: 'Blind-Spot Collision Warning',
    short: 'Lights the mirror when someone is beside you',
    category: 'daily',
    anchor: 'rearRadarR',
    tagline: 'The scooter you did not see. It did.',
    what:
      'Radars in the rear corners watch the lanes beside and behind you. A light in the door mirror glows when something is in your blind spot, and if you indicate anyway it flashes and chimes.',
    bangalore:
      'With two-wheelers filling every gap, this is probably the most used ADAS feature in the city. You will see the mirror light up all day.',
    limits:
      'It warns, it does not stop you. Very fast bikes can arrive after you have already started moving across.',
    steps: ['Car sitting in your blind spot', 'Indicator on: mirror flashes', 'Wait, then change lanes'],
  },
  {
    id: 'bvm',
    code: 'BVM',
    name: 'Blind View Monitor in Cluster',
    short: 'Shows a live side camera when you indicate',
    category: 'daily',
    anchor: 'mirrorCam',
    tagline: 'Indicate. See the gap.',
    what:
      'Flick the indicator and the round dial in the 12.3-inch digital cluster turns into a live video feed from that side\'s mirror camera, so you can see exactly what is in the lane you are moving into.',
    bangalore:
      'Turning left with scooters filtering up the kerb side is a daily danger. Seeing them on screen, right in front of you, is a big confidence boost.',
    limits:
      'The picture is only as good as the lens: rain, dirt or night glare make it harder to read. Still look over your shoulder.',
    steps: ['Indicate left', 'Dial becomes a live camera', 'Scooter spotted, wait for it'],
  },
  {
    id: 'cam360',
    code: 'SVM',
    name: '360° Camera',
    short: 'Bird\'s-eye view all around the car',
    category: 'daily',
    anchor: 'roofCam',
    tagline: 'Park like you can fly.',
    what:
      'Four wide-angle cameras (grille, tailgate and both mirrors) are stitched into one top-down view of the car and everything around it, on the 12.3-inch screen.',
    bangalore:
      'Tight apartment basements, ramps with pillars, roadside parking between two cars on a narrow street. This turns stressful parking into a non-event.',
    limits:
      'The stitched image bends tall objects near the seams. Use it with the sensors and mirrors, not instead of them.',
    steps: ['Tight spot between two cars', 'Four cameras stitched together', 'Slot in with centimetres to spare'],
  },
  {
    id: 'pcar',
    code: 'PCA-R',
    name: 'Parking Collision-Avoidance Assist: Reverse',
    short: 'Brakes when you reverse towards something',
    category: 'daily',
    anchor: 'rearSensors',
    tagline: 'Reversing. Pillar. Stopped.',
    what:
      'When you reverse at low speed, the rear sensors and camera look for obstacles and people. If you are about to hit one, it beeps faster and faster, then brakes for you.',
    bangalore:
      'Mall and office basements are full of pillars and people walking behind cars. Reversing out of home with kids around is the other one.',
    limits:
      'Low speeds only. Thin poles, chains and kerbs can be missed by ultrasonic sensors.',
    steps: ['Reversing in a basement', 'Beeps get faster', 'Car brakes before the pillar'],
  },
  {
    id: 'rccw',
    code: 'RCCW',
    name: 'Rear Cross-Traffic Collision Warning',
    short: 'Warns of traffic crossing behind you',
    category: 'daily',
    anchor: 'rearRadarL',
    tagline: 'Eyes in the back of the car.',
    what:
      'When you reverse out of a parking spot, the rear corner radars look left and right along the road behind you and warn if a vehicle is coming.',
    bangalore:
      'Reversing out of a nose-in spot outside a shop or a crowded apartment lane, with your view blocked by the cars next to you.',
    limits:
      'Fast traffic or vehicles hidden behind a large van may be spotted late.',
    steps: ['Backing out blind', 'Car approaching from the side', 'Warning: you stop'],
  },
  {
    id: 'sew',
    code: 'SEW',
    name: 'Safe Exit Warning',
    short: 'Stops you opening a door into a scooter',
    category: 'daily',
    anchor: 'door',
    tagline: 'Not the door. Not now.',
    what:
      'After you stop, the rear radars keep watching. If you go to open a door while a vehicle is coming from behind, it warns you with a chime and a message.',
    bangalore:
      'Scooters squeeze past parked cars at full speed. Getting out on the road side in Jayanagar or Malleshwaram is exactly when this helps.',
    limits:
      'It warns but does not lock the doors. Kids in the back should still be taught to look.',
    steps: ['Parked on the roadside', 'Scooter coming up fast', 'Door warning until it passes'],
  },
  {
    id: 'lvda',
    code: 'LVDA',
    name: 'Leading Vehicle Departure Alert',
    short: 'Tells you when the car ahead moves off',
    category: 'daily',
    anchor: 'frontCam',
    tagline: 'Green light. Time to go.',
    what:
      'When you are stopped behind another car and it drives away, a chime and a message tell you that traffic ahead has moved.',
    bangalore:
      'Long signals at Hebbal or Trinity, when attention drifts. It saves you from the honking chorus behind you.',
    limits:
      'Small and simple, but it can chime at a crawl when the car ahead only rolls forward a little.',
    steps: ['Waiting at a long signal', 'Car ahead drives off', 'Chime: your turn'],
  },

  // ------------------------------------------------------------ sometimes
  {
    id: 'bca',
    code: 'BCA',
    name: 'Blind-Spot Collision-Avoidance Assist',
    short: 'Nudges you back if you change lanes into a car',
    category: 'sometimes',
    anchor: 'rearRadarR',
    tagline: 'It pulls you back into your lane.',
    what:
      'If you start changing lanes while something is in your blind spot, the car brakes gently on one side to steer you back into your lane.',
    bangalore:
      'Great on wider roads like the airport road. In slow city traffic, lane changes are short and close, so it rarely steps in.',
    limits:
      'Works above a minimum speed and only when lane lines are visible. Can feel surprising the first time.',
    steps: ['You start a lane change', 'Car in the blind spot', 'Brakes on one side, back in lane'],
  },
  {
    id: 'rcca',
    code: 'RCCA',
    name: 'Rear Cross-Traffic Collision-Avoidance Assist',
    short: 'Brakes if traffic crosses while you reverse',
    category: 'sometimes',
    anchor: 'rearRadarL',
    tagline: 'Backing out? It hits the brakes.',
    what:
      'The braking partner of the cross-traffic warning. If you keep reversing after the warning, the car brakes automatically to avoid the crossing vehicle.',
    bangalore:
      'A good safety net for blind reversing in busy lanes. You need the warning more often than the braking.',
    limits:
      'Low speed only. It cannot see traffic hidden behind a large van or a wall until it is close.',
    steps: ['Reversing, view blocked', 'Warning ignored', 'Car brakes for you'],
  },
  {
    id: 'fca-jt',
    code: 'FCA-JT',
    name: 'Forward Collision-Avoidance Assist: Junction Turning',
    short: 'Brakes when turning across oncoming traffic',
    category: 'sometimes',
    anchor: 'frontRadar',
    tagline: 'Turning right across traffic, covered.',
    what:
      'When you turn right at a junction (across the oncoming lane, as we drive on the left), it watches for oncoming cars and brakes if you are about to turn into one.',
    bangalore:
      'Useful at open junctions and U-turn gaps. In packed city traffic, turns are slow and you are usually looking anyway.',
    limits:
      'Needs a clear view of the oncoming vehicle. Very slow, crowded junctions are not where it shines.',
    steps: ['You start a right turn', 'Oncoming car closing in', 'Car brakes, lets it pass'],
  },
  {
    id: 'fca-do',
    code: 'FCA-DO',
    name: 'Forward Collision-Avoidance Assist: Direct Oncoming',
    short: 'Reacts to a car overtaking into your lane',
    category: 'sometimes',
    anchor: 'frontRadar',
    tagline: 'Wrong-side overtaker, head-on.',
    what:
      'On undivided roads, it watches for an oncoming vehicle drifting into your lane, for example while overtaking a truck, and warns and brakes to soften a head-on.',
    bangalore:
      'Mostly a highway feature: two-lane roads to Nandi Hills, Sakleshpur or Kanakapura. In the city, divided roads make it rare.',
    limits:
      'It can reduce the crash speed, not perform miracles. Hard to test, easy to be glad it is there.',
    steps: ['Oncoming car overtakes a truck', 'It is in your lane', 'Warning and braking'],
  },
  {
    id: 'lfa',
    code: 'LFA',
    name: 'Lane Following Assist',
    short: 'Keeps you centred in the lane',
    category: 'sometimes',
    anchor: 'frontCam',
    tagline: 'Hands on, effort off.',
    what:
      'Reads the lane lines (or follows the car ahead) and gently steers to keep you in the middle of the lane. Combined with Smart Cruise Control it takes much of the work out of long drives.',
    bangalore:
      'Excellent on the Mysuru expressway, NICE road and the airport road. Inside the city, faded paint and lane-straddling traffic leave it confused.',
    limits:
      'Hands must stay on the wheel. Needs clear markings and gentle curves.',
    steps: ['Highway with clear lanes', 'Camera reads both lines', 'Steering keeps you centred'],
  },
  {
    id: 'hba',
    code: 'HBA',
    name: 'High Beam Assist',
    short: 'Dips your high beams for other drivers',
    category: 'sometimes',
    anchor: 'headlamp',
    tagline: 'Full beam, without blinding anyone.',
    what:
      'At night it uses the high beam whenever the road is dark, and dips to low beam on its own when it sees headlights coming or tail lights ahead.',
    bangalore:
      'Pointless under city streetlights, great on dark highways and ghat roads. Bonus: you stop being the person blinding everyone.',
    limits:
      'Can be slow to dip for cyclists or vehicles without bright lights.',
    steps: ['Dark road, high beam on', 'Oncoming headlights: dips', 'Road clear: high beam back'],
  },
  {
    id: 'daw',
    code: 'DAW',
    name: 'Driver Attention Warning',
    short: 'Suggests a break when you seem tired',
    category: 'sometimes',
    anchor: 'cabin',
    tagline: 'Coffee break, recommended by your car.',
    what:
      'Watches your steering and lane position over time. If your driving starts to look tired or distracted, it shows a coffee-cup message suggesting a break.',
    bangalore:
      'Matters on long trips, like a late drive back from Goa or Chennai, not on the school run.',
    limits:
      'It reads patterns, not your face. Treat it as a reminder, not a guarantee.',
    steps: ['Long drive, hours in', 'Small weaves, slower reactions', 'Break suggested in the cluster'],
  },

  // --------------------------------------------------------------- rarely
  {
    id: 'ldw',
    code: 'LDW',
    name: 'Lane Departure Warning',
    short: 'Beeps when you drift over a lane line',
    category: 'rarely',
    anchor: 'frontCam',
    tagline: 'Beep. Beep. Beep.',
    what:
      'If you drift over a painted lane line without indicating, it warns you with a beep and a light in the cluster.',
    bangalore:
      'City lanes are suggestions, and everyone straddles them to avoid potholes. Expect constant beeps, which is why many owners switch it off.',
    limits:
      'Needs visible paint. Useful again on highways, where drifting is a real sign of trouble.',
    steps: ['Drifting over the line', 'Line lights up, beep', 'You steer back'],
  },
  {
    id: 'lka',
    code: 'LKA',
    name: 'Lane Keeping Assist',
    short: 'Steers you back if you drift out of the lane',
    category: 'rarely',
    anchor: 'frontCam',
    tagline: 'A nudge back from the edge.',
    what:
      'A step beyond the warning: if you drift towards a line, the car gently steers you back inside the lane.',
    bangalore:
      'In the city it tugs at the wheel when you dodge a pothole or make room for an ambulance. Calmer on highways, but Lane Following Assist does the job better.',
    limits:
      'Only works with clear markings, and the tug can feel like the car fighting you.',
    steps: ['You drift towards the line', 'Wheel nudges back', 'Back in the lane'],
  },
]

/** Features in page order, numbered 1–21. */
export const numbered = FEATURES.map((f, i) => ({ ...f, n: i + 1 }))

export const byId = (id: string) => numbered.find((f) => f.id === id)!
