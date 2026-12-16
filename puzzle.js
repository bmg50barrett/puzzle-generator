/*
 * Puzzle Generator engine: the puzzle tables and the roll rules, with no page.
 * Browser: <script src="puzzle.js"></script>, then window.Puzzle. Node: const Puzzle = require("./puzzle.js").
 * index.html uses this file, so a roll here and a roll on the page with the same seed are the same puzzle.
 *
 * A puzzle is a list of steps. For now every puzzle has one step: an if/then ("if the party does this, then that
 * happens"). Multi-step puzzles will add steps whose clues come from the steps before them.
 *
 * The design rules every puzzle follows (from Nick's brief; see README):
 * - No hard dead ends: what lies behind a puzzle is a bonus (loot, a shortcut, lore, another route, a boon), or, for a
 *   chokepoint, there are always three ways through and failing never blocks the way.
 * - Fair logic: each mechanism works by a plain physical fact (fire is hot, water runs downhill), never by taste.
 * - Three clues, handed out, not hidden: at least three, each from a different kind of source.
 * - Hints from checks (History, Arcana, Investigation...), and a visible, limited number of chances.
 * - Creative bypasses always work, at a cost.
 */
(function (root) {
'use strict';

// ---------- seeded randomness (so a roll can be replayed from its link) ----------
const LINK_VERSION = '1'; // bump when tables or roll logic change, so old links can warn
function hashStr(str) { // string -> 32-bit seed (xmur3)
  let h = 1779033703 ^ str.length;
  for (let i = 0; i < str.length; i++) { h = Math.imul(h ^ str.charCodeAt(i), 3432918353); h = h << 13 | h >>> 19; }
  h = Math.imul(h ^ h >>> 16, 2246822507); h = Math.imul(h ^ h >>> 13, 3266489909);
  return (h ^= h >>> 16) >>> 0;
}
function mulberry32(a) {
  return () => { a |= 0; a = a + 0x6D2B79F5 | 0; let t = Math.imul(a ^ a >>> 15, 1 | a);
    t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; };
}
const stream = (seed, key) => mulberry32(hashStr(seed + ':' + key));
const newSeed = () => Array.from({ length: 6 }, () => 'abcdefghjkmnpqrstuvwxyz23456789'[Math.floor(Math.random() * 31)]).join('');
const pick = (rnd, list) => list[Math.floor(rnd() * list.length)];
function shuffle(rnd, list) {
  const a = list.slice();
  for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(rnd() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; }
  return a;
}

// ---------- settings: where the puzzle is ----------
// Each setting fills the {slots} in the mechanism text, so one mechanism reads right in a crypt or a flooded shrine.
const SETTINGS = {
  crypt: {
    label: 'Crypt or tomb', figure: 'the entombed knight', builder: 'the tomb-wrights', writer: 'a grave robber',
    journal: 'scrawled journal', witness: 'a lingering shade', barrier: 'the sealed tomb door',
    counter: 'Three candles burn in skull niches above the door.', counterOne: 'a candle gutters out',
    harm: 'necrotic', harmFrom: 'a breath of grave-cold air', guardian: 'a tomb guardian rises from its bier'
  },
  temple: {
    label: 'Temple or shrine', figure: 'the saint', builder: 'the temple masons', writer: 'an acolyte',
    journal: 'prayer book with notes in the margins', witness: 'an old caretaker', barrier: 'the bronze sanctum doors',
    counter: 'Three silver lamps hang over the doors.', counterOne: 'a lamp goes dark',
    harm: 'radiant', harmFrom: 'a flare of searing light', guardian: 'a warden statue steps down from its plinth'
  },
  arcane: {
    label: "Wizard's sanctum", figure: 'the archmage', builder: 'the archmage', writer: 'an apprentice',
    journal: 'notebook', witness: 'a chattering familiar left behind', barrier: 'the warded door',
    counter: 'Three motes of blue light circle the door.', counterOne: 'a mote winks out',
    harm: 'force', harmFrom: 'a jolt of arcane force', guardian: 'a suit of animated armor stirs'
  },
  dwarven: {
    label: 'Dwarven hall', figure: 'the forge-king', builder: 'the dwarven stonewrights', writer: 'a miner',
    journal: 'tally book', witness: 'an old prospector camped nearby', barrier: 'the stone vault door',
    counter: 'Three runes glow on the lintel.', counterOne: 'a rune goes dark',
    harm: 'bludgeoning', harmFrom: 'a shower of loose stone', guardian: 'a stone sentinel grinds awake'
  },
  fey: {
    label: 'Overgrown grove', figure: 'the Green Lady', builder: 'the old druids', writer: 'a lost forager',
    journal: 'bark-bound diary', witness: 'a talkative sprite', barrier: 'the door of woven living vines',
    counter: 'Three white blossoms are open above the door.', counterOne: 'a blossom closes',
    harm: 'piercing', harmFrom: 'a lash of thorns', guardian: 'a thicket of thorny blights tears loose'
  },
  sunken: {
    label: 'Flooded shrine', figure: 'the sea goddess', builder: 'the tide priests', writer: 'a drowned sailor',
    journal: 'waterlogged logbook', witness: 'an old fisher who once tended the shrine', barrier: 'the barnacled shrine gate',
    counter: 'Three shells glow along the arch.', counterOne: 'a shell goes dim',
    harm: 'cold', harmFrom: 'a surge of icy water', guardian: 'something armored climbs out of the flooded pit'
  }
};

// ---------- clues: four kinds of source, so the three clues never lean on one way of noticing ----------
const CHANNELS = {
  image: { label: 'Picture', where: 'In this room, in plain sight' },
  writing: { label: 'Writing', where: 'Found earlier, in another room or on a body' },
  witness: { label: 'Someone who knows', where: 'Someone the party meets nearby' },
  trace: { label: 'Physical trace', where: 'In this room, seen by anyone who looks at the mechanism' }
};

// ---------- mechanisms: the if/then cores ----------
// Every mechanism works by one plain fact (fact), shows itself in the room (room), and has at least one clue of each
// kind, two hint checks, two decoys (wrong tries), its own bypass and its own second solution for chokepoints.
const MECHANISMS = [
  {
    id: 'brazier', name: 'The Cold Brazier',
    room: 'Beside {barrier} stands a bronze brazier, cold and full of old ash. A copper pipe runs from the bowl of the brazier into the door frame.',
    if: 'the party lights a fire in the brazier',
    then: 'the heat runs up the pipe and melts a wax plug inside the frame. A counterweight drops with a thud and {barrier} swings open.',
    fact: 'Heat melts wax. Nothing else in the room gets hot.',
    clues: {
      image: ['A carving over the door shows robed figures carrying torches to the brazier, with the door open behind them.',
        'A faded mural shows {figure} warming their hands at the brazier while the door stands open.'],
      writing: ["{writer}'s {journal}: \"Kept the brazier fed every morning, so the door would stay open for the bearers.\"",
        'A chalked note on a nearby wall: "Fire in the bowl, door opens. Let it go cold and it shuts."'],
      witness: ['{witness} remembers that the room was always warm and smoky when the door was open.',
        '{witness} complains that nobody has kept the fire going here for years, "and now look, shut tight."'],
      trace: ['Old drips of wax have run out of the door frame and hardened on the floor below the pipe.',
        'The ceiling above the brazier is black with soot: it was lit often, for a long time.']
    },
    hints: [{ skill: 'Investigation', text: 'The pipe is not for smoke: it runs from the bowl into the door frame, and the metal smells faintly of wax.' },
      { skill: 'Arcana', text: 'There is no magic in the door at all. It is a mechanism, and the only thing connected to it is the brazier.' }],
    decoys: ['A rusted iron ring on the door that pulls a short way, then sticks', 'A keyhole in the door with no key in the room'],
    bypass: 'Heat the pipe directly (a fire spell, a hot coal held to it) and the plug melts the same way.',
    alt: 'Any strong heat on the copper pipe works, so a fire spell, a burning oil flask or a torch held to it for a minute also opens the door.'
  },
  {
    id: 'channel', name: 'The Dry Channel',
    room: 'A stone basin stands against one wall, dry and dusty. A carved channel runs from it, sloping downhill, to a small wooden waterwheel set beside {barrier}. A chain runs from the wheel up into the wall.',
    if: 'the party pours water (or any liquid) into the basin',
    then: 'it runs down the channel and turns the wheel. The chain winds up and {barrier} lifts open.',
    fact: 'Water runs downhill, and running water turns a wheel.',
    clues: {
      image: ['A carving shows the basin overflowing and the little wheel spinning, with the door raised.',
        'A mural shows servants with buckets lined up at the basin while visitors walk through the open door.'],
      writing: ["{writer}'s {journal}: \"Hauled water again today. Two buckets in the basin and the wheel does the rest.\"",
        'A work roster on a nearby wall lists "basin water, dawn and dusk" as a daily duty.'],
      witness: ['{witness} says the servants used to carry water through here all day, "for the wheel."',
        '{witness} laughs that the door "drinks", and grumbles that nobody waters it anymore.'],
      trace: ['A crust of dried mineral lines the inside of the channel, like the ring in an old kettle.',
        'A cracked wooden bucket lies near the basin, and there is a dry well or cistern in the next room.']
    },
    hints: [{ skill: 'Investigation', text: 'The channel slopes from the basin to the wheel, and the wheel is linked by its chain to the door.' },
      { skill: 'Nature', text: 'The crust in the channel was left by water that ran through it many times.' }],
    decoys: ['A lever by the door that moves freely and does nothing', 'The wheel itself, which can be turned by hand but slips back as soon as it is let go'],
    bypass: 'Turn the wheel by hand and wedge it, a DC {hard} Strength (Athletics) check: the door rises only halfway, so the party crawls under.',
    alt: 'The wheel just needs to turn: Create or Destroy Water, a waterskin poured down the channel, or someone holding the wheel turned all work.'
  },
  {
    id: 'hand', name: 'The Empty Hand',
    room: 'A statue of {figure} stands beside {barrier}, one hand held out palm up and empty. A stone sphere the size of a fist lies among rubble in the corner of the room.',
    if: 'the party sets the stone sphere in the empty hand',
    then: "its weight presses the hand down like a lever, and {barrier} unlocks with a click.",
    fact: 'Weight pushes a lever down. The sphere fits the hand exactly.',
    clues: {
      image: ['A mural shows {figure} holding a stone sphere in an open hand.',
        'A small carving on the plinth shows the hand lowered, holding a sphere, and the door open.'],
      writing: ["{writer}'s {journal}: \"The ground shook last night. The stone fell from the hand and the door locked itself.\"",
        'A mason\'s note: "Hand must carry the sphere, or the bolt stays shut."'],
      witness: ['{witness} remembers the statue "always held its stone" until the place was abandoned.',
        '{witness} says the door locked the day the quake knocked things over.'],
      trace: ['A clean circle on the dusty palm shows where something round sat for years.',
        'Scrape marks on the shoulder show the arm can swing down a few inches.']
    },
    hints: [{ skill: 'History', text: 'Statues like this held offerings, and the sphere is carved from the same stone as the statue.' },
      { skill: 'Investigation', text: 'The arm is jointed at the shoulder, and there is a gap behind it that runs into the door frame.' }],
    decoys: ['A stone bowl at the statue\'s feet that takes offerings but is fixed in place', 'Pushing the empty hand down by force, which only springs it back up'],
    bypass: 'Someone pushes the hand down and holds it: {barrier} opens, but only while they hold on, so they come through last, and alone.',
    alt: 'Anything as heavy as the sphere set in the hand works: a filled waterskin, a helmet of stones, a rock from the rubble.'
  },
  {
    id: 'scales', name: 'The Unbalanced Scales',
    room: 'A huge set of brass scales stands before {barrier}. One pan holds an iron weight cast into it, as big as a person in armor. The other pan hangs high and empty.',
    if: 'the party makes the scales balance by putting about one armored person\'s weight on the empty pan',
    then: 'the beam levels out and {barrier} grinds open.',
    fact: 'Equal weights balance. The iron weight is the size of a person in armor and is cast into its pan, so it cannot be removed.',
    clues: {
      image: ['A carving shows a knight in armor standing in one pan, the beam level, and the door open.',
        'A painting shows {figure} weighing visitors, with the door open behind a level scale.'],
      writing: ["{writer}'s {journal}: \"Had to stand in the pan with my pack on before it let me through.\"",
        'A plaque on the beam: "Weigh yourself against the guard, and pass."'],
      witness: ['{witness} says visitors had to "weigh in" before they were let through.',
        '{witness} says the door was the guard\'s, and you had to be as heavy as a guard to pass.'],
      trace: ['The empty pan is worn smooth in the shape of two boot prints.',
        'The iron weight is cast in the shape of an armored guard, and a groove in the frame marks where the beam sits level.']
    },
    hints: [{ skill: 'Investigation', text: 'The door is linked to the beam, and the level mark is cut halfway between the pans.' },
      { skill: 'History', text: 'Old gatehouses weighed visitors and their gear this way, against a guard of iron.' }],
    decoys: ['A brass handle on the beam that pulls, but the beam springs back when let go', 'The iron weight, which can be struck or pried at but does not move'],
    bypass: 'Hold the empty pan down with ropes and pitons, a DC {hard} Strength (Athletics) check: if it slips, the beam swings and counts as a wrong try.',
    alt: 'Any load of about that weight works: two lighter party members together, an armored person, or a pile of stones.'
  },
  {
    id: 'mirror', name: 'The Turned Mirror',
    room: 'A beam of light shines down from a shaft in the ceiling and makes a bright spot on the floor. A bronze mirror on a swivel stand faces the wrong way. A crystal is set high in {barrier}.',
    if: 'the party turns the mirror so the light shines on the crystal',
    then: 'the crystal blazes, warms, and {barrier} slides open while the light stays on it.',
    fact: 'A mirror throws light where it faces. Only the crystal reacts to light.',
    clues: {
      image: ['A carving shows a beam of light bouncing off a mirror and striking the door.',
        'A mural shows {figure} holding up a mirror, with a line of light running from it to a door.'],
      writing: ["{writer}'s {journal}: \"Someone knocked the mirror again. Turned it back to the stone and the door opened.\"",
        'A note: "Keep the light on the crystal or the door closes."'],
      witness: ['{witness} remembers the door "glowing" when it opened, and that cleaners kept bumping the mirror.',
        '{witness} says the door only opens "when the light looks at it."'],
      trace: ['The floor under the mirror stand has worn grooves that show where its feet used to rest, facing the door.',
        'A faded, bleached streak runs across the wall to the crystal: light fell along that line for years.']
    },
    hints: [{ skill: 'Arcana', text: 'The crystal is the only magic in the room, and it is the kind that stores light.' },
      { skill: 'Investigation', text: 'The grooves under the stand line the mirror up with the crystal.' }],
    decoys: ['A second, smaller mirror fixed to the wall that cannot be turned', 'Touching the crystal, which is cold and gives a small shock'],
    bypass: 'A bright light spell (Light, Daylight, a sunrod) held right to the crystal opens it, but only while it is held, so someone stays behind.',
    alt: 'Any bright light on the crystal works: a Light cantrip cast on a stone pressed to it, or a lantern held up on a pole.'
  },
  {
    id: 'stars', name: 'The Hidden Stars',
    room: 'A domed room with a plain, painted ceiling. Shutters hang open over light shafts, and a row of lamp snuffers hangs by the entrance. {barrier} is shut, and there is no handle.',
    if: 'the party puts out every light in the room',
    then: 'glowing paint on the ceiling shows stars, and one bright star points to a loose stone. Pressing it opens {barrier}.',
    fact: 'Glowing paint can only be seen in the dark.',
    clues: {
      image: ['A carving by the door shows figures holding snuffed candles under a sky full of stars.',
        'A mural of this very room shows it dark, with stars painted on the ceiling that are not there now.'],
      writing: ["{writer}'s {journal}: \"The painters worked in the dark. Said the stars only show for those who blow out the lamps.\"",
        'A note: "Close the shutters. Snuff the lamps. Follow the brightest star."'],
      witness: ['{witness} says this was the "night room", kept dark for ceremonies.',
        '{witness} says the ceiling is "only plain in the daytime."'],
      trace: ['When a torch flickers, a faint glow shows on the ceiling for a moment.',
        'The shutters have soot-free handles from being closed often, and the snuffers are worn.']
    },
    hints: [{ skill: 'Arcana', text: 'The ceiling paint holds a faint glow, like the moss that lights caves.' },
      { skill: 'History', text: 'Some old builders hid star maps in paint that shows only in the dark.' }],
    decoys: ['A gilded sun boss in the middle of the ceiling that can be pressed but does nothing', 'The light shafts, which can be climbed but lead nowhere'],
    bypass: 'Search every stone for the loose one: an hour and a DC {hard} Intelligence (Investigation) check finds it, with a wandering encounter check.',
    alt: 'The loose stone is a real catch: an hour of tapping every stone finds it, or Darkness cast in the room shows the stars at once.'
  },
  {
    id: 'jar', name: 'The Floating Key',
    room: 'A tall, narrow stone jar stands by {barrier}. Far down at its bottom, out of reach, a key is tied to a block of cork. A barrel of water sits against the wall.',
    if: 'the party fills the jar with water',
    then: 'the cork floats up to the top with the key, which opens {barrier}.',
    fact: 'Cork floats. The jar is too narrow for a hand or a tool to grip the key.',
    clues: {
      image: ['A carving on the jar shows a bird dropping pebbles into a jar until the water rises to its beak.',
        'A painting shows {figure} pouring water into a tall jar, and a key bobbing at the top.'],
      writing: ["{writer}'s {journal}: \"Dropped the key down the jar again. Filled it up and fished it off the top.\"",
        'A sign: "Key in the well. Fill to use. Empty after."'],
      witness: ['{witness} says the key "lives in the jar" and that you have to "float it up."',
        '{witness} jokes that the keepers drank more from the barrel than they poured into the jar.'],
      trace: ['A tide line of dried water stains the inside of the jar near the top.',
        'The barrel of water has a dipper hung on it, and the floor by the jar is stained from spills.']
    },
    hints: [{ skill: 'Nature', text: 'The block tied to the key is cork, which floats.' },
      { skill: 'Investigation', text: 'The jar is watertight, and the stains inside show it has been full before.' }],
    decoys: ['Fishing for the key with a pole, which knocks it loose from the cork so it sinks', 'Tipping the jar, which is fixed to the floor'],
    bypass: 'Break the jar, a DC {hard} Strength check: the key is freed, but the noise draws a wandering encounter.',
    alt: 'Anything that raises the water works: pebbles, Create or Destroy Water, or Mage Hand reaching down the jar.'
  },
  {
    id: 'hearth', name: 'The Burning Hearth',
    room: 'A great hearth burns beside {barrier}, its fire fed by an oil pipe and never going out. Behind the flames, set into the back wall, is an iron handle. Buckets of sand stand beside the hearth.',
    if: 'the party puts out the fire (with sand, water or by smothering it)',
    then: 'they can reach in safely and pull the handle, which opens {barrier}.',
    fact: 'Fire burns. A smothered fire goes out, and the handle cools.',
    clues: {
      image: ['A carving shows a servant pouring sand on the hearth while another reaches in.',
        'A mural shows {figure} with one foot on a sand bucket and the hearth dark.'],
      writing: ["{writer}'s {journal}: \"Burned my hand again. Should have used the sand first like they said.\"",
        'A painted sign over the hearth: "Smother before you reach."'],
      witness: ['{witness} says the hearth-keepers "put it to bed" every time the door was used.',
        '{witness} shows a scar on their hand from the handle.'],
      trace: ['Sand is spilled and burned into glassy lumps at the front of the hearth.',
        'The buckets are worn and have been refilled many times; the oil pipe has a shut-off valve, rusted stiff.']
    },
    hints: [{ skill: 'Investigation', text: 'The handle is on a rod that runs into the door frame. The sand is the only thing in the room near the fire.' },
      { skill: 'Arcana', text: 'The fire is not magic: it is oil, fed through a pipe, so it can be put out like any fire.' }],
    decoys: ['Reaching through the fire for the handle', 'Turning the rusted valve on the oil pipe, which snaps and sprays burning oil'],
    bypass: 'Grab the handle through the fire anyway: it works, and the one who does it takes the wrong-try damage as fire damage, no save.',
    alt: 'Any way to put out or reach past the fire works: Shape Water, a cold spell, a hooked pole, or Mage Hand.'
  },
  {
    id: 'statue', name: 'The Turned Statue',
    room: 'A statue of {figure} stands on a round base, facing the wall. Curved scrape marks run across the floor around the base. {barrier} is opposite.',
    if: 'the party turns the statue to face {barrier}',
    then: 'its base clicks into a notch and {barrier} unlocks.',
    fact: 'The scrape marks end at one point, and the statue only clicks in there.',
    clues: {
      image: ['A mural shows {figure} looking straight at the door, with the door open.',
        'A carving on the door shows a face carved in the same style as the statue, staring back out of the door.'],
      writing: ["{writer}'s {journal}: \"Some fool turned the statue to the wall and now the door won't budge.\"",
        'A dedication: "{figure} watches over the door, forever."'],
      witness: ['{witness} says the statue was "always watching the door" in the old days.',
        '{witness} says the bandits who came through turned the statue around as a joke.'],
      trace: ['The curved scrape marks end in a worn notch that lines up with the door.',
        'Dust lies thick on the statue\'s back, but its face is clean: it has been turned recently.']
    },
    hints: [{ skill: 'Religion', text: 'Guardian statues like this always face what they guard.' },
      { skill: 'Investigation', text: 'The base turns, and the notch in the floor lines the statue up with the door.' }],
    decoys: ['A switch on the plinth that clicks but does nothing', 'Turning the statue further, past the notch, where it jams'],
    bypass: 'Pry the base round with crowbars, a DC {hard} Strength (Athletics) check: it works, but it chips the statue loudly.',
    alt: 'Anything that turns the base works: rope and muscle, a crowbar, or the force of a Shove from several characters at once.'
  },
  {
    id: 'hourglass', name: 'The Great Hourglass',
    room: 'A huge hourglass hangs on an iron pivot beside {barrier}. All of its sand sits in the bottom bulb. A chain runs from the pivot into the wall.',
    if: 'the party flips the hourglass over',
    then: 'the sand runs down into the other bulb. As its weight shifts, the chain draws and {barrier} opens, staying open while the sand runs.',
    fact: 'Sand falls downward. When the top is heavy, the pivot turns.',
    clues: {
      image: ['A carving shows a figure turning the hourglass, with the door opening behind them.',
        'A mural shows {figure} with an hourglass in one hand and a key in the other.'],
      writing: ["{writer}'s {journal}: \"Turned the glass and ran. Door was shutting before I got my pack through.\"",
        'A sign: "Turn the glass. Pass while the sand falls."'],
      witness: ['{witness} warns that the door "gives you as long as the sand does."',
        '{witness} says the keepers used to turn the glass for visitors.'],
      trace: ['The pivot is worn bright and smooth from being turned.',
        'Scratches on the floor show where people stood to grab the frame and swing it.']
    },
    hints: [{ skill: 'Investigation', text: 'The chain runs from the pivot to the door, and the pivot turns.' },
      { skill: 'History', text: 'Some old gates stayed open only as long as an hourglass ran, to keep a crowd from lingering.' }],
    decoys: ['A lever under the hourglass that tips it only halfway, then locks', 'Smashing the glass to empty it, which counts as a wrong try and spills the sand'],
    bypass: 'Wedge the door before the sand runs out (a DC {dc} Dexterity check): it stays open for good.',
    alt: 'Turning the glass at all opens the door for 1 minute: anyone strong enough to swing it, or several people pulling on a rope, can do it.'
  },
  {
    id: 'seed', name: 'The Barren Planter',
    room: 'A stone planter full of dry soil sits before {barrier}, which is carved with twisting vines. Withered stems poke out of the soil. A dry fountain stands nearby.',
    if: 'the party plants something living in the planter and waters it',
    then: 'the carved vines on {barrier} shiver, grow, and pull the doors open.',
    fact: 'Living plants grow when watered. Dead stems and stones do not.',
    clues: {
      image: ['A carving shows a visitor pressing a seed into the soil while vines spread across the door.',
        'A mural shows {figure} watering a sprout, with the door covered in leaves and open.'],
      writing: ["{writer}'s {journal}: \"Brought a seed, as you must. Planted it, watered it, and the vines let me in.\"",
        'A sign: "Every guest brings life."'],
      witness: ['{witness} says that guests always brought seeds here, "as a gift for the door."',
        '{witness} says the planter "eats seeds" and asks if anyone has an acorn.'],
      trace: ['A pouch of seeds lies on a skeleton slumped beside the planter.',
        'The withered stems are many different plants, one for each guest who came before.']
    },
    hints: [{ skill: 'Nature', text: 'The stems are many different plants, and the carved vines are alive, only dormant.' },
      { skill: 'Religion', text: 'Shrines like this asked visitors to give life, not gold.' }],
    decoys: ['Coins or gems set in the soil, which the planter spits back out', 'Pulling at the carved vines, which tighten'],
    bypass: 'Cut through the vines, a DC {hard} Strength (Athletics) check or 10 minutes of hacking: it works, and the vines lash back.',
    alt: 'Any living plant works: a seed from a ration, a sprig of mistletoe, a druid\'s Druidcraft, or a handful of moss from outside.'
  }
];

// ---------- what the puzzle guards (never a hard dead end) ----------
const REWARDS = {
  loot: {
    label: 'Bonus loot',
    options: ['A hidden cache: an iron-bound chest in a niche behind {barrier}.', 'A reliquary of {figure}, with offerings still inside.',
      "{builder}'s own strongbox, forgotten when they left."],
    note: 'Roll a hoard for it on the Loot Generator.'
  },
  shortcut: {
    label: 'Shortcut',
    options: ['A narrow passage that comes out near the end of the dungeon, skipping several rooms.',
      'A hidden stair down to a deeper level, avoiding the long way round.',
      "A service passage {builder} used, which comes out right behind the place's master."]
  },
  lore: {
    label: 'Lore',
    options: ["{builder}'s records: a map of the rest of this place, with one trap marked.",
      'A vision of {figure} that reveals a weakness of the master of this place (advantage on one roll against them, once).',
      'A sealed letter that names who really built this place, and why.']
  },
  route: {
    label: 'Another route',
    options: ['A passage around the guarded hall ahead: the party can avoid one fight.',
      'A hidden balcony over the next room: the party can watch it, and attack with surprise if they choose.',
      'A way out to the surface, for a quick escape later.']
  },
  boon: {
    label: 'A boon',
    options: ['A shrine of {figure}: everyone who touches it gains Heroic Inspiration.',
      'A clear spring: a drink gives the benefits of a Short Rest in only 1 minute, once per person.',
      'A blessing: for the next hour, each creature adds 1d4 to its saving throws.']
  }
};
const REWARD_KEYS = Object.keys(REWARDS);

// ---------- when the chances run out ----------
// Bonus puzzles may lose their reward or lock for a while. A chokepoint's failure never blocks the way on.
const FAILURES = {
  bonus: [
    'The mechanism locks for a day. The lights come back at the next dawn, with all the chances.',
    '{guardian}. Roll the fight on the Encounter Roller. Once it is beaten, the mechanism resets with one chance.',
    'Whatever lies behind it is spoiled: the cache sinks down a shaft, the papers burn, or the spring runs dry. A DC {hard} check (the right one for the job) saves half of it.'
  ],
  chokepoint: [
    '{guardian}, and {barrier} opens behind it. Roll the fight on the Encounter Roller.',
    '{barrier} opens anyway, but loudly: everything in the dungeon knows the party is coming, and the next fight is ready for them.',
    '{barrier} opens after 1 hour. Roll a wandering encounter check every 10 minutes while the party waits.'
  ]
};

// ---------- ways round (they always work, at a cost) ----------
const BYPASSES = [
  'Break it: a DC {hard} Strength (Athletics) check, or 10 minutes with tools. The noise draws a wandering encounter.',
  'Pick the works with thieves\' tools, a DC {hard} Dexterity check. Failing by 5 or more counts as a wrong try.',
  'Knock, Dispel Magic or a similar spell opens it, but the jolt hits the caster with the wrong-try damage, no save.'
];
const SECOND_WAYS = [
  '{builder} left a back way: a second hidden door into the same place elsewhere in the dungeon (DC {dc} Wisdom (Perception) to find, and the writing clue mentions it).',
  'A creature that lives here goes through every day: follow it, or catch it and make it talk.',
  'The wall beside it is weak: an hour of digging breaks through, with a wandering encounter check.'
];

// ---------- numbers by party level ----------
// Hint DCs and the wrong-try hit follow the level of the party: tier 1 (levels 1 to 4) up to tier 4 (17 to 20).
const TIERS = [
  { levels: [1, 4], dc: 12, hard: 15, damage: '5 (1d10)' },
  { levels: [5, 10], dc: 14, hard: 18, damage: '11 (2d10)' },
  { levels: [11, 16], dc: 16, hard: 21, damage: '22 (4d10)' },
  { levels: [17, 20], dc: 18, hard: 24, damage: '55 (10d10)' }
];
const tierFor = level => TIERS.find(t => level >= t.levels[0] && level <= t.levels[1]) || TIERS[0];

// ---------- filling in the text ----------
const cap = s => s.charAt(0).toUpperCase() + s.slice(1);
const low = s => s.charAt(0).toLowerCase() + s.slice(1); // the if and then read on from "If" and "Then"
function fill(text, ctx) {
  // {slot} fills in; a slot that starts a sentence gets a capital letter
  const out = text.replace(/\{(\w+)\}/g, (all, key) => (ctx[key] == null ? all : String(ctx[key])));
  return out.replace(/(^|[.!?]\s+)([a-z])/g, (all, before, ch) => before + ch.toUpperCase());
}

// ---------- the roll ----------
const DEFAULTS = { level: 3, setting: 'any', reward: 'any', mechanism: 'any', chances: 3, chokepoint: false };
const PARTS = ['clues', 'reward', 'failure', 'bypass']; // the parts that can be rerolled on their own

function toParams(opts = {}) {
  const p = Object.assign({}, DEFAULTS, opts);
  p.level = Math.min(20, Math.max(1, parseInt(p.level, 10) || DEFAULTS.level));
  p.chances = Math.min(5, Math.max(2, parseInt(p.chances, 10) || DEFAULTS.chances));
  if (p.setting !== 'any' && !SETTINGS[p.setting]) p.setting = 'any';
  if (p.reward !== 'any' && !REWARDS[p.reward]) p.reward = 'any';
  if (p.mechanism !== 'any' && !MECHANISMS.some(m => m.id === p.mechanism)) p.mechanism = 'any';
  p.chokepoint = !!p.chokepoint && p.chokepoint !== '0';
  return { level: p.level, setting: p.setting, reward: p.reward, mechanism: p.mechanism, chances: p.chances, chokepoint: p.chokepoint };
}

/** Roll a puzzle. opts: level, setting, reward, mechanism, chances, chokepoint, seed, rerolls ({ clues: 1, ... }). */
function roll(opts = {}) {
  const p = toParams(opts);
  const seed = opts.seed != null ? String(opts.seed) : newSeed();
  const rerolls = {};
  for (const k of PARTS) rerolls[k] = Math.max(0, parseInt((opts.rerolls || {})[k], 10) || 0);
  const base = stream(seed, 'base');
  const settingKey = p.setting === 'any' ? pick(base, Object.keys(SETTINGS)) : p.setting;
  const mech = p.mechanism === 'any' ? pick(base, MECHANISMS) : MECHANISMS.find(m => m.id === p.mechanism);
  const tier = tierFor(p.level);
  const setting = SETTINGS[settingKey];
  const ctx = Object.assign({}, setting, { dc: tier.dc, hard: tier.hard, harm: setting.harm });
  const partRnd = k => stream(seed, k + (rerolls[k] ? ':' + rerolls[k] : ''));

  // three clues, each from a different kind of source
  const cr = partRnd('clues');
  const channels = shuffle(cr, Object.keys(CHANNELS)).slice(0, 3);
  const clues = channels.map(ch => ({ channel: ch, label: CHANNELS[ch].label, where: CHANNELS[ch].where, text: fill(pick(cr, mech.clues[ch]), ctx) }));

  // what lies behind it
  const rr = partRnd('reward');
  let reward;
  if (p.chokepoint) reward = { key: 'way', label: 'The way on', text: 'The adventure continues through here, so this is a chokepoint: there are three ways through, and failing never blocks the way.' };
  else {
    const key = p.reward === 'any' ? pick(rr, REWARD_KEYS) : p.reward;
    reward = { key, label: REWARDS[key].label, text: fill(pick(rr, REWARDS[key].options), ctx), note: REWARDS[key].note || null };
  }

  const fr = partRnd('failure');
  const failure = fill(pick(fr, FAILURES[p.chokepoint ? 'chokepoint' : 'bonus']), ctx);

  const br = partRnd('bypass');
  const bypasses = [fill(mech.bypass, ctx), fill(pick(br, BYPASSES), ctx)];
  const ways = p.chokepoint ? [
    'Solve the puzzle.',
    fill(mech.alt, ctx),
    fill(pick(br, SECOND_WAYS), ctx)
  ] : null;

  const step = {
    mechanism: mech.id, name: mech.name,
    room: fill(mech.room, ctx),
    if: low(fill(mech.if, ctx)),
    then: low(fill(mech.then, ctx)),
    fact: mech.fact,
    clues,
    hints: mech.hints.map(h => ({ skill: h.skill, dc: tier.dc, text: fill(h.text, ctx) })),
    decoys: mech.decoys.map(d => fill(d, ctx))
  };
  const o = {
    version: LINK_VERSION, seed, p, rerolls, setting: settingKey, settingLabel: setting.label, tier,
    title: mech.name, steps: [step], reward, failure, bypasses, ways,
    chances: {
      count: p.chances,
      shown: fill(setting.counter, ctx).replace(/^Three/, cap(numberWord(p.chances))),
      wrong: `Each wrong try, ${setting.counterOne} and ${setting.harmFrom} hits whoever tried: DC ${tier.dc} Dexterity saving throw, ${tier.damage} ${setting.harm} damage on a failure, half on a success.`
    }
  };
  o.link = linkHash(o);
  return o;
}
function numberWord(n) { return ['zero', 'one', 'two', 'three', 'four', 'five'][n] || String(n); }

/** Reroll one part (clues, reward, failure, bypass) in place; the rest stays the same. */
function reroll(o, part) {
  if (!PARTS.includes(part)) return o;
  const r = Object.assign({}, o.rerolls, { [part]: (o.rerolls[part] || 0) + 1 });
  return roll(Object.assign({}, o.p, { seed: o.seed, rerolls: r }));
}

// ---------- links ----------
const LINK_KEYS = { level: 'lv', setting: 'st', reward: 'rw', mechanism: 'mc', chances: 'ch', chokepoint: 'cp' };
function linkHash(o) { // the page's #... part, which replays this puzzle on the Puzzle Generator page
  const q = new URLSearchParams({ v: LINK_VERSION, s: o.seed });
  for (const [k, short] of Object.entries(LINK_KEYS)) q.set(short, k === 'chokepoint' ? (o.p[k] ? '1' : '0') : String(o.p[k]));
  const r = PARTS.map(k => o.rerolls[k] || 0);
  if (r.some(Boolean)) q.set('r', r.join('.'));
  return '#' + q.toString();
}
/** Read a #... link back into roll options, or null if it is not a puzzle link. */
function parseLink(hash) {
  const q = new URLSearchParams(String(hash || '').replace(/^#/, ''));
  if (!q.get('s')) return null;
  const opts = { seed: q.get('s'), rerolls: {} };
  for (const [k, short] of Object.entries(LINK_KEYS)) if (q.has(short)) opts[k] = q.get(short);
  opts.chokepoint = q.get('cp') === '1';
  const r = (q.get('r') || '').split('.');
  PARTS.forEach((k, i) => { opts.rerolls[k] = +r[i] || 0; });
  opts.oldLink = q.get('v') !== LINK_VERSION;
  return opts;
}

// ---------- plain text, for notes ----------
function markdown(o, url) {
  const s = o.steps[0];
  const lines = [`**${o.title}** (${o.settingLabel}${o.p.chokepoint ? ', chokepoint' : ''})${url ? ` [puzzle ${o.seed}](${url})` : ''}`, '',
    s.room, '', `**If** ${s.if}, **then** ${s.then}`, `*Why it is fair:* ${s.fact}`, '', '**Clues** (give all three)'];
  for (const c of s.clues) lines.push(`- ${c.label} (${c.where.toLowerCase()}): ${c.text}`);
  lines.push('', '**Hints**');
  for (const h of s.hints) lines.push(`- DC ${h.dc} ${h.skill}: ${h.text}`);
  lines.push('', `**Chances: ${o.chances.count}.** ${o.chances.shown} ${o.chances.wrong}`);
  lines.push(`Wrong tries: ${s.decoys.join('; ')}.`);
  lines.push(`**When the chances run out:** ${o.failure}`, '');
  if (o.ways) { lines.push('**Three ways through**'); o.ways.forEach((w, i) => lines.push(`${i + 1}. ${w}`)); lines.push(''); }
  lines.push('**Ways round** (they work, at a cost)');
  for (const b of o.bypasses) lines.push(`- ${b}`);
  if (!o.ways) lines.push('', `**Behind it (${o.reward.label}):** ${o.reward.text}${o.reward.note ? ' ' + o.reward.note : ''}`);
  return lines.join('\n') + '\n';
}

const api = {
  version: LINK_VERSION, SETTINGS, CHANNELS, MECHANISMS, REWARDS, FAILURES, BYPASSES, SECOND_WAYS, TIERS, PARTS,
  roll, reroll, toParams, tierFor, linkHash, parseLink, markdown, newSeed, fill
};
if (typeof module !== 'undefined' && module.exports) module.exports = api;
else root.Puzzle = api;
})(typeof globalThis !== 'undefined' ? globalThis : this);
