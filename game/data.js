/* ============================================================
   TIDEBINDER — game data
   Cards, enemies, relics and events are plain data so the rules
   engine in game.js stays small and a source outline reads well.
   Card effects use a tiny DSL interpreted by applyEffect():
     { k:'damage', v, hits?, target:'enemy'|'all'|'random' }
     { k:'block'|'draw'|'energy'|'heal'|'gold'|'strength', v }
     { k:'status', status:'poison'|'weak'|'vulnerable'|'frail', v, target }
     { k:'power', power:'ember'|'tide'|'thorn'|'focus', v }
     { k:'discardDraw', v }  { k:'loseHp', v }  { k:'exhaustHand' }
   ============================================================ */
'use strict';

const CARD_POOL = [
  // ---- Starter / common attacks ----
  { id:'lash',      name:'Salt Lash',      type:'attack', rarity:'common', cost:1, art:'wave',  hue:190,
    effects:[{k:'damage',v:8,target:'enemy'}], flavor:'The sea remembers every debt.' },
  { id:'harpoon',   name:'Glass Harpoon',  type:'attack', rarity:'common', cost:1, art:'spear', hue:200,
    effects:[{k:'damage',v:5,target:'enemy'},{k:'status',status:'vulnerable',v:1,target:'enemy'}],
    flavor:'It finds the soft seam in anything.' },
  { id:'twin',      name:'Twin Currents',  type:'attack', rarity:'common', cost:1, art:'wave',  hue:175,
    effects:[{k:'damage',v:4,hits:2,target:'enemy'}], flavor:'One tide pulls, the other pushes.' },
  { id:'splash',    name:'Breaker Splash', type:'attack', rarity:'common', cost:1, art:'drop',  hue:210,
    effects:[{k:'damage',v:4,target:'all'}], flavor:'Everyone gets wet. Everyone.' },
  { id:'sting',     name:'Jelly Sting',    type:'attack', rarity:'common', cost:1, art:'jelly', hue:320,
    effects:[{k:'damage',v:3,target:'enemy'},{k:'status',status:'poison',v:3,target:'enemy'}],
    flavor:'A polite handshake, from a jellyfish.' },
  { id:'anchor',    name:'Drop Anchor',    type:'attack', rarity:'common', cost:2, art:'anchor',hue:35,
    effects:[{k:'damage',v:13,target:'enemy'}], flavor:'Gravity, delivered personally.' },
  { id:'gust',      name:'Gull Gust',      type:'attack', rarity:'common', cost:0, art:'wind',  hue:160,
    effects:[{k:'damage',v:3,target:'enemy'}], flavor:'Free as the birds. Twice as rude.' },
  { id:'sunder',    name:'Keel Sunder',    type:'attack', rarity:'uncommon', cost:2, art:'spear', hue:15,
    effects:[{k:'damage',v:10,target:'enemy'},{k:'status',status:'weak',v:2,target:'enemy'}],
    flavor:'A ship without a keel is just firewood.' },
  { id:'mael',      name:'Maelstrom',      type:'attack', rarity:'uncommon', cost:2, art:'spiral',hue:230,
    effects:[{k:'damage',v:7,target:'all'},{k:'status',status:'weak',v:1,target:'all'}],
    flavor:'The whirlpool does not negotiate.' },
  { id:'riptide',   name:'Riptide Combo',  type:'attack', rarity:'uncommon', cost:1, art:'wave',  hue:185,
    effects:[{k:'damage',v:3,hits:3,target:'random'}], flavor:'It drags the unlucky out to sea.' },
  { id:'venom',     name:'Venom Tide',     type:'attack', rarity:'uncommon', cost:1, art:'jelly', hue:290,
    effects:[{k:'status',status:'poison',v:6,target:'enemy'}], flavor:'Bottled at the worst possible moment.' },
  { id:'cannon',    name:'Brass Cannonade',type:'attack', rarity:'rare',   cost:3, art:'burst', hue:40,
    effects:[{k:'damage',v:11,hits:2,target:'enemy'}], exhaust:true,
    flavor:'The lighthouse fires back.' },
  { id:'leviathan', name:'Leviathan Wake', type:'attack', rarity:'rare',   cost:3, art:'spiral',hue:250,
    effects:[{k:'damage',v:16,target:'all'}], exhaust:true,
    flavor:'Something enormous just swam beneath you.' },
  { id:'execution', name:'Low-Tide Verdict',type:'attack',rarity:'rare',   cost:2, art:'moon',  hue:265,
    effects:[{k:'damage',v:9,target:'enemy'},{k:'status',status:'vulnerable',v:3,target:'enemy'}],
    flavor:'The tide goes out. So do you.' },

  // ---- Skills ----
  { id:'ward',      name:'Tide Ward',      type:'skill', rarity:'common', cost:1, art:'shield',hue:195,
    effects:[{k:'block',v:7}], flavor:'Hold the line, hold the water.' },
  { id:'brace',     name:'Brace the Mast', type:'skill', rarity:'common', cost:1, art:'shield',hue:45,
    effects:[{k:'block',v:4},{k:'draw',v:1}], flavor:'One hand for the ship, one for yourself.' },
  { id:'chart',     name:'Read the Charts',type:'skill', rarity:'common', cost:1, art:'scroll',hue:50,
    effects:[{k:'draw',v:2}], flavor:'The map is wrong. Usefully wrong.' },
  { id:'fog',       name:'Fog Veil',       type:'skill', rarity:'common', cost:1, art:'cloud', hue:220,
    effects:[{k:'block',v:5},{k:'status',status:'weak',v:1,target:'all'}],
    flavor:'Hard to hit what you cannot see.' },
  { id:'surge',     name:'Lantern Surge',  type:'skill', rarity:'uncommon',cost:0, art:'lantern',hue:45,
    effects:[{k:'energy',v:1}], exhaust:true, flavor:'Burn bright, burn brief.' },
  { id:'bulwark',   name:'Reef Bulwark',   type:'skill', rarity:'uncommon',cost:2, art:'shield',hue:150,
    effects:[{k:'block',v:13}], flavor:'Coral has been winning fights for millennia.' },
  { id:'secondwind',name:'Second Wind',    type:'skill', rarity:'uncommon',cost:1, art:'wind',  hue:140,
    effects:[{k:'discardDraw',v:3}], flavor:'Throw the old plan overboard.' },
  { id:'mend',      name:'Sailor\u2019s Mend', type:'skill', rarity:'uncommon',cost:1, art:'heart', hue:340,
    effects:[{k:'heal',v:5}], exhaust:true, flavor:'Stitches, rum, and stubbornness.' },
  { id:'bait',      name:'Gilded Bait',    type:'skill', rarity:'uncommon',cost:1, art:'coin',  hue:48,
    effects:[{k:'gold',v:14},{k:'block',v:4}], exhaust:true,
    flavor:'Something shiny, something shielded.' },
  { id:'undertow',  name:'Undertow',       type:'skill', rarity:'uncommon',cost:1, art:'spiral',hue:205,
    effects:[{k:'status',status:'vulnerable',v:2,target:'all'},{k:'draw',v:1}],
    flavor:'The current decides who stands.' },
  { id:'bloodtide', name:'Blood Tide',     type:'skill', rarity:'rare',   cost:1, art:'drop',  hue:355,
    effects:[{k:'loseHp',v:3},{k:'energy',v:2},{k:'draw',v:2}], exhaust:true,
    flavor:'The sea accepts all currencies.' },
  { id:'stillwater',name:'Stillwater',     type:'skill', rarity:'rare',   cost:2, art:'moon',  hue:240,
    effects:[{k:'block',v:10},{k:'draw',v:2}], flavor:'Calm is a weapon, properly aimed.' },
  { id:'purge',     name:'Scuttle the Hold',type:'skill',rarity:'rare',   cost:1, art:'burst', hue:25,
    effects:[{k:'exhaustHand'},{k:'damage',v:5,target:'all'}],
    flavor:'Everything overboard. Everything.' },

  // ---- Powers (stay in play for the battle) ----
  { id:'emberheart',name:'Ember Heart',    type:'power', rarity:'uncommon',cost:1, art:'flame', hue:20,
    effects:[{k:'power',power:'ember',v:1}],
    flavor:'Gain 1 Strength at the start of each turn.' },
  { id:'tidewall',  name:'Tidewall Aura',  type:'power', rarity:'uncommon',cost:1, art:'shield',hue:180,
    effects:[{k:'power',power:'tide',v:4}],
    flavor:'Gain 4 Block at the start of each turn.' },
  { id:'barnacle',  name:'Barnacle Skin',  type:'power', rarity:'uncommon',cost:1, art:'shell', hue:90,
    effects:[{k:'power',power:'thorn',v:3}],
    flavor:'Attackers take 3 damage.' },
  { id:'deepfocus', name:'Deep Focus',     type:'power', rarity:'rare',   cost:2, art:'eye',   hue:275,
    effects:[{k:'power',power:'focus',v:1}],
    flavor:'Draw 1 extra card each turn.' },
  { id:'stormsong', name:'Storm Song',     type:'power', rarity:'rare',   cost:2, art:'bolt',  hue:55,
    effects:[{k:'power',power:'storm',v:3}],
    flavor:'At end of turn, deal 3 damage to a random enemy.' },
  { id:'muscle',    name:'Haul Together',  type:'power', rarity:'common', cost:1, art:'anchor',hue:30,
    effects:[{k:'strength',v:2}], flavor:'Heave! Ho! Heave! Ho!' },

  // ---- Extra commons so rewards stay varied ----
  { id:'pebble',    name:'Shore Pebbles',  type:'attack', rarity:'common', cost:0, art:'burst', hue:100,
    effects:[{k:'damage',v:2,hits:2,target:'random'}], flavor:'Small stones, big opinions.' },
  { id:'net',       name:'Fishing Net',    type:'skill', rarity:'common', cost:1, art:'net',   hue:120,
    effects:[{k:'status',status:'weak',v:2,target:'enemy'},{k:'block',v:3}],
    flavor:'Tangled enemies swing slower.' },
  { id:'flare',     name:'Signal Flare',   type:'attack', rarity:'common', cost:1, art:'flame', hue:10,
    effects:[{k:'damage',v:6,target:'enemy'},{k:'draw',v:1}],
    flavor:'Help is coming. Eventually.' },
  { id:'douse',     name:'Douse & Drench', type:'skill', rarity:'common', cost:1, art:'drop',  hue:215,
    effects:[{k:'status',status:'poison',v:2,target:'all'},{k:'block',v:4}],
    flavor:'Now everyone is soggy and sorry.' },
];
const CARD_BY_ID = Object.fromEntries(CARD_POOL.map(c => [c.id, c]));
const STARTER_DECK = ['lash','lash','lash','lash','ward','ward','ward','ward','harpoon','chart'];

/* Enemies: move patterns cycle; intents are telegraphed to the player.
   kind drives the procedural SVG portrait in game.js. */
const ENEMIES = {
  gull:      { name:'Gull Wraith',     hp:22, kind:'gull',   hue:200, moves:[
    {t:'attack',v:6},{t:'attack',v:4,hits:2},{t:'debuff',status:'weak',v:1}] },
  crab:      { name:'Barnacle Brute',  hp:32, kind:'crab',   hue:15,  moves:[
    {t:'attack',v:8},{t:'block',v:9},{t:'attack',v:11}] },
  eel:       { name:'Fog Eel',         hp:26, kind:'eel',    hue:160, moves:[
    {t:'attack',v:5,hits:2},{t:'debuff',status:'frail',v:1},{t:'attack',v:9}] },
  jelly:     { name:'Lantern Jelly',   hp:20, kind:'jelly',  hue:315, moves:[
    {t:'debuff',status:'vulnerable',v:1},{t:'attack',v:7},{t:'buff',v:2}] },
  rat:       { name:'Bilge Rat King',  hp:27, kind:'rat',    hue:80,  moves:[
    {t:'attack',v:3,hits:3},{t:'attack',v:7},{t:'block',v:6}] },
  siren:     { name:'Drowned Siren',   hp:40, kind:'siren',  hue:275, elite:true, moves:[
    {t:'debuff',status:'weak',v:2},{t:'attack',v:12},{t:'attack',v:6,hits:2},{t:'heal',v:8}] },
  golem:     { name:'Reef Golem',      hp:62, kind:'golem',  hue:130, elite:true, thorns:2, moves:[
    {t:'block',v:12},{t:'attack',v:12},{t:'buff',v:2},{t:'attack',v:9,hits:2}] },
  captain:   { name:'The Pale Captain',hp:56, kind:'captain',hue:230, elite:true, moves:[
    {t:'summon',enemy:'gull'},{t:'attack',v:10},{t:'attack',v:5,hits:3},{t:'debuff',status:'vulnerable',v:2}] },
  leviathan: { name:'Maw of the Meridian', hp:118, kind:'leviathan', hue:255, boss:true, moves:[
    {t:'attack',v:13},{t:'debuff',status:'weak',v:1},{t:'attack',v:7,hits:3},
    {t:'block',v:16},{t:'attack',v:17}] },
  stormking: { name:'The Storm King',  hp:152, kind:'stormking', hue:45, boss:true, moves:[
    {t:'attack',v:8,hits:2},{t:'summon',enemy:'jelly'},{t:'attack',v:16},
    {t:'buff',v:3},{t:'attack',v:20}] },
  archivist: { name:'The Drowned Archivist', hp:188, kind:'archivist', hue:190, boss:true, moves:[
    {t:'debuff',status:'frail',v:2},{t:'attack',v:11,hits:2},{t:'heal',v:14},
    {t:'attack',v:16},{t:'summon',enemy:'eel'},{t:'attack',v:23}] },
};
const NORMAL_POOL = ['gull','crab','eel','jelly','rat'];
const ELITE_POOL  = ['siren','golem','captain'];
const BOSSES      = ['leviathan','stormking','archivist']; // one per act

const RELICS = [
  { id:'lantern',  name:'Brass Lantern',   icon:'🏮', text:'Start each battle with 6 Block.' },
  { id:'compass',  name:'True Compass',    icon:'🧭', text:'Draw 1 extra card on the first turn of each battle.' },
  { id:'kettle',   name:'Sailor\u2019s Kettle', icon:'🫖', text:'Heal 4 HP after every battle.' },
  { id:'coinpurse',name:'Coin Purse',      icon:'👛', text:'Gain 40% more gold from battles.' },
  { id:'hook',     name:'Iron Hook',       icon:'🪝', text:'Your first attack each battle deals +6 damage.' },
  { id:'pearl',    name:'Moon Pearl',      icon:'🦪', text:'+12 Max HP, and heal 12.' },
  { id:'spyglass', name:'Spyglass',        icon:'🔭', text:'Shop prices are 25% lower.' },
  { id:'hammock',  name:'Lucky Hammock',   icon:'🛏️', text:'Rest sites heal 50% more.' },
  { id:'vial',     name:'Venom Vial',      icon:'🧪', text:'Poison you apply is increased by 2.' },
  { id:'battery',  name:'Storm Battery',   icon:'🔋', text:'Gain 1 extra Energy on the first turn of each battle.' },
  { id:'shell',    name:'Spiked Shell',    icon:'🐚', text:'Attackers take 2 damage.' },
  { id:'anchorpin',name:'Anchor Pin',      icon:'⚓', text:'Start each battle with 1 Strength.' },
];
const RELIC_BY_ID = Object.fromEntries(RELICS.map(r => [r.id, r]));

const EVENTS = [
  { id:'shrine', title:'The Salt Shrine', art:'⛩️',
    text:'A shrine of fused shells hums with trapped tide-song. Offerings of gold and blood both seem welcome here.',
    choices:[
      { label:'Offer 40 gold', hint:'Gain a random relic' },
      { label:'Offer blood', hint:'Lose 8 HP, upgrade a random card' },
      { label:'Walk away', hint:'Nothing happens' } ] },
  { id:'wreck', title:'The Gilded Wreck', art:'🚢',
    text:'A treasure galleon rests in the shallows, its hold half-flooded. Something glitters below — and something moves.',
    choices:[
      { label:'Dive for the gold', hint:'Gain 70 gold, lose 6 HP' },
      { label:'Search carefully', hint:'Gain a random card' },
      { label:'Leave it be', hint:'Heal 6 HP' } ] },
  { id:'witch', title:'The Tide Witch', art:'🧙‍♀️',
    text:'\u201CTrade you a secret for a secret, little binder.\u201D Her smile has too many teeth, but her wares are real.',
    choices:[
      { label:'Trade a card', hint:'Remove a random card, gain a rare card' },
      { label:'Buy her tonic', hint:'Pay 50 gold, heal 18 HP' },
      { label:'Decline politely', hint:'Nothing happens' } ] },
  { id:'pool', title:'Moonlit Tide Pool', art:'🌙',
    text:'The pool reflects a sky that is not this sky. Your reflection waves at you, a half-second late.',
    choices:[
      { label:'Drink deeply', hint:'Heal 14 HP' },
      { label:'Study the reflection', hint:'Upgrade a random card' },
      { label:'Shatter the surface', hint:'Gain 35 gold' } ] },
  { id:'gambler', title:'The Drowned Gambler', art:'🎲',
    text:'He deals cards from a deck that never seems to shrink. \u201COne hand, binder. Double or nothing.\u201D',
    choices:[
      { label:'Bet 30 gold', hint:'50% chance to win 75 gold' },
      { label:'Watch his hands', hint:'Gain a random card' },
      { label:'Walk away', hint:'Nothing happens' } ] },
  { id:'forge', title:'The Sunken Forge', art:'🔨',
    text:'A forge still burning beneath the waves, hammering away at nothing. It seems eager for work.',
    choices:[
      { label:'Forge a card', hint:'Upgrade a random card' },
      { label:'Forge armor', hint:'+6 Max HP' },
      { label:'Quench it', hint:'Gain 45 gold' } ] },
];
