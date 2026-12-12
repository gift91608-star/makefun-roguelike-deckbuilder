# Tidebinder 🌊🏮

[![make.fun bounty](https://make.fun/badge/best-roguelike-deckbuilder-game-20261212-1600.svg)](https://make.fun/bounty/best-roguelike-deckbuilder-game-20261212-1600)
[![rank](https://make.fun/badge/best-roguelike-deckbuilder-game-20261212-1600/gift91608-star/makefun-roguelike-deckbuilder/rank.svg)](https://make.fun/bounty/best-roguelike-deckbuilder-game-20261212-1600)
[![reward](https://make.fun/badge/best-roguelike-deckbuilder-game-20261212-1600/gift91608-star/makefun-roguelike-deckbuilder/reward.svg)](https://make.fun/bounty/best-roguelike-deckbuilder-game-20261212-1600)

Entered in the [make.fun roguelike deckbuilder bounty](https://make.fun/bounty/best-roguelike-deckbuilder-game-20261212-1600).

A complete, original **roguelike deckbuilder** in three static files.
You are the Tidebinder, a lantern-scribe who binds storm spirits into
cards and climbs the Sunken Meridian across three acts to ring the
drowned bell.

![Map](screenshots/01-map.jpg)
![Battle](screenshots/02-battle.jpg)

## How to play

Open `game/index.html` in any modern desktop browser. No build step,
no server, no network — it works fully offline.

- **Map** — Each act is a branching stair of 7 rows plus a boss.
  Choose your route through battles ⚔️, elites 💀 (they drop relics),
  events ❓, shops 🛒, rest sites 🔥, and treasure 🧰.
- **Battle** — You have 3 Energy per turn. Click a card to play it;
  targeted cards then ask you to click an enemy. Enemy **intents**
  (⚔️ attack, 🛡️ block, 💪 buff, ☠️ debuff…) are telegraphed above
  each foe, so every turn is a small puzzle: block, race, or set up?
- **Deckbuilding** — After each battle, draft 1 of 3 cards (or skip).
  37 distinct cards across common/uncommon/rare and
  attack/skill/power, all upgradeable (upgrades scale every number
  and discount expensive cards). Shops sell cards and relics and
  offer a card-removal service; rest sites heal or forge an upgrade.
- **Statuses** — Poison ☠️ ticks at end of your turn, Weak 🪶 cuts
  attack damage, Vulnerable 🎯 amplifies it, Frail 🫧 weakens Block,
  Strength 💪 adds flat damage. Hover any status chip for details.
- **Relics** — 12 artifacts with real mechanical effects (extra
  energy, thorns, shop discounts, poison amplification…).
- **Bosses** — One per act, each with distinct mechanics: summons,
  self-healing, debuffs, and an enrage at half health.
- **Keyboard** — `1`–`9` select/play a card, `←`/`→` change target,
  `Enter` confirm, `E` end turn, `D` deck viewer, `M` mute, `Esc` close.
- **Seeds & saving** — Enter a seed on the title screen for a
  reproducible run (seed is shown in the HUD). Progress auto-saves
  to `localStorage`; **Continue** resumes exactly where you left off.

## Architecture

| File | Role |
| --- | --- |
| `game/index.html` | Page shell: HUD, stage, hand zone, modal/toast/FX layers, painted SVG backdrop |
| `game/styles.css` | All presentation: deep-sea/brass/parchment theme, cards, map, battle arena, animations |
| `game/data.js` | Pure data: 37 cards (tiny effect DSL), 11 enemies with move patterns, 12 relics, 6 events |
| `game/game.js` | Rules engine + rendering, in commented sections (below) |

`game.js` is organized so a source outline reads top-to-bottom:

1. Utilities, seeded RNG (mulberry32; state lives in the save),
   `localStorage` persistence, WebAudio sound synth (mutable, starts
   only after a user gesture)
2. Procedural art — card icons and 11 enemy portraits as inline SVG,
   no external assets anywhere
3. Run state + branching map generation (orphan-proof edges,
   guaranteed shop/treasure/rest stops)
4. Card text generation from the effect DSL (text can never drift
   from rules), uniform upgrade scaling, card rendering
5. Battle engine — energy, draw/hand/discard/exhaust piles, block,
   intents, statuses, powers, thorns, summons, boss enrage,
   floating combat numbers
6. Screens — title, map, battle, reward, shop, rest, event,
   treasure, victory/defeat with run stats, deck viewer/picker modal
7. Input — one delegated click handler + full keyboard support

The entire run state is plain JSON, which is what makes save/continue
(and seeded reproducibility) trivial and robust.

## Screenshots

`screenshots/` contains real captures of the running game at
1280×720 (JPEG, each well under 256 KiB): the branching map, a
battle with hand and intent visible, the card-reward draft, and the
shop. They were captured from headless Chrome driving the actual UI
(new run with seed `moonlight-7`, entering a battle, auto-playing to
the reward screen, then opening the shop).

## License

MIT — see `LICENSE`.
