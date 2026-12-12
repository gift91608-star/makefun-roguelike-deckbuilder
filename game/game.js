/* ============================================================
   TIDEBINDER — rules engine + rendering
   A complete roguelike deckbuilder in vanilla JS. No build step,
   no network, no assets: art is procedural inline SVG + CSS.

   Layout of this file:
     1. Utilities, seeded RNG, save/load, sound
     2. Procedural art (card icons, enemy portraits)
     3. Run setup + branching map generation
     4. Card text / card rendering (upgrades scale effect numbers)
     5. Battle engine (energy, piles, intents, statuses, powers)
     6. Screens: title, map, reward, shop, rest, event, treasure,
        victory / defeat, deck viewer
     7. Input: mouse + keyboard, boot
   ============================================================ */
'use strict';

/* ---------------- 1. Utilities, RNG, persistence, sound ---------------- */
const $  = sel => document.querySelector(sel);
const $$ = sel => [...document.querySelectorAll(sel)];
const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));
const esc = s => String(s).replace(/[&<>"']/g, c =>
  ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));

/* Seeded RNG (mulberry32). The state lives inside the run object so a
   saved game resumes with the exact same random stream. */
function rand() {
  run.rng = (run.rng + 0x6D2B79F5) >>> 0;
  let t = run.rng;
  t = Math.imul(t ^ (t >>> 15), t | 1);
  t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
}
const ri = (lo, hi) => lo + Math.floor(rand() * (hi - lo + 1));       // inclusive int
const pick = arr => arr[Math.floor(rand() * arr.length)];
function shuffle(arr) {
  for (let i = arr.length - 1; i > 0; i--) {
    const j = Math.floor(rand() * (i + 1));
    [arr[i], arr[j]] = [arr[j], arr[i]];
  }
  return arr;
}
function seedFromString(str) {
  let h = 2166136261;
  for (const ch of String(str)) { h ^= ch.codePointAt(0); h = Math.imul(h, 16777619); }
  return h >>> 0;
}

const SAVE_KEY = 'tidebinder-save-v1';
function save() {
  try { localStorage.setItem(SAVE_KEY, JSON.stringify(run)); } catch (e) { /* private mode */ }
}
function loadSave() {
  try {
    const raw = localStorage.getItem(SAVE_KEY);
    if (!raw) return null;
    const data = JSON.parse(raw);
    return (data && data.version === 1 && !['title','victory','defeat'].includes(data.screen)) ? data : null;
  } catch (e) { return null; }
}
function clearSave() { try { localStorage.removeItem(SAVE_KEY); } catch (e) {} }

/* Tiny WebAudio synth — starts only after a user gesture, mutable with M. */
let audioCtx = null, muted = false;
function beep(freq, dur = 0.12, type = 'sine', gain = 0.05, slide = 0) {
  if (muted) return;
  try {
    audioCtx = audioCtx || new (window.AudioContext || window.webkitAudioContext)();
    if (audioCtx.state === 'suspended') audioCtx.resume();
    const o = audioCtx.createOscillator(), g = audioCtx.createGain();
    o.type = type; o.frequency.value = freq;
    if (slide) o.frequency.exponentialRampToValueAtTime(Math.max(40, freq + slide), audioCtx.currentTime + dur);
    g.gain.setValueAtTime(gain, audioCtx.currentTime);
    g.gain.exponentialRampToValueAtTime(0.0001, audioCtx.currentTime + dur);
    o.connect(g).connect(audioCtx.destination);
    o.start(); o.stop(audioCtx.currentTime + dur);
  } catch (e) { /* audio is decoration, never fatal */ }
}
const sfx = {
  card:  () => beep(520, .09, 'triangle', .04, 220),
  hit:   () => beep(150, .16, 'sawtooth', .05, -80),
  block: () => beep(300, .1, 'square', .03, 60),
  hurt:  () => beep(110, .22, 'sawtooth', .06, -50),
  coin:  () => { beep(880, .08, 'sine', .04); setTimeout(() => beep(1320, .12, 'sine', .04), 70); },
  win:   () => [523, 659, 784, 1047].forEach((f, i) => setTimeout(() => beep(f, .22, 'triangle', .05), i * 120)),
  lose:  () => [392, 330, 262, 196].forEach((f, i) => setTimeout(() => beep(f, .3, 'triangle', .05), i * 170)),
  click: () => beep(700, .05, 'sine', .025),
};

let toastTimer = null;
function toast(msg) {
  const el = $('#toast');
  el.textContent = msg; el.classList.add('show');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => el.classList.remove('show'), 2400);
}
/* Floating combat numbers anchored to a DOM element. */
function floatNum(anchorEl, text, cls = '') {
  if (!anchorEl) return;
  const r = anchorEl.getBoundingClientRect();
  const el = document.createElement('div');
  el.className = 'float-num ' + cls;
  el.textContent = text;
  el.style.left = (r.left + r.width / 2 + (Math.random() * 36 - 18)) + 'px';
  el.style.top = (r.top + r.height * 0.32) + 'px';
  $('#fx-layer').appendChild(el);
  setTimeout(() => el.remove(), 1050);
}

/* ---------------- 2. Procedural art ---------------- */
/* Card icons: one small geometric SVG per art key, tinted by card hue. */
const ICON_PATHS = {
  wave:'M4 34 Q14 22 24 34 T44 34 T64 34', spear:'M14 50 L46 14 M46 14 L38 16 M46 14 L44 24',
  drop:'M32 8 C32 8 16 30 16 40 a16 14 0 0 0 32 0 C48 30 32 8 32 8Z',
  jelly:'M14 34 a18 16 0 0 1 36 0 M20 34 q2 12-2 20 M32 36 v18 M44 34 q-2 12 2 20',
  anchor:'M32 10 v34 M18 20 h28 M14 40 a18 14 0 0 0 36 0 M14 40 l-3-8 M14 40 l9-2 M50 40 l3-8 M50 40 l-9-2',
  wind:'M8 24 h30 a8 8 0 1 0-8-8 M6 36 h40 a8 8 0 1 1-8 8',
  spiral:'M32 32 m0-4 a4 4 0 0 1 4 4 a8 8 0 0 1-8 8 a14 14 0 0 1-14-14 a20 20 0 0 1 20-20',
  burst:'M32 6 v14 M32 44 v14 M6 32 h14 M44 32 h14 M14 14 l10 10 M50 14 L40 24 M14 50 l10-10 M50 50 L40 40',
  moon:'M44 8 a24 24 0 1 0 12 34 A19 19 0 0 1 44 8Z',
  shield:'M32 6 L52 13 v16 c0 14-9 23-20 29 C21 52 12 43 12 29 V13 Z',
  scroll:'M18 12 h26 a4 4 0 0 1 4 4 v32 a4 4 0 0 1-4 4 H18 M18 12 a4 4 0 0 0-4 4 v28 a4 4 0 0 0 4 4 M24 24 h18 M24 33 h14',
  cloud:'M18 44 a10 10 0 0 1 2-19 a14 14 0 0 1 26 3 a9 9 0 0 1-2 16 Z',
  lantern:'M24 8 h16 M32 8 v6 M22 16 h20 l3 26 a3 3 0 0 1-3 4 H22 a3 3 0 0 1-3-4 Z M32 24 a7 9 0 1 0 .1 0',
  heart:'M32 54 C12 38 10 24 18 16 a10 10 0 0 1 14 4 a10 10 0 0 1 14-4 c8 8 6 22-14 38Z',
  coin:'M32 10 a22 22 0 1 0 .1 0 M32 22 v20 M26 27 a6 5 0 0 1 12 0 a6 5 0 0 1-12 8 a6 5 0 0 0 12 2',
  flame:'M32 6 C38 18 48 24 48 38 a16 16 0 0 1-32 0 C16 26 26 20 32 6Z M32 30 c4 6 8 8 8 13 a8 8 0 0 1-16 0 c0-5 4-7 8-13Z',
  shell:'M12 48 a24 22 0 0 1 40 0 Z M32 26 v22 M20 32 l6 16 M44 32 l-6 16',
  eye:'M6 32 C16 16 48 16 58 32 C48 48 16 48 6 32Z M32 24 a8 8 0 1 0 .1 0',
  bolt:'M36 4 L14 36 h14 L26 60 L50 26 H35 Z',
  net:'M12 12 h40 v40 H12 Z M12 25 h40 M12 38 h40 M25 12 v40 M38 12 v40',
};
function cardIcon(art) {
  return `<svg viewBox="0 0 64 64" fill="none" stroke="#fff8e6" stroke-width="3.4"
    stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
    <path d="${ICON_PATHS[art] || ICON_PATHS.wave}"/></svg>`;
}

/* Enemy portraits: layered shapes per creature kind, hue-tinted.
   Deliberately simple silhouettes — they read clearly at screenshot size. */
function enemyArt(kind, hue) {
  const body = `hsl(${hue} 55% 42%)`, dark = `hsl(${hue} 60% 24%)`,
        light = `hsl(${hue} 75% 68%)`, glow = '#ffe9b0';
  const eyes = (x1, x2, y, r = 4.5) =>
    `<circle cx="${x1}" cy="${y}" r="${r}" fill="${glow}"/><circle cx="${x2}" cy="${y}" r="${r}" fill="${glow}"/>
     <circle cx="${x1}" cy="${y}" r="${r/2}" fill="#101418"/><circle cx="${x2}" cy="${y}" r="${r/2}" fill="#101418"/>`;
  const shapes = {
    gull: `<path d="M20 78 Q60 34 96 62 Q128 34 160 74 Q120 66 104 92 Q88 108 76 92 Q56 66 20 78Z" fill="${body}"/>
      <ellipse cx="90" cy="88" rx="26" ry="20" fill="${light}"/><circle cx="112" cy="72" r="15" fill="${light}"/>
      <path d="M124 72 L146 79 L124 85Z" fill="#f0a13c"/>${eyes(108, 118, 68, 3.4)}`,
    crab: `<ellipse cx="90" cy="96" rx="52" ry="34" fill="${body}"/>
      <circle cx="30" cy="66" r="24" fill="${dark}"/><circle cx="150" cy="66" r="24" fill="${dark}"/>
      <path d="M22 52 L44 66 L20 78Z M158 52 L136 66 L160 78Z" fill="${light}"/>
      <path d="M48 124 l-18 16 M70 130 l-8 16 M112 130 l8 16 M134 124 l18 16" stroke="${dark}" stroke-width="8" stroke-linecap="round"/>
      <path d="M76 66 v-18 M104 66 v-18" stroke="${dark}" stroke-width="6"/>${eyes(76, 104, 44)}`,
    eel: `<path d="M18 118 Q60 60 96 96 Q128 128 158 66" fill="none" stroke="${body}" stroke-width="30" stroke-linecap="round"/>
      <path d="M18 118 Q60 60 96 96 Q128 128 158 66" fill="none" stroke="${light}" stroke-width="9" stroke-linecap="round" stroke-dasharray="3 17"/>
      <circle cx="158" cy="62" r="19" fill="${body}"/><path d="M168 70 q14 4 8 14 q-12 2-16-6Z" fill="${dark}"/>${eyes(150, 164, 56, 3.6)}`,
    jelly: `<path d="M38 82 a52 48 0 0 1 104 0 q-13 12-26 0 q-13 12-26 0 q-13 12-26 0 q-13 12-26 0Z" fill="${body}" opacity=".92"/>
      <circle cx="90" cy="58" r="17" fill="${glow}" opacity=".85"/>
      <path d="M52 92 q6 26-4 46 M76 96 q4 26-4 44 M104 96 q-4 26 4 44 M128 92 q-6 26 4 46"
        stroke="${light}" stroke-width="7" fill="none" stroke-linecap="round"/>${eyes(76, 104, 66)}`,
    rat: `<ellipse cx="88" cy="102" rx="54" ry="34" fill="${body}"/>
      <circle cx="140" cy="84" r="24" fill="${body}"/><circle cx="128" cy="60" r="11" fill="${light}"/>
      <circle cx="152" cy="62" r="11" fill="${light}"/><path d="M160 92 L182 100 L158 106Z" fill="${dark}"/>
      <path d="M38 112 Q4 104 8 76" stroke="${light}" stroke-width="7" fill="none" stroke-linecap="round"/>
      <path d="M124 40 l6-14 7 12 8-13 5 15Z" fill="#f0c66d"/>${eyes(136, 152, 80, 3.6)}`,
    siren: `<path d="M90 128 Q60 92 70 58 Q76 34 90 34 Q104 34 110 58 Q120 92 90 128Z" fill="${body}"/>
      <path d="M70 128 Q90 108 112 128 Q100 146 90 140 Q78 146 70 128Z" fill="${light}"/>
      <path d="M64 52 Q90 12 116 52 Q124 86 108 96 Q114 58 90 52 Q66 58 72 96 Q56 86 64 52Z" fill="${dark}"/>
      <circle cx="90" cy="62" r="17" fill="#e8d8c8"/>${eyes(83, 97, 60, 3.2)}
      <path d="M83 74 q7 5 14 0" stroke="#8a4a5a" stroke-width="3" fill="none" stroke-linecap="round"/>`,
    golem: `<path d="M44 140 L52 66 L78 40 L112 44 L132 72 L136 140Z" fill="${body}"/>
      <path d="M52 66 L24 104 L40 118 L58 92 M132 72 L160 106 L144 120 L126 94" fill="${dark}"/>
      <path d="M66 96 l18 10 M104 82 l-8 24 M78 122 h28" stroke="${light}" stroke-width="5" stroke-linecap="round"/>
      <circle cx="66" cy="58" r="7" fill="${light}"/><circle cx="120" cy="52" r="6" fill="${light}"/>${eyes(80, 104, 66)}`,
    captain: `<path d="M58 142 L66 76 Q90 62 114 76 L122 142Z" fill="${dark}"/>
      <path d="M90 76 v66 M66 96 h48" stroke="${glow}" stroke-width="4"/>
      <circle cx="90" cy="50" r="21" fill="#e8d8c8"/>
      <path d="M52 40 Q90 12 128 40 L118 48 Q90 34 62 48Z" fill="#14202e"/>
      <path d="M122 96 L162 58" stroke="#cfd8dc" stroke-width="7" stroke-linecap="round"/>${eyes(82, 98, 48, 3.6)}`,
    leviathan: `<path d="M14 108 Q50 40 96 52 Q150 64 168 104 Q140 132 92 130 Q40 130 14 108Z" fill="${body}"/>
      <path d="M30 112 Q90 92 156 108 Q140 140 90 140 Q44 140 30 112Z" fill="${dark}"/>
      <path d="M48 118 l8 16 9-15 M78 124 l8 16 9-16 M110 124 l8 15 8-17 M136 118 l7 14 8-15" fill="#f4ead2"/>
      <path d="M60 52 l10-26 12 22 M102 50 l12-24 10 24" fill="${light}"/>${eyes(66, 118, 78, 6)}`,
    stormking: `<path d="M52 142 L64 70 Q90 54 116 70 L128 142Z" fill="${dark}"/>
      <circle cx="90" cy="48" r="20" fill="#e8d8c8"/>
      <path d="M66 36 l6-24 12 16 8-22 9 22 12-16 5 24Z" fill="#f0c66d"/>
      <path d="M128 84 L104 112 h16 L96 142 L140 100 h-18 L134 78Z" fill="${glow}"/>
      <path d="M58 92 Q30 104 22 132 M122 92 Q150 104 158 132" stroke="${body}" stroke-width="13" fill="none" stroke-linecap="round"/>${eyes(82, 98, 46, 3.8)}`,
    archivist: `<path d="M56 142 L64 66 Q90 50 116 66 L124 142Z" fill="${dark}"/>
      <circle cx="90" cy="46" r="20" fill="#dfe9e4"/>
      <path d="M64 34 Q90 8 116 34 L108 44 Q90 28 72 44Z" fill="${body}"/>
      <rect x="58" y="92" width="64" height="44" rx="5" fill="#f3e5c3" transform="rotate(-4 90 114)"/>
      <path d="M90 92 v44 M68 104 h14 M68 116 h14 M98 104 h14 M98 116 h14" stroke="#8a6a3a" stroke-width="3.4"/>
      <path d="M40 60 q-14 30 4 52 M140 60 q14 30-4 52" stroke="${light}" stroke-width="8" fill="none" stroke-linecap="round"/>${eyes(82, 98, 44, 3.8)}`,
  };
  return `<svg viewBox="0 0 180 155" role="img" aria-label="${esc(kind)}">${shapes[kind] || shapes.gull}</svg>`;
}

/* ---------------- 3. Run state + map generation ---------------- */
let run = null;          // the whole run; plain JSON data (saveable)
let ui = { selected: -1, target: 0, busy: false };  // transient battle UI state

const ACT_NAMES = ['Act I — The Drowned Stair', 'Act II — The Storm Reaches', 'Act III — The Sunken Archive'];
const ROWS_PER_ACT = 7;  // plus a boss row

function newRun(seedText) {
  const seed = seedText ? String(seedText).trim() : 'tide-' + Math.floor(Math.random() * 1e9).toString(36);
  run = {
    version: 1, seed, rng: seedFromString(seed), screen: 'map',
    hp: 84, maxHp: 84, gold: 60, act: 1,
    deck: STARTER_DECK.map(id => ({ id, up: false })),
    relics: [], map: null, pos: { row: -1, col: -1 }, visited: [],
    battle: null, pending: null,
    stats: { battles: 0, elites: 0, cardsPlayed: 0, damageDealt: 0, goldEarned: 0, floors: 0 },
  };
  run.map = generateMap(1);
  save();
  return run;
}
const hasRelic = id => run.relics.includes(id);
function gainGold(n) { run.gold += n; if (n > 0) run.stats.goldEarned += n; }
function heal(n) { run.hp = clamp(run.hp + n, 0, run.maxHp); }

/* Branching map: 7 rows of 3–4 nodes + boss. Every node links to 1–2
   nodes in the next row; we then patch orphans so no node is stranded. */
function generateMap(act) {
  const rows = [];
  for (let r = 0; r < ROWS_PER_ACT; r++) {
    const count = r === 0 ? 3 : ri(3, 4);
    const row = [];
    for (let c = 0; c < count; c++) row.push({ type: nodeTypeFor(r, act), edges: [] });
    rows.push(row);
  }
  // Guarantee the interesting stops exist in every act.
  rows[2][ri(0, rows[2].length - 1)].type = 'shop';
  rows[4][ri(0, rows[4].length - 1)].type = 'treasure';
  rows[ROWS_PER_ACT - 1].forEach(n => { if (rand() < 0.55) n.type = 'rest'; });
  rows.push([{ type: 'boss', edges: [] }]);

  for (let r = 0; r < rows.length - 1; r++) {
    const cur = rows[r], next = rows[r + 1];
    cur.forEach((node, c) => {
      const x = cur.length === 1 ? 0.5 : c / (cur.length - 1);
      const sorted = next.map((_, i) => i)
        .sort((a, b) => Math.abs(a / Math.max(1, next.length - 1) - x) -
                        Math.abs(b / Math.max(1, next.length - 1) - x));
      node.edges = sorted.slice(0, rand() < 0.45 && next.length > 1 ? 2 : 1).sort((a, b) => a - b);
    });
    next.forEach((_, i) => {  // no orphans
      if (!cur.some(n => n.edges.includes(i))) {
        const c = Math.round(i / Math.max(1, next.length - 1) * (cur.length - 1));
        cur[c].edges = [...new Set([...cur[c].edges, i])].sort((a, b) => a - b);
      }
    });
  }
  return rows;
}
function nodeTypeFor(row, act) {
  if (row === 0) return 'battle';
  const roll = rand();
  if (roll < 0.42) return 'battle';
  if (roll < 0.55) return 'event';
  if (roll < 0.66) return act > 1 || row > 2 ? 'elite' : 'battle';
  if (roll < 0.76) return 'rest';
  if (roll < 0.86) return 'shop';
  if (roll < 0.93) return 'treasure';
  return 'battle';
}
const NODE_META = {
  battle:   { icon: '⚔️', label: 'Battle' },
  elite:    { icon: '💀', label: 'Elite' },
  event:    { icon: '❓', label: 'Event' },
  shop:     { icon: '🛒', label: 'Shop' },
  rest:     { icon: '🔥', label: 'Rest' },
  treasure: { icon: '🧰', label: 'Treasure' },
  boss:     { icon: '👑', label: 'Boss' },
};
function reachableNodes() {
  const { row, col } = run.pos;
  if (row < 0) return run.map[0].map((_, c) => ({ row: 0, col: c }));
  if (row >= run.map.length - 1) return [];
  return run.map[row][col].edges.map(c => ({ row: row + 1, col: c }));
}
function enterNode(row, col) {
  const node = run.map[row][col];
  run.pos = { row, col };
  run.visited.push(row + ':' + col);
  run.stats.floors++;
  sfx.click();
  if (node.type === 'battle' || node.type === 'elite' || node.type === 'boss') startBattle(node.type);
  else if (node.type === 'shop') openShop();
  else if (node.type === 'rest') { run.screen = 'rest'; save(); render(); }
  else if (node.type === 'event') openEvent();
  else if (node.type === 'treasure') openTreasure();
}

/* ---------------- 4. Cards: text, upgrades, rendering ---------------- */
/* Upgraded cards scale every number up (~+40%, min +1) and 2+ cost
   cards get 1 cheaper — one rule, applied uniformly, always readable. */
function scaledEffects(card, up) {
  return card.effects.map(e => {
    const c = { ...e };
    if (up && typeof c.v === 'number') c.v = c.v + Math.max(1, Math.round(c.v * 0.4));
    return c;
  });
}
function cardCost(inst) {
  const card = CARD_BY_ID[inst.id];
  return inst.up && card.cost >= 2 ? card.cost - 1 : card.cost;
}
const STATUS_INFO = {
  poison:     { icon: '☠️', name: 'Poison',     desc: 'Takes that much damage at end of your turn, then Poison decreases by 1.' },
  weak:       { icon: '🪶', name: 'Weak',       desc: 'Deals 25% less attack damage.' },
  vulnerable: { icon: '🎯', name: 'Vulnerable', desc: 'Takes 50% more attack damage.' },
  frail:      { icon: '🫧', name: 'Frail',      desc: 'Gains 25% less Block.' },
  strength:   { icon: '💪', name: 'Strength',   desc: 'Attacks deal that much extra damage.' },
};
function effectText(e) {
  switch (e.k) {
    case 'damage': {
      const who = e.target === 'all' ? ' to ALL enemies' : e.target === 'random' ? ' to a random enemy' : '';
      return `Deal <b>${e.v}</b> damage${e.hits > 1 ? ` <b>${e.hits}</b> times` : ''}${who}.`;
    }
    case 'block': return `Gain <b>${e.v}</b> Block.`;
    case 'draw': return `Draw <b>${e.v}</b> card${e.v > 1 ? 's' : ''}.`;
    case 'energy': return `Gain <b>${e.v}</b> Energy.`;
    case 'heal': return `Heal <b>${e.v}</b> HP.`;
    case 'gold': return `Gain <b>${e.v}</b> gold.`;
    case 'strength': return `Gain <b>${e.v}</b> Strength.`;
    case 'loseHp': return `Lose <b>${e.v}</b> HP.`;
    case 'discardDraw': return `Discard your hand, draw <b>${e.v}</b> cards.`;
    case 'exhaustHand': return `Exhaust your hand.`;
    case 'status': {
      const who = e.target === 'all' ? ' to ALL enemies' : '';
      return `Apply <b>${e.v}</b> ${STATUS_INFO[e.status].name}${who}.`;
    }
    case 'power': return {
      ember: `At the start of your turn, gain <b>${e.v}</b> Strength.`,
      tide:  `At the start of your turn, gain <b>${e.v}</b> Block.`,
      thorn: `Attackers take <b>${e.v}</b> damage.`,
      focus: `Draw <b>${e.v}</b> extra card each turn.`,
      storm: `At end of your turn, deal <b>${e.v}</b> damage to a random enemy.`,
    }[e.power];
    default: return '';
  }
}
function cardText(inst) {
  const card = CARD_BY_ID[inst.id];
  const lines = scaledEffects(card, inst.up).map(effectText);
  if (card.exhaust) lines.push('<i>Exhaust.</i>');
  return lines.join(' ');
}
function cardHTML(inst, opts = {}) {
  const card = CARD_BY_ID[inst.id];
  const afford = opts.energy === undefined || cardCost(inst) <= opts.energy;
  return `<button type="button" class="card rarity-${card.rarity}${afford ? '' : ' unaffordable'}${opts.selected ? ' selected' : ''}"
      style="--hue:${card.hue}" data-card-idx="${opts.idx ?? ''}" ${opts.attrs || ''}
      aria-label="${esc(card.name)}${inst.up ? ' upgraded' : ''}, cost ${cardCost(inst)}. ${esc(cardText(inst).replace(/<[^>]+>/g, ''))}">
    <span class="cost">${cardCost(inst)}</span>
    ${inst.up ? '<span class="up-badge">＋</span>' : ''}
    <span class="card-name">${esc(card.name)}${inst.up ? '+' : ''}</span>
    <span class="card-art">${cardIcon(card.art)}</span>
    <span class="card-type">${card.type} · ${card.rarity}</span>
    <span class="card-text">${cardText(inst)}</span>
    <span class="card-flavor">${esc(card.flavor)}</span>
  </button>`;
}
function randomCardInst(rarityBias = 0) {
  const roll = rand() + rarityBias;
  const rarity = roll > 0.93 ? 'rare' : roll > 0.62 ? 'uncommon' : 'common';
  const pool = CARD_POOL.filter(c => c.rarity === rarity);
  return { id: pick(pool).id, up: false };
}
function randomRelic() {
  const owned = new Set(run.relics);
  const pool = RELICS.filter(r => !owned.has(r.id));
  return pool.length ? pick(pool) : null;
}
function gainRelic(relic) {
  if (!relic) { gainGold(50); return 'No relics left — took 50 gold instead.'; }
  run.relics.push(relic.id);
  if (relic.id === 'pearl') { run.maxHp += 12; heal(12); }
  return `Gained relic: ${relic.icon} ${relic.name}`;
}

/* ---------------- 5. Battle engine ---------------- */
const wait = ms => new Promise(r => setTimeout(r, ms));
let fxQueue = [];   // floating numbers / flashes flushed after each render
const queueFloat = (sel, text, cls) => fxQueue.push({ sel, text, cls });
function flushFx() {
  for (const fx of fxQueue) {
    const el = $(fx.sel);
    if (el) { floatNum(el, fx.text, fx.cls); el.classList.add('hit-flash'); }
  }
  fxQueue = [];
}
const aliveEnemies = () => run.battle.enemies.filter(e => e.hp > 0);

function makeEnemy(key) {
  const base = ENEMIES[key];
  const scale = 1 + (run.act - 1) * 0.35 + run.pos.row * 0.025;
  const hp = Math.round(base.hp * scale * (0.92 + rand() * 0.16));
  return {
    key, name: base.name, kind: base.kind, hue: base.hue,
    hp, maxHp: hp, block: 0, strength: 0, moveIdx: ri(0, base.moves.length - 1),
    statuses: { poison: 0, weak: 0, vulnerable: 0 },
    thorns: base.thorns || 0, elite: !!base.elite, boss: !!base.boss,
    dmgBonus: run.act - 1, enraged: false,
  };
}
function encounterFor(kind) {
  if (kind === 'boss') return [BOSSES[run.act - 1]];
  if (kind === 'elite') {
    const list = [pick(ELITE_POOL)];
    if (run.act === 3) list.push(pick(NORMAL_POOL));
    return list;
  }
  const count = run.act === 1 ? (run.pos.row < 2 ? 1 : ri(1, 2))
              : run.act === 2 ? (rand() < 0.35 ? 1 : 2) : ri(2, 3);
  return Array.from({ length: count }, () => pick(NORMAL_POOL));
}
function startBattle(kind) {
  run.screen = 'battle';
  run.stats.battles++;
  if (kind === 'elite') run.stats.elites++;
  run.battle = {
    kind, turn: 0, energy: 0, maxEnergy: 3, block: 0, strength: hasRelic('anchorpin') ? 1 : 0,
    statuses: { weak: 0, vulnerable: 0, frail: 0 },
    powers: { ember: 0, tide: 0, thorn: 0, focus: 0, storm: 0 },
    drawPile: shuffle(run.deck.map(c => ({ ...c }))),
    hand: [], discard: [], exhaust: [],
    enemies: encounterFor(kind).map(makeEnemy),
    firstAttackUsed: false, log: kind === 'boss' ? 'The boss stirs beneath the waves…'
      : kind === 'elite' ? 'An elite blocks the stair!' : 'Storm spirits close in!',
  };
  if (hasRelic('lantern')) run.battle.block += 6;
  ui = { selected: -1, target: 0, busy: false };
  startPlayerTurn(true);
  save(); render();
}
function drawCards(n) {
  const b = run.battle;
  for (let i = 0; i < n; i++) {
    if (!b.drawPile.length) {
      if (!b.discard.length) return;
      b.drawPile = shuffle(b.discard); b.discard = [];
    }
    if (b.hand.length < 10) b.hand.push(b.drawPile.pop());
  }
}
function startPlayerTurn(first = false) {
  const b = run.battle;
  b.turn++;
  if (!first) b.block = 0;
  b.energy = b.maxEnergy + (first && hasRelic('battery') ? 1 : 0);
  if (b.powers.ember) b.strength += b.powers.ember;
  if (b.powers.tide) gainBlock(b.powers.tide);
  drawCards(5 + b.powers.focus + (first && hasRelic('compass') ? 1 : 0));
  ui.selected = -1;
}
function gainBlock(n) {
  const b = run.battle;
  const amount = b.statuses.frail > 0 ? Math.floor(n * 0.75) : n;
  b.block += amount;
  queueFloat('.hero', '🛡️ ' + amount, 'block');
}
function damageEnemy(enemy, raw, isAttack = true) {
  if (enemy.hp <= 0) return;
  const b = run.battle;
  let dmg = raw;
  if (isAttack) {
    dmg += b.strength;
    if (b.statuses.weak > 0) dmg = Math.floor(dmg * 0.75);
    if (enemy.statuses.vulnerable > 0) dmg = Math.floor(dmg * 1.5);
  }
  dmg = Math.max(0, dmg);
  const blocked = Math.min(enemy.block, dmg);
  enemy.block -= blocked;
  const dealt = dmg - blocked;
  enemy.hp -= dealt;
  run.stats.damageDealt += dealt;
  const idx = b.enemies.indexOf(enemy);
  queueFloat(`[data-enemy="${idx}"]`, blocked && !dealt ? '🛡️ Blocked' : '-' + dealt,
             isAttack ? '' : 'poison');
  if (dealt > 0) sfx.hit();
  if (enemy.boss && !enemy.enraged && enemy.hp > 0 && enemy.hp <= enemy.maxHp / 2) {
    enemy.enraged = true; enemy.strength += 3;
    b.log = `${enemy.name} enrages! (+3 Strength)`;
    toast('⚠️ ' + b.log);
  }
  if (enemy.hp <= 0) b.log = `${enemy.name} dissolves into sea-foam!`;
}
function damagePlayer(raw, attacker = null) {
  const b = run.battle;
  let dmg = Math.max(0, raw);
  if (b.statuses.vulnerable > 0) dmg = Math.floor(dmg * 1.5);
  const blocked = Math.min(b.block, dmg);
  b.block -= blocked;
  const dealt = dmg - blocked;
  run.hp -= dealt;
  queueFloat('.hero', blocked && !dealt ? '🛡️ Blocked' : '-' + dealt, '');
  if (dealt > 0) { sfx.hurt(); document.body.classList.add('shake');
    setTimeout(() => document.body.classList.remove('shake'), 380); }
  const thorn = b.powers.thorn + (hasRelic('shell') ? 2 : 0);
  if (attacker && thorn > 0 && attacker.hp > 0) damageEnemy(attacker, thorn, false);
  if (run.hp <= 0) { run.hp = 0; }
}
function applyStatusToEnemy(enemy, status, v) {
  if (status === 'poison' && hasRelic('vial')) v += 2;
  enemy.statuses[status] += v;
  queueFloat(`[data-enemy="${run.battle.enemies.indexOf(enemy)}"]`,
             STATUS_INFO[status].icon + ' ' + v, 'poison');
}
function applyEffect(e, target) {
  const b = run.battle;
  switch (e.k) {
    case 'damage': {
      const hits = e.hits || 1;
      for (let h = 0; h < hits; h++) {
        let victims = e.target === 'all' ? aliveEnemies()
          : e.target === 'random' ? [pick(aliveEnemies())].filter(Boolean)
          : [target].filter(t => t && t.hp > 0);
        for (const v of victims) {
          let amount = e.v;
          if (!b.firstAttackUsed && hasRelic('hook')) { amount += 6; }
          damageEnemy(v, amount, true);
          if (v.thorns > 0 && run.hp > 0) damagePlayer(v.thorns, null);
        }
        b.firstAttackUsed = true;
        if (!aliveEnemies().length) break;
      }
      break;
    }
    case 'block': gainBlock(e.v); sfx.block(); break;
    case 'draw': drawCards(e.v); break;
    case 'energy': b.energy += e.v; break;
    case 'heal': heal(e.v); queueFloat('.hero', '+' + e.v + ' HP', 'heal'); break;
    case 'gold': gainGold(e.v); sfx.coin(); break;
    case 'strength': b.strength += e.v; break;
    case 'loseHp': run.hp = Math.max(1, run.hp - e.v);
      queueFloat('.hero', '-' + e.v + ' HP', ''); break;
    case 'discardDraw': b.discard.push(...b.hand); b.hand = []; drawCards(e.v); break;
    case 'exhaustHand': b.exhaust.push(...b.hand); b.hand = []; break;
    case 'status': {
      const victims = e.target === 'all' ? aliveEnemies() : [target].filter(Boolean);
      victims.forEach(v => applyStatusToEnemy(v, e.status, e.v));
      break;
    }
    case 'power': b.powers[e.power] += e.v; break;
  }
}
const cardNeedsTarget = inst =>
  CARD_BY_ID[inst.id].effects.some(e => e.target === 'enemy');

async function playCard(handIdx, targetIdx) {
  const b = run.battle;
  if (!b || ui.busy || run.screen !== 'battle') return;
  const inst = b.hand[handIdx];
  if (!inst) return;
  const cost = cardCost(inst);
  if (cost > b.energy) { toast('Not enough Energy ⚡'); return; }
  const target = aliveEnemies().includes(b.enemies[targetIdx])
    ? b.enemies[targetIdx] : aliveEnemies()[0];
  b.energy -= cost;
  b.hand.splice(handIdx, 1);
  run.stats.cardsPlayed++;
  sfx.card();
  const card = CARD_BY_ID[inst.id];
  for (const e of scaledEffects(card, inst.up)) {
    applyEffect(e, target);
    if (!aliveEnemies().length || run.hp <= 0) break;
  }
  if (card.type === 'power' || card.exhaust) b.exhaust.push(inst);
  else b.discard.push(inst);
  ui.selected = -1;
  render(); flushFx();
  await wait(160);
  checkBattleEnd();
}
async function endTurn() {
  const b = run.battle;
  if (!b || ui.busy || run.screen !== 'battle') return;
  ui.busy = true; ui.selected = -1;
  b.discard.push(...b.hand); b.hand = [];
  // Storm Song + poison tick at end of the player's turn.
  if (b.powers.storm && aliveEnemies().length) {
    damageEnemy(pick(aliveEnemies()), b.powers.storm, false);
    render(); flushFx(); await wait(320);
  }
  for (const e of aliveEnemies()) {
    if (e.statuses.poison > 0) {
      damageEnemy(e, e.statuses.poison, false);
      e.statuses.poison--;
    }
  }
  render(); flushFx();
  if (checkBattleEnd()) { ui.busy = false; return; }
  await wait(420);
  // Enemies act in order, telegraphed intents resolving one by one.
  for (const enemy of b.enemies) {
    if (enemy.hp <= 0 || run.hp <= 0) continue;
    enemy.block = 0;
    await enemyAct(enemy);
    render(); flushFx();
    if (run.hp <= 0) break;
    await wait(430);
  }
  // Status durations tick down.
  for (const e of b.enemies) {
    if (e.statuses.weak > 0) e.statuses.weak--;
    if (e.statuses.vulnerable > 0) e.statuses.vulnerable--;
  }
  for (const s of ['weak', 'vulnerable', 'frail'])
    if (b.statuses[s] > 0) b.statuses[s]--;
  ui.busy = false;
  if (!checkBattleEnd()) { startPlayerTurn(); save(); render(); }
}
function currentMove(enemy) {
  return ENEMIES[enemy.key].moves[enemy.moveIdx % ENEMIES[enemy.key].moves.length];
}
function intentInfo(enemy) {
  const m = currentMove(enemy), b = run.battle;
  if (m.t === 'attack') {
    let v = m.v + enemy.dmgBonus + enemy.strength;
    if (enemy.statuses.weak > 0) v = Math.floor(v * 0.75);
    return { icon: '⚔️', text: `${v}${m.hits > 1 ? '×' + m.hits : ''}`, danger: true,
             title: `Will attack for ${v}${m.hits > 1 ? ' damage ' + m.hits + ' times' : ' damage'}` };
  }
  switch (m.t) {
    case 'block':  return { icon: '🛡️', text: '' + m.v, title: `Will gain ${m.v} Block` };
    case 'buff':   return { icon: '💪', text: '+' + m.v, title: `Will gain ${m.v} Strength` };
    case 'heal':   return { icon: '💚', text: '' + m.v, title: `Will heal ${m.v} HP` };
    case 'summon': return { icon: '🌀', text: 'Summon', title: 'Will summon an ally' };
    case 'debuff': return { icon: STATUS_INFO[m.status].icon,
      text: STATUS_INFO[m.status].name + ' ' + m.v,
      title: `Will apply ${m.v} ${STATUS_INFO[m.status].name} to you` };
    default: return { icon: '❓', text: '?', title: 'Unknown intent' };
  }
}
async function enemyAct(enemy) {
  const b = run.battle, m = currentMove(enemy);
  enemy.moveIdx++;
  if (m.t === 'attack') {
    const hits = m.hits || 1;
    for (let h = 0; h < hits && run.hp > 0; h++) {
      let v = m.v + enemy.dmgBonus + enemy.strength;
      if (enemy.statuses.weak > 0) v = Math.floor(v * 0.75);
      damagePlayer(v, enemy);
      render(); flushFx();
      if (hits > 1) await wait(240);
    }
    b.log = `${enemy.name} attacks!`;
  } else if (m.t === 'block') {
    enemy.block += m.v; b.log = `${enemy.name} braces behind a reef.`;
  } else if (m.t === 'buff') {
    enemy.strength += m.v; b.log = `${enemy.name} grows stronger!`;
  } else if (m.t === 'heal') {
    enemy.hp = clamp(enemy.hp + m.v, 0, enemy.maxHp);
    queueFloat(`[data-enemy="${b.enemies.indexOf(enemy)}"]`, '+' + m.v + ' HP', 'heal');
    b.log = `${enemy.name} mends its wounds.`;
  } else if (m.t === 'debuff') {
    b.statuses[m.status] += m.v;
    queueFloat('.hero', STATUS_INFO[m.status].icon + ' ' + m.v, 'poison');
    b.log = `${enemy.name} afflicts you with ${STATUS_INFO[m.status].name}!`;
  } else if (m.t === 'summon') {
    if (aliveEnemies().length < 3) {
      b.enemies.push(makeEnemy(m.enemy));
      b.log = `${enemy.name} calls for aid!`;
    } else { enemy.strength += 2; b.log = `${enemy.name} rallies its allies!`; }
  }
}
/* Returns true when the battle is over (win or lose) and screen changed. */
function checkBattleEnd() {
  if (run.screen !== 'battle') return true;
  if (run.hp <= 0) {
    run.screen = 'defeat'; clearSave(); sfx.lose(); render();
    return true;
  }
  if (aliveEnemies().length) return false;
  const kind = run.battle.kind;
  let gold = kind === 'boss' ? ri(90, 120) : kind === 'elite' ? ri(45, 65) : ri(14, 26);
  if (hasRelic('coinpurse')) gold = Math.round(gold * 1.4);
  gainGold(gold); sfx.coin(); sfx.win();
  let healed = (hasRelic('kettle') ? 4 : 0) + (kind === 'elite' ? 8 : 0);
  healed = Math.min(healed, run.maxHp - run.hp);
  if (healed > 0) heal(healed);
  run.pending = {
    kind, gold, healed,
    cards: [randomCardInst(kind === 'battle' ? 0 : 0.12),
            randomCardInst(kind === 'battle' ? 0 : 0.12),
            randomCardInst(kind === 'battle' ? 0 : 0.12)],
    relic: (kind === 'elite' || kind === 'boss') ? randomRelic() : null,
    picked: false, relicTaken: false,
  };
  run.battle = null;
  if (kind === 'boss' && run.act === 3) { run.screen = 'victory'; clearSave(); }
  else { run.screen = 'reward'; save(); }
  render();
  return true;
}

/* ---------------- 6. Screens ---------------- */
function render() {
  document.body.classList.toggle('battle', !!run && run.screen === 'battle');
  renderHud();
  const stage = $('#stage'), hand = $('#hand-zone');
  hand.hidden = !(run && run.screen === 'battle');
  if (!run || run.screen === 'title') { stage.innerHTML = titleHTML(); return; }
  switch (run.screen) {
    case 'map': stage.innerHTML = mapHTML(); break;
    case 'battle': stage.innerHTML = battleHTML(); hand.innerHTML = handHTML(); break;
    case 'reward': stage.innerHTML = rewardHTML(); break;
    case 'shop': stage.innerHTML = shopHTML(); break;
    case 'rest': stage.innerHTML = restHTML(); break;
    case 'event': stage.innerHTML = eventHTML(); break;
    case 'treasure': stage.innerHTML = treasureHTML(); break;
    case 'victory': stage.innerHTML = endHTML(true); break;
    case 'defeat': stage.innerHTML = endHTML(false); break;
    default: stage.innerHTML = mapHTML();
  }
}
function renderHud() {
  const hud = $('#hud');
  if (!run || run.screen === 'title') { hud.hidden = true; return; }
  hud.hidden = false;
  $('#hp-fill').style.width = clamp(run.hp / run.maxHp * 100, 0, 100) + '%';
  $('#hp-text').textContent = `❤️ ${run.hp} / ${run.maxHp}`;
  $('#hud-sub').textContent = `Seed ${run.seed} · Floor ${run.stats.floors}`;
  $('#hud-location').textContent = ACT_NAMES[run.act - 1];
  $('#hud-gold').textContent = '🪙 ' + run.gold;
  $('#deck-count').textContent = run.deck.length;
  $('#btn-sound').textContent = muted ? '🔇' : '🔊';
  $('#hud-relics').innerHTML = run.relics.map(id => {
    const r = RELIC_BY_ID[id];
    return `<span class="relic-chip" title="${esc(r.name)} — ${esc(r.text)}">${r.icon}</span>`;
  }).join('');
}

function titleHTML() {
  const saved = loadSave();
  return `<div class="title-wrap">
    <div class="title-lantern" aria-hidden="true">🏮</div>
    <h1 class="game-logo">TIDE<span class="accent">BINDER</span></h1>
    <p class="tagline">Bind the storm into cards. Climb the Sunken Meridian. Ring the drowned bell.</p>
    <div>
      ${saved ? `<button class="btn" data-action="continue">▶ Continue — Act ${saved.act}, ${saved.hp}/${saved.maxHp} HP</button>` : ''}
      <button class="btn ${saved ? 'ghost' : ''}" data-action="new-run">🌊 New Run</button>
    </div>
    <div class="seed-row">
      <label class="small" for="seed-input">Seed (optional):</label>
      <input id="seed-input" placeholder="e.g. moonlight-7" maxlength="40" autocomplete="off">
    </div>
    <div class="howto">
      <div><b>🗺️ Choose your route</b>Branching map across 3 acts — battles, elites, shops, shrines and bosses.</div>
      <div><b>🂠 Build your deck</b>37 cards, upgrades, relics and events. Every run drafts a different storm.</div>
      <div><b>⌨️ Fast to play</b>Click cards, or press <span class="kbd">1</span>–<span class="kbd">9</span>, <span class="kbd">Enter</span> to play, <span class="kbd">E</span> to end turn, <span class="kbd">D</span> for deck.</div>
    </div>
    <p class="small">A complete roguelike deckbuilder in three static files. Works fully offline.</p>
  </div>`;
}

/* Map node coordinates (percent). Slight deterministic jitter so the
   stair feels hand-drawn; derived from indices, never from the RNG. */
function nodeXY(row, col, count) {
  const x = count === 1 ? 50 : 13 + 74 * (col / (count - 1));
  const y = 89 - (row / (run.map.length - 1)) * 79;
  const jx = ((row * 37 + col * 17) % 5 - 2) * 0.7;
  return { x: x + jx, y };
}
function mapHTML() {
  const reach = new Set(reachableNodes().map(n => n.row + ':' + n.col));
  let edges = '', nodes = '';
  run.map.forEach((rowArr, r) => {
    rowArr.forEach((node, c) => {
      const a = nodeXY(r, c, rowArr.length);
      for (const e of node.edges) {
        const b = nodeXY(r + 1, e, run.map[r + 1].length);
        const cls = reach.has((r + 1) + ':' + e) && r === run.pos.row && c === run.pos.col ? 'open'
          : run.visited.includes(r + ':' + c) && run.visited.includes((r + 1) + ':' + e) ? 'done' : '';
        edges += `<line class="map-edge ${cls}" x1="${a.x * 10}" y1="${a.y * 5.6}" x2="${b.x * 10}" y2="${b.y * 5.6}"/>`;
      }
      const key = r + ':' + c;
      const cls = ['node', node.type === 'boss' ? 'boss' : '',
        reach.has(key) ? 'reachable' : '',
        run.visited.includes(key) ? 'visited' : '',
        run.pos.row === r && run.pos.col === c ? 'current' : ''].join(' ');
      const meta = NODE_META[node.type];
      nodes += `<button type="button" class="${cls}" style="left:${a.x}%;top:${a.y}%"
        ${reach.has(key) ? `data-action="node" data-arg="${r}:${c}"` : 'disabled'}
        title="${meta.label}" aria-label="${meta.label}${reach.has(key) ? ' (reachable)' : ''}">
        ${meta.icon}<span class="node-label">${meta.label}</span></button>`;
    });
  });
  return `<div class="map-head"><h2>🗺️ Choose your next step up the stair</h2></div>
    <div class="map-wrap">
      <svg viewBox="0 0 1000 560" preserveAspectRatio="none" aria-hidden="true">${edges}</svg>
      ${nodes}
    </div>
    <div class="map-legend">
      <span>⚔️ Battle</span><span>💀 Elite (relic!)</span><span>❓ Event</span>
      <span>🛒 Shop</span><span>🔥 Rest</span><span>🧰 Treasure</span><span>👑 Boss</span>
    </div>`;
}

function statusChips(statuses, extra = '') {
  let html = extra;
  for (const [key, v] of Object.entries(statuses)) {
    if (v > 0) {
      const info = STATUS_INFO[key];
      const good = key === 'strength';
      html += `<span class="status-chip ${good ? 'good' : 'bad'}" title="${info.name}: ${info.desc}">${info.icon} ${v}</span>`;
    }
  }
  return html;
}
function battleHTML() {
  const b = run.battle;
  const heroStatuses = statusChips(b.statuses,
    (b.strength ? `<span class="status-chip good" title="Strength: attacks deal +${b.strength} damage">💪 ${b.strength}</span>` : '') +
    Object.entries(b.powers).filter(([, v]) => v > 0).map(([k, v]) =>
      `<span class="status-chip good" title="Power in play">✨ ${k} ${v}</span>`).join(''));
  const enemies = b.enemies.map((e, i) => {
    if (e.hp <= 0) return `<div class="enemy dying" data-enemy="${i}">
      <div class="enemy-art">${enemyArt(e.kind, e.hue)}</div>
      <div class="enemy-name">${esc(e.name)}</div></div>`;
    const intent = intentInfo(e);
    const targeted = ui.selected >= 0;
    return `<div class="enemy ${e.boss ? 'boss' : ''} ${targeted ? 'targetable' : ''} ${ui.target === i ? 'chosen' : ''}"
        data-enemy="${i}" role="button" tabindex="0"
        aria-label="${esc(e.name)}, ${e.hp} of ${e.maxHp} HP. Intent: ${esc(intent.title)}">
      <div><span class="intent ${intent.danger ? '' : 'safe'}" title="${esc(intent.title)}">${intent.icon} ${esc(intent.text)}</span></div>
      <div class="enemy-art">${enemyArt(e.kind, e.hue)}</div>
      <div class="enemy-name">${e.elite ? '💀 ' : e.boss ? '👑 ' : ''}${esc(e.name)}</div>
      <div class="unit-bar"><div class="fill" style="width:${clamp(e.hp / e.maxHp * 100, 0, 100)}%"></div>
        <span>❤️ ${e.hp} / ${e.maxHp}</span></div>
      ${e.block ? `<span class="block-badge">🛡️ ${e.block}</span>` : ''}
      <div class="status-row">${statusChips(e.statuses,
        e.strength ? `<span class="status-chip bad" title="Strength">💪 ${e.strength}</span>` : '')}</div>
    </div>`;
  }).join('');
  return `<div class="battle-top">
      <span class="pile-chip">🂠 Draw ${b.drawPile.length}</span>
      <div style="text-align:center">
        <div class="turn-banner">${b.kind === 'boss' ? '👑 BOSS' : b.kind === 'elite' ? '💀 ELITE' : '⚔️ BATTLE'} · Turn ${b.turn}</div>
        <div class="small" id="battle-log">${esc(b.log)}</div>
      </div>
      <span class="pile-chip">🗑️ Discard ${b.discard.length} · 🔥 Exhaust ${b.exhaust.length}</span>
    </div>
    <div class="arena">
      <div class="hero">
        <span class="hero-art" aria-hidden="true">🧙‍♂️</span>
        <div class="hero-name">The Tidebinder</div>
        <div class="unit-bar"><div class="fill" style="width:${clamp(run.hp / run.maxHp * 100, 0, 100)}%"></div>
          <span>❤️ ${run.hp} / ${run.maxHp}</span></div>
        ${b.block ? `<span class="block-badge">🛡️ ${b.block} Block</span>` : ''}
        <div class="status-row">${heroStatuses}</div>
      </div>
      <div class="enemies">${enemies}</div>
    </div>`;
}
function handHTML() {
  const b = run.battle;
  const cards = b.hand.map((inst, i) =>
    cardHTML(inst, { idx: i, energy: b.energy, selected: ui.selected === i,
                     attrs: `data-hand="${i}" title="Press ${i + 1}"` })).join('');
  return `<div class="energy-orb" title="Energy: spend it to play cards">
      <div>${b.energy}/${b.maxEnergy}<small>ENERGY</small></div></div>
    <div class="hand">${cards || '<p class="small">No cards in hand.</p>'}</div>
    <div class="piles">
      <button class="btn end-turn" data-action="end-turn" ${ui.busy ? 'disabled' : ''}>
        ${ui.busy ? 'Enemy turn…' : 'End Turn ⏭️ (E)'}</button>
      <span class="small" style="text-align:center">${ui.selected >= 0
        ? '🎯 Click an enemy to strike' : 'Click a card to play it'}</span>
    </div>`;
}

function rewardHTML() {
  const p = run.pending;
  const title = p.kind === 'boss' ? '👑 Boss Defeated!' : p.kind === 'elite' ? '💀 Elite Defeated!' : '⚔️ Victory!';
  return `<div class="panel">
    <h2>${title}</h2>
    <p>You gain <b>🪙 ${p.gold} gold</b>${p.healed ? ` and recover <b>${p.healed} HP</b>` : ''}.
    ${p.picked ? 'Card added to your deck.' : 'Choose a card to add to your deck:'}</p>
    ${p.picked ? '' : `<div class="card-row">${p.cards.map((inst, i) =>
      cardHTML(inst, { attrs: `data-action="reward-card" data-arg="${i}"` })).join('')}</div>
      <button class="btn ghost" data-action="reward-skip">Skip card</button>`}
    ${p.relic && !p.relicTaken ? `<p><button class="btn" data-action="reward-relic">
      Claim relic: ${p.relic.icon} ${esc(p.relic.name)}</button><br>
      <span class="small">${esc(p.relic.text)}</span></p>` : ''}
    <div><button class="btn" data-action="reward-continue">
      ${p.kind === 'boss' ? 'Climb to the next act ⬆️' : 'Continue 🗺️'}</button></div>
  </div>`;
}

function openShop() {
  const discount = hasRelic('spyglass') ? 0.75 : 1;
  const priceFor = inst => Math.round(
    ({ common: ri(42, 58), uncommon: ri(72, 95), rare: ri(128, 162) })[CARD_BY_ID[inst.id].rarity] * discount);
  const cards = Array.from({ length: 5 }, () => {
    const inst = randomCardInst(0.08);
    return { inst, price: priceFor(inst), sold: false };
  });
  run.pending = { cards, relic: randomRelic(), relicPrice: Math.round(150 * discount),
                  relicSold: false, removePrice: Math.round(75 * discount), removed: false };
  run.screen = 'shop'; save(); render();
}
function shopHTML() {
  const p = run.pending;
  return `<div class="panel" style="max-width:1060px;width:min(97vw,1060px)">
    <h2>🛒 The Smuggler\u2019s Stall</h2>
    <p class="small">\u201CNo refunds, no questions, no drowning on the premises.\u201D · You have 🪙 ${run.gold}</p>
    <div class="shop-grid">
      ${p.cards.map((item, i) => `<div class="shop-item">
        ${item.sold ? '<div class="card" style="display:grid;place-items:center;opacity:.4"><span>SOLD</span></div>'
          : cardHTML(item.inst, { attrs: `data-action="shop-card" data-arg="${i}" ${run.gold < item.price ? 'disabled' : ''}` })}
        <span class="price-tag">🪙 ${item.price}</span></div>`).join('')}
    </div>
    <div class="choice-list">
      ${p.relic && !p.relicSold ? `<button class="choice" data-action="shop-relic" ${run.gold < p.relicPrice ? 'disabled' : ''}>
        <span>${p.relic.icon} ${esc(p.relic.name)}</span>
        <span class="hint">${esc(p.relic.text)} · 🪙 ${p.relicPrice}</span></button>` : ''}
      ${!p.removed ? `<button class="choice" data-action="shop-remove" ${run.gold < p.removePrice ? 'disabled' : ''}>
        <span>✂️ Card removal service</span>
        <span class="hint">Remove a card from your deck · 🪙 ${p.removePrice}</span></button>` : ''}
    </div>
    <button class="btn" data-action="leave">Leave shop 🗺️</button>
  </div>`;
}

function restHTML() {
  const healAmt = Math.round(run.maxHp * 0.35 * (hasRelic('hammock') ? 1.5 : 1));
  return `<div class="panel">
    <div class="event-art">🔥</div>
    <h2>Rest Site</h2>
    <p>A sheltered alcove, a driftwood fire, and a moment where the sea forgets your name.</p>
    <div class="choice-list">
      <button class="choice" data-action="rest-heal">
        <span>🛌 Rest</span><span class="hint">Heal ${Math.min(healAmt, run.maxHp - run.hp)} HP</span></button>
      <button class="choice" data-action="rest-upgrade">
        <span>🔨 Forge</span><span class="hint">Upgrade a card in your deck</span></button>
    </div>
  </div>`;
}

function openEvent() {
  run.pending = { event: pick(EVENTS), result: null };
  run.screen = 'event'; save(); render();
}
function eventHTML() {
  const { event, result } = run.pending;
  return `<div class="panel">
    <div class="event-art">${event.art}</div>
    <h2>${esc(event.title)}</h2>
    <p>${esc(event.text)}</p>
    ${result ? `<p><b>${esc(result)}</b></p>
      <button class="btn" data-action="leave">Continue 🗺️</button>`
    : `<div class="choice-list">${event.choices.map((c, i) =>
        `<button class="choice" data-action="event-choice" data-arg="${i}">
          <span>${esc(c.label)}</span><span class="hint">${esc(c.hint)}</span></button>`).join('')}
      </div>`}
  </div>`;
}
function resolveEvent(choiceIdx) {
  const { event } = run.pending;
  let result = 'Nothing happens. The tide moves on.';
  const upgradeRandom = () => {
    const pool = run.deck.filter(c => !c.up);
    if (!pool.length) return 'Every card is already upgraded.';
    const c = pick(pool); c.up = true;
    return `Upgraded ${CARD_BY_ID[c.id].name} → ${CARD_BY_ID[c.id].name}+!`;
  };
  switch (event.id + ':' + choiceIdx) {
    case 'shrine:0':
      if (run.gold >= 40) { run.gold -= 40; result = gainRelic(randomRelic()); }
      else result = 'You cannot afford the offering. The shrine stays silent.';
      break;
    case 'shrine:1': run.hp = Math.max(1, run.hp - 8); result = 'The shrine drinks deep. ' + upgradeRandom(); break;
    case 'wreck:0': gainGold(70); run.hp = Math.max(1, run.hp - 6);
      result = 'You surface with 70 gold and a nasty scrape (−6 HP).'; sfx.coin(); break;
    case 'wreck:1': { const c = randomCardInst(0.1); run.deck.push(c);
      result = `Found a card: ${CARD_BY_ID[c.id].name}.`; break; }
    case 'wreck:2': heal(6); result = 'You rest in the shallows. Healed 6 HP.'; break;
    case 'witch:0': {
      const idx = ri(0, run.deck.length - 1);
      const gone = run.deck.splice(idx, 1)[0];
      const rare = { id: pick(CARD_POOL.filter(c => c.rarity === 'rare')).id, up: false };
      run.deck.push(rare);
      result = `Traded ${CARD_BY_ID[gone.id].name} for ${CARD_BY_ID[rare.id].name}.`; break; }
    case 'witch:1':
      if (run.gold >= 50) { run.gold -= 50; heal(18); result = 'The tonic tastes of mint and lightning. Healed 18 HP.'; }
      else result = 'Not enough gold. She shrugs with all of her arms.';
      break;
    case 'pool:0': heal(14); result = 'Cool, sweet, faintly musical. Healed 14 HP.'; break;
    case 'pool:1': result = upgradeRandom(); break;
    case 'pool:2': gainGold(35); result = 'Coins scatter from the broken reflection: +35 gold.'; sfx.coin(); break;
    case 'gambler:0':
      if (run.gold < 30) result = 'You cannot cover the bet.';
      else if (rand() < 0.5) { gainGold(45); result = 'You win! The gambler pays 75 gold (net +45).'; sfx.coin(); }
      else { run.gold -= 30; result = 'You lose 30 gold. He was never going to lose, was he?'; }
      break;
    case 'gambler:1': { const c = randomCardInst(0.05); run.deck.push(c);
      result = `You memorize his shuffle and pocket a card: ${CARD_BY_ID[c.id].name}.`; break; }
    case 'forge:0': result = upgradeRandom(); break;
    case 'forge:1': run.maxHp += 6; heal(6); result = 'New armor, fitted underwater. +6 Max HP.'; break;
    case 'forge:2': gainGold(45); result = 'The forge sighs out a handful of coins: +45 gold.'; sfx.coin(); break;
  }
  run.pending.result = result;
  save(); render();
}

function openTreasure() {
  run.pending = { relic: randomRelic(), gold: ri(25, 45), taken: false };
  run.screen = 'treasure'; save(); render();
}
function treasureHTML() {
  const p = run.pending;
  return `<div class="panel">
    <div class="event-art">${p.taken ? '🧰' : '✨🧰✨'}</div>
    <h2>Treasure!</h2>
    ${p.taken ? `<p>Claimed 🪙 ${p.gold} gold${p.relic ? ` and ${p.relic.icon} <b>${esc(p.relic.name)}</b> — ${esc(p.relic.text)}` : ''}.</p>
      <button class="btn" data-action="leave">Continue 🗺️</button>`
    : `<p>A barnacle-crusted chest, humming faintly with stored stormlight.</p>
      <button class="btn" data-action="treasure-open">Open the chest 🔓</button>`}
  </div>`;
}

function endHTML(won) {
  const s = run.stats;
  return `<div class="panel">
    <div class="victory-emoji">${won ? '🔔' : '🌊'}</div>
    <h2>${won ? 'The Bell Rings Again!' : 'The Sea Claims Another Binder'}</h2>
    <p>${won
      ? 'You bound the Archivist\u2019s final storm, climbed past the last drowned stair, and rang the bell that guides lost ships home. Dawn, at last.'
      : `Your lantern gutters out in ${esc(ACT_NAMES[run.act - 1])}. The tide keeps your cards — for now.`}</p>
    <div class="stats-grid">
      <div><b>${s.floors}</b>Floors climbed</div>
      <div><b>${s.battles}</b>Battles fought</div>
      <div><b>${s.elites}</b>Elites faced</div>
      <div><b>${s.cardsPlayed}</b>Cards played</div>
      <div><b>${s.damageDealt}</b>Damage dealt</div>
      <div><b>🪙 ${s.goldEarned}</b>Gold earned</div>
      <div><b>${run.deck.length}</b>Final deck size</div>
      <div><b>${run.relics.length}</b>Relics held</div>
    </div>
    <p class="small">Seed: ${esc(run.seed)}</p>
    <button class="btn" data-action="new-run">🌊 New Run</button>
    <button class="btn ghost" data-action="to-title">Title Screen</button>
  </div>`;
}

/* Deck viewer + generic card picker (upgrade / removal) share one modal. */
let modalPick = null;  // callback(deckIndex) or null for read-only
function openDeckModal(title, pickable, onPick) {
  modalPick = onPick || null;
  const counts = {};
  run.deck.forEach(c => { counts[CARD_BY_ID[c.id].type] = (counts[CARD_BY_ID[c.id].type] || 0) + 1; });
  $('#modal-root').innerHTML = `<div class="modal-back" data-action="close-modal">
    <div class="panel modal" role="dialog" aria-label="${esc(title)}">
      <h2>${esc(title)}</h2>
      <p class="small">${run.deck.length} cards · ${Object.entries(counts).map(([k, v]) => `${v} ${k}`).join(' · ')}
      ${pickable ? '· click a card to choose it' : ''}</p>
      <div class="deck-grid">${run.deck.map((inst, i) =>
        cardHTML(inst, { attrs: pickable ? `data-action="modal-pick" data-arg="${i}"` : 'disabled' })).join('')}</div>
      <button class="btn ghost" data-action="close-modal">Close (Esc)</button>
    </div></div>`;
}
function closeModal() { $('#modal-root').innerHTML = ''; modalPick = null; }

/* ---------------- 7. Input: actions, mouse, keyboard, boot ---------------- */
function backToMap() {
  run.screen = 'map'; run.pending = null; save(); render();
}
const ACTIONS = {
  'new-run': () => {
    const seedEl = $('#seed-input');
    clearSave(); closeModal();
    newRun(seedEl && seedEl.value ? seedEl.value : null);
    render(); toast('🌊 A new tide rises. Choose your first step!');
  },
  'continue': () => {
    const saved = loadSave();
    if (saved) { run = saved; ui = { selected: -1, target: 0, busy: false }; render(); }
  },
  'to-title': () => { run.screen = 'title'; render(); },
  'node': arg => { const [r, c] = arg.split(':').map(Number); enterNode(r, c); },
  'end-turn': () => endTurn(),
  'leave': () => backToMap(),
  'reward-card': arg => {
    const inst = run.pending.cards[Number(arg)];
    run.deck.push(inst); run.pending.picked = true; sfx.card();
    toast(`Added ${CARD_BY_ID[inst.id].name} to your deck 🂠`);
    save(); render();
  },
  'reward-skip': () => { run.pending.picked = true; save(); render(); },
  'reward-relic': () => {
    toast(gainRelic(run.pending.relic));
    run.pending.relicTaken = true; sfx.coin(); save(); render();
  },
  'reward-continue': () => {
    if (run.pending.relic && !run.pending.relicTaken) gainRelic(run.pending.relic);
    if (run.pending.kind === 'boss') {
      run.act++; run.map = generateMap(run.act);
      run.pos = { row: -1, col: -1 }; run.visited = [];
      heal(Math.round(run.maxHp * 0.35));
      toast(`⬆️ ${ACT_NAMES[run.act - 1]} — healed 35%`);
    }
    backToMap();
  },
  'shop-card': arg => {
    const item = run.pending.cards[Number(arg)];
    if (item.sold || run.gold < item.price) return;
    run.gold -= item.price; item.sold = true;
    run.deck.push(item.inst); sfx.coin();
    toast(`Bought ${CARD_BY_ID[item.inst.id].name} 🂠`);
    save(); render();
  },
  'shop-relic': () => {
    const p = run.pending;
    if (run.gold < p.relicPrice || p.relicSold) return;
    run.gold -= p.relicPrice; p.relicSold = true;
    toast(gainRelic(p.relic)); sfx.coin(); save(); render();
  },
  'shop-remove': () => {
    openDeckModal('✂️ Remove a card', true, idx => {
      const p = run.pending;
      if (run.gold < p.removePrice) return;
      run.gold -= p.removePrice; p.removed = true;
      const gone = run.deck.splice(idx, 1)[0];
      toast(`Removed ${CARD_BY_ID[gone.id].name} from your deck`);
      closeModal(); save(); render();
    });
  },
  'rest-heal': () => {
    const amt = Math.round(run.maxHp * 0.35 * (hasRelic('hammock') ? 1.5 : 1));
    heal(amt); toast(`🛌 Rested. Healed ${Math.min(amt, run.maxHp)} HP`);
    backToMap();
  },
  'rest-upgrade': () => {
    openDeckModal('🔨 Upgrade a card', true, idx => {
      if (run.deck[idx].up) { toast('That card is already upgraded'); return; }
      run.deck[idx].up = true;
      toast(`🔨 Upgraded ${CARD_BY_ID[run.deck[idx].id].name}+!`);
      closeModal(); backToMap();
    });
  },
  'event-choice': arg => resolveEvent(Number(arg)),
  'treasure-open': () => {
    const p = run.pending;
    gainGold(p.gold);
    if (p.relic) gainRelic(p.relic);
    p.taken = true; sfx.coin(); save(); render();
  },
  'modal-pick': arg => { if (modalPick) modalPick(Number(arg)); },
  'close-modal': (arg, el, ev) => {
    if (ev && ev.target.closest('.modal') && !ev.target.closest('[data-action="close-modal"].btn,button[data-action="close-modal"]')) return;
    closeModal();
  },
};

document.addEventListener('click', ev => {
  const enemyEl = ev.target.closest('[data-enemy]');
  const handEl = ev.target.closest('[data-hand]');
  const actionEl = ev.target.closest('[data-action]');

  if (handEl && run && run.screen === 'battle' && !ui.busy) {
    const idx = Number(handEl.dataset.hand);
    const inst = run.battle.hand[idx];
    if (!inst) return;
    if (cardCost(inst) > run.battle.energy) { toast('Not enough Energy ⚡'); return; }
    if (cardNeedsTarget(inst) && aliveEnemies().length > 1 && ui.selected !== idx) {
      ui.selected = idx;  // first click arms the card; click an enemy to strike
      if (!aliveEnemies().includes(run.battle.enemies[ui.target]))
        ui.target = run.battle.enemies.indexOf(aliveEnemies()[0]);
      render();
    } else {
      playCard(idx, ui.target);
    }
    return;
  }
  if (enemyEl && run && run.screen === 'battle' && !ui.busy) {
    const idx = Number(enemyEl.dataset.enemy);
    if (run.battle.enemies[idx].hp <= 0) return;
    ui.target = idx;
    if (ui.selected >= 0) playCard(ui.selected, idx);
    else render();
    return;
  }
  if (actionEl && !actionEl.disabled) {
    const fn = ACTIONS[actionEl.dataset.action];
    if (fn) fn(actionEl.dataset.arg, actionEl, ev);
  }
});

$('#btn-deck').addEventListener('click', () => { if (run) openDeckModal('🂠 Your Deck', false); });
$('#btn-sound').addEventListener('click', () => {
  muted = !muted; renderHud(); toast(muted ? '🔇 Sound off' : '🔊 Sound on');
});
$('#btn-menu').addEventListener('click', () => {
  if (!run) return;
  $('#modal-root').innerHTML = `<div class="modal-back"><div class="panel modal">
    <h2>Abandon this run?</h2>
    <p>Your progress in this run will be lost. The sea is patient; it can wait for the next binder.</p>
    <button class="btn danger" id="confirm-abandon">Abandon run</button>
    <button class="btn ghost" data-action="close-modal">Keep climbing</button>
  </div></div>`;
  $('#confirm-abandon').addEventListener('click', () => {
    clearSave(); closeModal(); run.screen = 'title'; render();
  });
});

document.addEventListener('keydown', ev => {
  if (ev.key === 'Escape') { closeModal(); ui.selected = -1; if (run) render(); return; }
  if (!run || run.screen === 'title') return;
  const key = ev.key.toLowerCase();
  if (key === 'm') { muted = !muted; renderHud(); return; }
  if (key === 'd') { openDeckModal('🂠 Your Deck', false); return; }
  if (run.screen !== 'battle' || ui.busy) return;
  if (key === 'e') { endTurn(); return; }
  if (/^[1-9]$/.test(key)) {
    const idx = Number(key) - 1;
    const inst = run.battle.hand[idx];
    if (!inst) return;
    if (cardCost(inst) > run.battle.energy) { toast('Not enough Energy ⚡'); return; }
    if (cardNeedsTarget(inst) && aliveEnemies().length > 1) { ui.selected = idx; render(); }
    else playCard(idx, ui.target);
    return;
  }
  if (key === 'arrowleft' || key === 'arrowright') {
    const alive = aliveEnemies();
    if (!alive.length) return;
    const cur = alive.indexOf(run.battle.enemies[ui.target]);
    const next = alive[(cur + (key === 'arrowright' ? 1 : alive.length - 1)) % alive.length];
    ui.target = run.battle.enemies.indexOf(next);
    render(); ev.preventDefault();
    return;
  }
  if (key === 'enter' && ui.selected >= 0) playCard(ui.selected, ui.target);
});

/* Ambient drifting motes in the backdrop. */
(function makeMotes() {
  const wrap = $('#motes');
  for (let i = 0; i < 26; i++) {
    const m = document.createElement('div');
    m.className = 'mote';
    const size = 3 + Math.random() * 7;
    m.style.cssText = `left:${Math.random() * 100}%;top:${35 + Math.random() * 65}%;
      width:${size}px;height:${size}px;animation-duration:${7 + Math.random() * 9}s;
      animation-delay:-${Math.random() * 8}s`;
    wrap.appendChild(m);
  }
})();

/* Boot to the title screen (Continue appears when a save exists). */
run = { version: 1, screen: 'title', seed: '', rng: 1, hp: 0, maxHp: 1, gold: 0, act: 1,
        deck: [], relics: [], map: [], pos: { row: -1, col: -1 }, visited: [],
        battle: null, pending: null,
        stats: { battles: 0, elites: 0, cardsPlayed: 0, damageDealt: 0, goldEarned: 0, floors: 0 } };
render();
