// The puzzle rules, checked over many rolls of every mechanism in every setting.
//   node tests/puzzle.test.js
const Puzzle = require('../puzzle.js');
let failures = 0;
const fail = (msg) => { failures++; if (failures < 30) console.log('  FAIL ' + msg); };
const channels = Object.keys(Puzzle.CHANNELS);

// the tables
for (const m of Puzzle.MECHANISMS) {
  for (const ch of channels) if (!(m.clues[ch] || []).length) fail(`${m.id} has no ${ch} clue`);
  if (m.hints.length < 2) fail(`${m.id} needs two hint checks`);
  if (m.decoys.length < 2) fail(`${m.id} needs two wrong tries in the room`);
  for (const k of ['room', 'if', 'then', 'fact', 'bypass', 'alt']) if (!m[k]) fail(`${m.id} has no ${k}`);
}
if (new Set(Puzzle.MECHANISMS.map(m => m.id)).size !== Puzzle.MECHANISMS.length) fail('mechanism ids repeat');

// the rolls
let n = 0;
for (const m of Puzzle.MECHANISMS) for (const setting of Object.keys(Puzzle.SETTINGS)) for (let i = 0; i < 12; i++) {
  const chokepoint = i % 2 === 1;
  const o = Puzzle.roll({ seed: `t${i}`, mechanism: m.id, setting, chokepoint, level: 1 + i, chances: 2 + (i % 4) });
  const s = o.steps[0]; n++;
  const text = Puzzle.markdown(o, 'https://x/');
  if (/[{}]/.test(text)) fail(`${o.link}: a slot was left unfilled`);
  if (/\u2014|\u2013/.test(text)) fail(`${o.link}: em or en dash (house rule)`);
  if (/(^|[.!?]\s+)[a-z]/m.test(s.clues.map(c => c.text).join(' '))) fail(`${o.link}: a clue starts without a capital`);
  if (s.clues.length < 3) fail(`${o.link}: fewer than three clues`);
  if (new Set(s.clues.map(c => c.channel)).size !== s.clues.length) fail(`${o.link}: two clues from the same kind of source`);
  if (s.hints.some(h => h.dc !== o.tier.dc)) fail(`${o.link}: hint DC does not follow the party level`);
  if (o.chances.count !== 2 + (i % 4)) fail(`${o.link}: chances`);
  if (chokepoint) {
    if (!o.ways || o.ways.length < 3) fail(`${o.link}: a chokepoint needs three ways through`);
    if (!/opens/.test(o.failure)) fail(`${o.link}: a chokepoint's failure must still let the party on`);
  } else if (o.ways) fail(`${o.link}: three ways through is for chokepoints`);
  if (o.bypasses.length < 2) fail(`${o.link}: needs ways round`);

  // a link replays the same puzzle
  const again = Puzzle.roll(Puzzle.parseLink(o.link));
  if (Puzzle.markdown(again) !== Puzzle.markdown(o)) fail(`${o.link}: the link does not replay the puzzle`);
  // rerolling one part leaves the rest alone, and its link replays too
  const r = Puzzle.reroll(o, 'clues');
  if (r.title !== o.title || r.failure !== o.failure || r.reward.text !== o.reward.text) fail(`${o.link}: rerolling clues changed another part`);
  if (Puzzle.markdown(Puzzle.roll(Puzzle.parseLink(r.link))) !== Puzzle.markdown(r)) fail(`${r.link}: a reroll link does not replay`);
}
// settings left at Any still pick from the tables
for (let i = 0; i < 200; i++) { const o = Puzzle.roll({ seed: 'any' + i }); if (!o.title || !o.reward.text) fail('an Any roll came out empty'); }
// a picked reward is used
for (const k of Object.keys(Puzzle.REWARDS)) if (Puzzle.roll({ seed: 'r', reward: k }).reward.key !== k) fail(`reward ${k} not used`);

// pinned puzzles: a link made today must build the same puzzle tomorrow (bump LINK_VERSION and re-pin if tables change)
const fs = require('fs');
const path = require('path');
const pinFile = path.join(__dirname, 'pinned-puzzles.json');
const sample = () => Array.from({ length: 40 }, (_, i) => Puzzle.roll({ seed: 'pin' + i, level: 1 + (i % 20), chokepoint: i % 3 === 0 })).map(o => ({ link: o.link, text: Puzzle.markdown(o) }));
if (process.argv.includes('--pin') || !fs.existsSync(pinFile)) {
  fs.writeFileSync(pinFile, JSON.stringify({ version: Puzzle.version, puzzles: sample() }, null, 1) + '\n');
  console.log('  (pinned ' + pinFile + ')');
} else {
  const pinned = JSON.parse(fs.readFileSync(pinFile, 'utf8'));
  if (pinned.version === Puzzle.version) {
    for (const p of pinned.puzzles) if (Puzzle.markdown(Puzzle.roll(Puzzle.parseLink(p.link))) !== p.text) fail(`pinned ${p.link} changed: bump LINK_VERSION`);
  }
}

console.log(failures ? `${failures} FAILURE(S)` : `puzzles: all checks passed (${n} rolls)`);
process.exit(failures ? 1 : 0);
