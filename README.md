# Puzzle Generator

A one-page random puzzle generator for D&D 5.5e. Open `index.html` in a browser. The tables and roll rules are in `puzzle.js`, which the page loads; keep the two files side by side.

Live at https://puzzle.duckweed.dev/. The page is in the house style of Duckweed's D&D Tools, shared with [Dungeon Drafter](https://github.com/bmg50barrett/Dungeon-Maker), the [Encounter Roller](https://github.com/bmg50barrett/duckweeds-encounter-roller) and the [Loot Generator](https://github.com/bmg50barrett/Loot-Generator). `aeldara.css`, `aeldara.js` and `fonts/` are copies of Dungeon-Maker's originals; change them there and copy them here.

## What it makes

For now, simple if/then puzzles: if the party does this, then that happens. Each puzzle has:

- **The room:** what the party sees, with the mechanism in plain view.
- **If / Then:** the one action that works, and what it does.
- **Why it is fair:** the plain fact the puzzle runs on (fire is hot, water runs downhill, cork floats). No puzzle depends on taste or opinion.
- **Three clues,** each from a different kind of source (a picture, writing, someone who knows, a physical trace). They are meant to be handed out, not hidden.
- **Hints:** two checks (History, Arcana, Investigation, Nature or Religion) for a party that is stuck. DCs follow the party level.
- **Chances:** a limited number of wrong tries (2 to 5), shown in the room (candles, lamps, runes), each with a small hit. The room also has two tempting wrong tries.
- **When the chances run out:** a setback, never a dead end.
- **Ways round:** creative bypasses that work, at a cost.
- **Behind it:** what the puzzle guards: bonus loot, a shortcut, lore, another route or a boon.

Turn on **Chokepoint** when the party must get through for the adventure to go on. The puzzle then gets three ways through, and running out of chances still lets the party on, at a cost.

## Design rules

These come from the brief the tool was built to, and the tests check them:

1. No hard dead ends. Puzzles guard bonuses; a chokepoint always has three ways through.
2. Fair, objective logic. Every mechanism works by a physical fact.
3. Diegetic clues, at least three for every conclusion ([the Three Clue Rule](https://thealexandrian.net/wordpress/1118/roleplaying-games/three-clue-rule)).
4. Limited, visible chances, so the players think instead of trying everything.
5. Hints from checks.

Multi-step puzzles, where each step's answer feeds the next, are planned. The engine already returns a puzzle as a list of `steps`.

## Puzzle links

Every puzzle gets a short ID, and the page address holds it plus your settings, so "Copy puzzle link" replays the same puzzle, including parts you rerolled. Links include a version number; if the tables change, an old link warns that it may not match.

## Headless use

```js
const Puzzle = require('./puzzle.js');      // or <script src="puzzle.js"></script> for window.Puzzle
const o = Puzzle.roll({ level: 5, setting: 'crypt', reward: 'loot', chances: 3, chokepoint: false, seed: 'abc123' });
o.steps[0].if; o.steps[0].clues; o.failure; o.link;
Puzzle.reroll(o, 'clues');                   // clues, reward, failure or bypass; the rest stays the same
Puzzle.markdown(o);                          // the puzzle as notes
```

## Tests

```
node tests/puzzle.test.js     # the design rules over every mechanism and setting, links, pinned puzzles
node tests/style.test.js      # the house style copies have not drifted (with a Dungeon-Maker folder beside this one)
```
If you change the tables, bump `LINK_VERSION` in `puzzle.js` and re-pin with `node tests/puzzle.test.js --pin`.

## Adding a mechanism

Add an entry to `MECHANISMS` in `puzzle.js`: the room, the if and then, the fact it runs on, at least one clue of each kind (image, writing, witness, trace), two hints, two wrong tries, a bypass, and a second solution for chokepoints. Text can use the setting slots `{figure}`, `{builder}`, `{writer}`, `{journal}`, `{witness}`, `{barrier}`, `{dc}` and `{hard}`.
