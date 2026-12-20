// THE ROOK!!! — JS web port. Mod scripts rewritten in JavaScript (Three.js runtime).
// Coordinates are Unity-space with X mirrored (the exporter mirrors X so Three.js can use a right-handed world).
(() => {
'use strict';
const $ = id => document.getElementById(id);
const glc = $('gl'), hudc = $('hud'), H = hudc.getContext('2d');
const renderer = new THREE.WebGLRenderer({ canvas: glc, antialias: false });
renderer.setPixelRatio(1);
const scene = new THREE.Scene();
scene.background = new THREE.Color(0x101018);
const camera = new THREE.PerspectiveCamera(60, 1, 0.1, 700);
function resize() {
  const w = innerWidth, h = innerHeight;
  renderer.setSize(w, h, false); hudc.width = w; hudc.height = h;
  camera.aspect = w / h; camera.updateProjectionMatrix();
}
addEventListener('resize', resize); resize();

// ---------------------------------------------------------------- audio
const AU = {};
function aud(name) { if (!AU[name]) { AU[name] = new Audio('au/' + name + '.ogg'); AU[name].preload = 'auto'; } return AU[name]; }
function snd(name, vol = 1) { try { const a = aud(name).cloneNode(); a.volume = Math.min(1, vol); a.play().catch(() => {}); return a; } catch (e) {} }
const music = {};
function mus(name, vol = 0.6) { if (!music[name]) { const a = new Audio('au/' + name + '.ogg'); a.loop = true; a.volume = vol; music[name] = a; } return music[name]; }
function musPlay(name, vol) { const a = mus(name, vol); a.volume = vol ?? a.volume; a.play().catch(() => {}); }
function musStop(name) { const a = music[name]; if (a) { a.pause(); a.currentTime = 0; } }

// ---------------------------------------------------------------- state
const G = {
  state: 'loading', t: 0, notebooks: 0, elo: 1500, walkT: 0, popT: 0, spoop: false, finale: false,
  item: [0, 0, 0], sel: 0, msg: '', msgT: 0, rookHp: 20, bossTime: false, hp: 10, iframes: 0, flashT: 0,
  stamina: 100, maxStamina: 100, anger: 0, speedMul: 1,
};
const P = { x: 0, z: 0, yaw: 0, y: 4, vx: 0, vz: 0 };
const keys = {};
let locked = false;

const ITEM_NAMES = ['', 'Energy flavored Zesty Bar', 'Yellow Door Lock', "Principal's Keys", 'ROOKSODA', 'Quarter',
  'Baldi Anti Hearing and Disorienting Tape', 'Alarm Clock', 'WD-NoSquee (Door Type)', 'Safety Scissors', "Big Ol' Boots", 'Teleportation Teleporter'];
const PICKUP_ITEM = { Pickup_EnergyFlavoredZestyBar: 1, Pickup_YellowDoorLock: 2, Pickup_Key: 3, Pickup_BSODA: 4, Pickup_Quarter: 5,
  Pickup_Tape: 6, Pickup_AlarmClock: 7, 'Pickup_WD-3D': 8, Pickup_SafetyScissors: 9, Pickup_BigBoots: 10, Pickup_Teleporter: 11 };
const ICON_SPRITE = { 1: 'EnergyFlavoredZestyBar', 2: 'YellowDoorLock', 3: 'Key', 4: 'BSODA', 5: 'Quarter', 6: 'Tape', 7: 'AlarmClockItem',
  8: 'wd_nosquee', 9: 'SafetyScissors', 10: 'BootsIcon', 11: 'Mirror' };
const RANKS = [[3200, '!!!ULTRAROOK!!!', '#ffdd00'], [2800, 'SSSIGMAFINALBOSS', '#4466ff'], [2500, 'SSUPERCOOL', '#00aaff'], [2250, 'SLOPMASTER', '#00ffff'],
  [2000, 'ALPHAMALE', '#00ff00'], [1750, 'BOGOSBINTED', '#88ff00'], [1400, 'COOKING', '#ffff00'], [1100, 'DISSAPOINTMENT', '#ff8800'],
  [750, 'FARTFROMASS', '#ff0000'], [0, 'GENUINELYHOW', '#999999']];

function say(m, t = 2.5) { G.msg = m; G.msgT = t; }
function addElo(v) { G.elo += v; if (G.elo < 100) G.elo = 100; G.eloPop = (v >= 0 ? '+' : '') + v; G.eloPopT = 1.2; }

// ---------------------------------------------------------------- loading
const UI = {};
for (const [k, f] of Object.entries({ title: 'theROOKtitlescreen', logo: 'Ufentitled', start: 'Start_Selected', options: 'Options', credits: 'Credits', how: 'How', slots: 'ItemSlots' })) { const im = new Image(); im.src = 'ui/' + f + '.png?v=20261220c'; UI[k] = im; }
try { document.fonts.load("20px BBFont"); } catch (e) {}
const uiOK = k => UI[k] && UI[k].complete && UI[k].naturalWidth > 0;
const texLoader = new THREE.TextureLoader();
const VQ = '?v=20261220b';   // cache-buster so Safari never mixes old and new files
let loadDone = 0, loadTotal = 0;
function loadTex(url, flipY) {
  loadTotal++;
  return new Promise(res => {
    const t = texLoader.load(url + VQ, () => { loadDone++; res(t); }, undefined, () => { loadDone++; res(null); });
    t.flipY = flipY; t.wrapS = t.wrapT = THREE.RepeatWrapping; t.magFilter = THREE.NearestFilter; t.minFilter = THREE.LinearMipmapLinearFilter;
  });
}
let SC, grid, GR, spriteFile = {}, spriteTex = {};
const world = { billboards: [], bobbers: [], notebooks: [], pickups: [], wander: [], exits: [], machines: [] };
let baldi, boss;

async function init() {
  const [sc, gridMeta] = await Promise.all([fetch('scene/scene.json' + VQ).then(r => r.json()), fetch('scene/grid.json' + VQ).then(r => r.json())]);
  SC = sc; GR = gridMeta;
  const [geoBuf, gridBuf] = await Promise.all([fetch('scene/geo.bin' + VQ).then(r => r.arrayBuffer()), fetch('scene/grid.bin' + VQ).then(r => r.arrayBuffer())]);
  grid = new Uint8Array(gridBuf);
  // materials
  const texs = await Promise.all(Array.from({ length: SC.ntex }, (_, i) => loadTex('scene/tex/' + i + '.png', false)));
  const mats = SC.materials.map(m => {
    const mat = new THREE.MeshBasicMaterial({
      map: m.tex != null ? texs[m.tex] : null, color: new THREE.Color(m.color[0], m.color[1], m.color[2]),
      side: THREE.DoubleSide, transparent: m.alpha, alphaTest: m.alpha ? 0.4 : 0,
    });
    return mat;
  });
  for (const g of SC.geo) {
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(new Float32Array(geoBuf, g.off, g.nv * 3), 3));
    geo.setAttribute('uv', new THREE.BufferAttribute(new Float32Array(geoBuf, g.off + g.nv * 12, g.nv * 2), 2));
    geo.setIndex(new THREE.BufferAttribute(new Uint32Array(geoBuf, g.off + g.nv * 20, g.ni), 1));
    geo.computeBoundingSphere();
    const mesh = new THREE.Mesh(geo, mats[g.mat]); mesh.frustumCulled = false; scene.add(mesh);
  }
  // sprite file index
  for (const [k, u] of Object.entries(SC.extraSprites || {})) spriteFile[k] = u;   // the mod's own art wins
  for (const s of SC.sprites) { const n = s.sprite.split('_').slice(2).join('_'); if (!spriteFile[n]) spriteFile[n] = 'scene/tex/' + s.sprite + '.png'; }
  const extra = { rook: 'sp/THE_ROOK_.png', queen: 'sp/THE_Queen.png', baldiIdle: 'sp/theROOKwave0000.png', baldiTall: 'sp/theROOKwave0050.png',
    baldiSlap: 'sp/Baldi_Slap0024.png', Mirror: 'sp/Mirror.png', boss: 'sp/theROOKround2.png', fire: 'sp/Fire_Charge_JE2_BE2.png', slots: 'sp/ItemSlots.png' };
  const loadSprite = async (key, url) => { const t = await loadTex(url, true); spriteTex[key] = t; return t; };
  await Promise.all([...Object.entries(extra).map(([k, u]) => loadSprite(k, u)),
    ...Object.entries(spriteFile).map(([k, u]) => loadSprite(k, u))]);
  buildObjects();
  document.title = 'THE ROOK!!! | Baldi (Web Port)';
  G.state = 'title';
}

// ---------------------------------------------------------------- sprites
function makeSprite(tex, w, h, pivotX = 0.5, pivotY = 0.5, transparent = true) {
  const geo = new THREE.PlaneGeometry(w, h); geo.translate((0.5 - pivotX) * w, (0.5 - pivotY) * h, 0);
  const mat = new THREE.MeshBasicMaterial({ map: tex, transparent, alphaTest: 0.35, side: THREE.DoubleSide });
  const m = new THREE.Mesh(geo, mat); m.frustumCulled = false; scene.add(m); return m;
}
function texAspect(tex) { const i = tex.image; return i.width / i.height; }

function buildObjects() {
  const objs = SC.objects;
  const first = n => objs.find(o => o.name === n);
  const P0 = first('Player'); P.x = P0.pos[0]; P.z = P0.pos[2]; P.yaw = 0;
  // decor billboards (skip flat desk props, handled item/notebook sprites separately)
  for (const s of SC.sprites) {
    if (['ItemSprite', '_nb', 'Baldi', 'BaldiTutorSprite', 'Pencils', 'Papers', 'Notebooks'].some(k => s.go.startsWith(k))) continue;
    const key = s.sprite.split('_').slice(2).join('_'); const tex = spriteTex[key]; if (!tex) continue;
    const w = s.w / s.ppu * s.sx, h = s.h / s.ppu * s.sy;
    const m = makeSprite(tex, w, h, s.pivot[0], s.pivot[1]); m.position.set(s.pos[0], s.pos[1], s.pos[2]);
    world.billboards.push(m);
  }
  // notebooks
  const nbs = objs.filter(o => o.scripts.includes('NotebookScript'));
  for (const o of nbs) {
    const m = makeSprite(spriteTex.rook, 3.6, 3.6); m.position.set(o.pos[0], o.pos[1], o.pos[2]);
    const it = { kind: 'notebook', obj: o, mesh: m, base: o.pos[1], phase: Math.random() * 6, taken: false };
    world.notebooks.push(it); world.bobbers.push(it); world.billboards.push(m);
  }
  // pickups
  for (const o of objs) {
    if (!o.name.startsWith('Pickup_') || !o.scripts.includes('PickupScript')) continue;
    const base = o.name.replace(/ \(\d+\)$/, '');
    let key = null, sz = 1.4, type = 'item', item = 0, w = 0;
    if (PICKUP_ITEM[base]) { item = PICKUP_ITEM[base]; key = ICON_SPRITE[item]; }
    else if (base === 'Pickup_PCoin') { key = 'gooogoei'; type = 'coin'; w = 100; }
    else if (base === 'Pickup_PCoinG') { key = 'goldenoogoei'; type = 'coin'; w = 1618; }
    else if (base === 'Pickup_PCoinE') { key = 'eviloogoei'; type = 'coin'; w = -6666; }
    if (!key || !spriteTex[key]) continue;
    const tex = spriteTex[key]; const m = makeSprite(tex, 2.6 * texAspect(tex) / Math.max(1, texAspect(tex)), 2.6 / Math.max(1, 1 / texAspect(tex)));
    m.position.set(o.pos[0], o.pos[1], o.pos[2]);
    const it = { kind: 'pickup', type, item, w, mesh: m, base: o.pos[1], phase: Math.random() * 6, taken: false, x: o.pos[0], z: o.pos[2] };
    world.pickups.push(it); world.bobbers.push(it); world.billboards.push(m);
  }
  // Golden Rook (starts the boss fight) in the cafeteria
  { const m = makeSprite(spriteTex.queen, 4.2, 4.2 / texAspect(spriteTex.queen)); m.position.set(60, 4, 290);
    const it = { kind: 'pickup', type: 'golden', mesh: m, base: 4, phase: 0, taken: false, x: 60, z: 290 };
    world.pickups.push(it); world.bobbers.push(it); world.billboards.push(m); }
  world.wander = objs.filter(o => o.name.startsWith('AI_WanderPoint')).map(o => ({ x: o.pos[0], z: o.pos[2] }));
  world.exits = objs.filter(o => o.name === 'ExitTrigger').map(o => ({ x: o.pos[0], z: o.pos[2] }));
  world.gates = objs.filter(o => o.scripts.includes('EntranceScript')).map(o => ({ x: o.pos[0], z: o.pos[2] }));
  world.machines = objs.filter(o => o.name === 'BSODAMachine' || o.name === 'ZestyMachine').map(o => ({ x: o.pos[0], z: o.pos[2], kind: o.name }));
  // tutor
  const tut = makeSprite(spriteTex.baldiIdle, 8, 6); tut.position.set(-3, 5, 10); world.tutor = tut; world.billboards.push(tut);
  // Baldi (the Rook)
  const b = first('Baldi');
  const bm = makeSprite(spriteTex.rook, 7, 7 / texAspect(spriteTex.rook), 0.5, 0.2);
  bm.position.set(b.pos[0], 0, b.pos[2]); bm.visible = false; world.billboards.push(bm);
  baldi = { x: b.pos[0], z: b.pos[2], mesh: bm, field: null, fieldT: 0, tx: 0, tz: 0, stun: 0, slapT: 0, hear: null, hearT: 0, mode: 'wander', active: false };
  // boss
  const bs = makeSprite(spriteTex.boss, 24, 24 / texAspect(spriteTex.boss)); bs.position.set(65, 26, 312); bs.visible = false; world.billboards.push(bs);
  boss = { mesh: bs, attacks: [] };
}

// ---------------------------------------------------------------- grid / collision
function cellBlocked(x, z) {
  const i = Math.floor((x - GR.x0) / GR.cell), j = Math.floor((z - GR.z0) / GR.cell);
  if (i < 0 || j < 0 || i >= GR.nx || j >= GR.nz) return true;
  return grid[j * GR.nx + i] === 1;
}
function hits(x, z, r) {
  if (cellBlocked(x, z)) return true;
  for (let a = 0; a < 8; a++) { const t = a * Math.PI / 4; if (cellBlocked(x + Math.cos(t) * r, z + Math.sin(t) * r)) return true; }
  return false;
}
function moveBody(o, dx, dz, r) {
  if (!hits(o.x + dx, o.z, r)) o.x += dx;
  if (!hits(o.x, o.z + dz, r)) o.z += dz;
}
function los(ax, az, bx, bz) {
  const d = Math.hypot(bx - ax, bz - az), n = Math.ceil(d / 0.8);
  for (let i = 1; i < n; i++) { const t = i / n; if (cellBlocked(ax + (bx - ax) * t, az + (bz - az) * t)) return false; }
  return true;
}
function openGates() {
  for (const g of world.gates) for (let x = g.x - 12; x <= g.x + 12; x += 0.5) for (let z = g.z - 12; z <= g.z + 12; z += 0.5) {
    const i = Math.floor((x - GR.x0) / GR.cell), j = Math.floor((z - GR.z0) / GR.cell);
    if (i >= 0 && j >= 0 && i < GR.nx && j < GR.nz) grid[j * GR.nx + i] = 0;
  }
}
// BFS distance field from a target (4-neighbour)
function buildField(tx, tz) {
  const nx = GR.nx, nz = GR.nz; const f = new Int32Array(nx * nz).fill(-1);
  const ci = Math.floor((tx - GR.x0) / GR.cell), cj = Math.floor((tz - GR.z0) / GR.cell);
  if (ci < 0 || cj < 0 || ci >= nx || cj >= nz) return f;
  const q = new Int32Array(nx * nz); let h = 0, t = 0; f[cj * nx + ci] = 0; q[t++] = cj * nx + ci;
  while (h < t) {
    const c = q[h++], i = c % nx, j = (c / nx) | 0, d = f[c] + 1;
    if (i > 0 && f[c - 1] < 0 && !grid[c - 1]) { f[c - 1] = d; q[t++] = c - 1; }
    if (i < nx - 1 && f[c + 1] < 0 && !grid[c + 1]) { f[c + 1] = d; q[t++] = c + 1; }
    if (j > 0 && f[c - nx] < 0 && !grid[c - nx]) { f[c - nx] = d; q[t++] = c - nx; }
    if (j < nz - 1 && f[c + nx] < 0 && !grid[c + nx]) { f[c + nx] = d; q[t++] = c + nx; }
  }
  return f;
}
function stepAlong(o, f, dist) {
  const nx = GR.nx; let i = Math.floor((o.x - GR.x0) / GR.cell), j = Math.floor((o.z - GR.z0) / GR.cell);
  let moved = 0;
  while (moved < dist) {
    let best = f[j * nx + i], bi = i, bj = j;
    if (best < 0) return false;
    for (let dj = -1; dj <= 1; dj++) for (let di = -1; di <= 1; di++) {
      if (!di && !dj) continue; const a = i + di, b = j + dj; if (a < 0 || b < 0 || a >= nx || b >= GR.nz) continue;
      const v = f[b * nx + a]; if (v >= 0 && v < best && !(di && dj && (grid[j * nx + a] || grid[b * nx + i]))) { best = v; bi = a; bj = b; }
    }
    if (bi === i && bj === j) return true;
    const cx = GR.x0 + (bi + 0.5) * GR.cell, cz = GR.z0 + (bj + 0.5) * GR.cell;
    const dx = cx - o.x, dz = cz - o.z, d = Math.hypot(dx, dz);
    const s = Math.min(dist - moved, d + 0.001);
    o.x += dx / d * s; o.z += dz / d * s; moved += s;
    if (s >= d) { i = bi; j = bj; } else break;
  }
  return true;
}

// ---------------------------------------------------------------- Baldi (the Rook) AI  (BaldiScript)
function activateSpoop() {
  if (G.spoop) return; G.spoop = true;
  if (world.tutor) world.tutor.visible = false;
  baldi.active = true; baldi.mesh.visible = true; snd('mus_hang', 0.6);
  musStop('mus_School'); musStop('mus_Learn'); setTimeout(() => { if (!G.bossTime) musPlay('CHASE', 0.5); }, 3000);
  say('THE ROOK has awoken!', 3);
}
function getAngry(v) { G.anger = Math.max(0.5, G.anger + v); }
function pickWander() { const w = world.wander[(Math.random() * world.wander.length) | 0]; baldi.tx = w.x; baldi.tz = w.z; baldi.field = buildField(w.x, w.z); baldi.mode = 'wander'; }
function updateBaldi(dt) {
  if (!baldi.active) return;
  baldi.stun -= dt; baldi.hearT -= dt; baldi.fieldT -= dt;
  const dist = Math.hypot(P.x - baldi.x, P.z - baldi.z);
  const sees = los(baldi.x, baldi.z + 0, P.x, P.z) && dist < 160;
  if (baldi.hearT > 0 && baldi.hear) {
    if (baldi.mode !== 'hear') { baldi.mode = 'hear'; baldi.field = buildField(baldi.hear.x, baldi.hear.z); }
  } else if (sees) {
    if (baldi.fieldT <= 0) { baldi.field = buildField(P.x, P.z); baldi.fieldT = 0.4; baldi.mode = 'chase'; }
  } else if (baldi.mode === 'chase' || baldi.mode === 'hear' || !baldi.field) { pickWander(); }
  else if (Math.hypot(baldi.tx - baldi.x, baldi.tz - baldi.z) < 6) pickWander();
  if (baldi.stun <= 0 && baldi.field) {
    const speed = 75 * G.speedMul;
    const ok = stepAlong(baldi, baldi.field, speed * dt);
    baldi.badT = (baldi.badT || 0) - dt;
    if (!ok && baldi.badT <= 0) { pickWander(); baldi.badT = 0.6; }
    baldi.slapT -= dt; if (baldi.slapT <= 0) { baldi.slapT = 0.55; if (dist < 90) snd('BAL_Slap', Math.max(0.15, 1 - dist / 90)); }
  }
  baldi.mesh.position.set(baldi.x, 0, baldi.z);
  if (dist < 6 && baldi.stun <= 0 && G.state === 'play') gameOver('THE ROOK caught you!');
}

// ---------------------------------------------------------------- items
function collectItem(id) {
  const s = G.item.indexOf(0);
  if (s >= 0) G.item[s] = id; else G.item[G.sel] = id;
  say(ITEM_NAMES[id]);
}
function useItem() {
  const id = G.item[G.sel]; if (!id) return;
  const consume = () => { G.item[G.sel] = 0; };
  const fx = Math.sin(P.yaw), fz = Math.cos(P.yaw);
  if (id === 1) { G.stamina = G.maxStamina * 2; consume(); addElo(200); }
  else if (id === 4) {
    consume(); addElo(150); snd('soda_spray', 0.8); G.stamina = Math.max(G.stamina, G.maxStamina);
    const dx = baldi.x - P.x, dz = baldi.z - P.z, d = Math.hypot(dx, dz);
    if (d < 40 && (dx * fx + dz * fz) / (d || 1) > 0.6) { baldi.stun = 3.5; say('ROOKSODA stunned THE ROOK!'); }
  } else if (id === 5) {
    const m = world.machines.find(m => Math.hypot(m.x - P.x, m.z - P.z) < 14);
    if (m) { G.item[G.sel] = 0; collectItem(m.kind === 'BSODAMachine' ? 4 : 1); addElo(50); } else say('Use the Quarter at a machine.');
  } else if (id === 7) { consume(); baldi.hear = { x: P.x, z: P.z }; baldi.hearT = 12; baldi.mode = 'x'; snd('clocktick', 0.8); say('Alarm set! THE ROOK is distracted.'); }
  else if (id === 10) { consume(); G.speedMul = 1; G.bootT = 15; say('Big Ol\' Boots on! Hit protection for 15s.'); }
  else if (id === 11) { consume(); const w = world.wander[(Math.random() * world.wander.length) | 0]; P.x = w.x; P.z = w.z; snd('Teleport', 0.8); }
  else { say('Nothing to use that on here.'); }
}

// ---------------------------------------------------------------- notebooks (no math in the real mod: GameController.CollectNotebook)
function collectNotebook() {
  if (!G.spoop) activateSpoop();   // GameController.ActivateSpoopMode: Baldi wakes on the first notebook
  getAngry(0.5);
  G.notebooks++; addElo(125); G.popT = 1.6; snd('bell', 0.6);
  if (G.notebooks >= 7 && !G.exitsOpen) { G.exitsOpen = true; openGates(); say('7 notebooks! The exits are open.', 4); }
  if (G.notebooks >= 10 && !G.finale) { G.finale = true; snd('BAL_AllNotebooks', 0.9); say('ALL 10 NOTEBOOKS! Get out!', 5); }
}

// ---------------------------------------------------------------- Rook boss fight (GameController.AttackLoop + attack scripts)
const timers = [];
function after(t, fn) { timers.push({ t, fn }); }
function startBoss() {
  if (G.bossTime) return; G.bossTime = true; G.flashT = 1; G.hp = 10; G.rookHp = 20; boss.mesh.visible = true;
  scene.background = new THREE.Color(0x9fc8ff); addElo(1000000); say('RAWWW!! THE ROOKALDI BOSS FIGHT', 4);
  musStop('CHASE'); musStop('mus_School'); musPlay('Planning_of_Positioning_-_Rook', 0.6);
  const loop = () => {
    const w = () => 2 - G.rookHp * 0.08;
    const seq = [[w, 'ras'], [w, 'mpas'], [w, 'ras'], [w, 'ras'], [() => 2, 'sdr'], [w, 'mpas'], [w, 'ras']];
    let acc = 0;
    for (const [dt, k] of seq) { acc += dt(); after(acc, () => { if (G.state !== 'play' || !G.bossTime) return; ({ ras: rookAttack, mpas: pipeAttack, sdr: spawnDamageRook })[k](); }); }
    after(acc + 0.01, loop);
  };
  loop();
}
const ARENA = { x0: 30, x1: 100, z0: 250, z1: 320 };
function rookAttack() {
  // RookAttackScript: a beam spawned from the boss at a random angle, telegraphed then lethal
  const ang = Math.random() * Math.PI * 2; const cx = 65, cz = 285;
  const m = new THREE.Mesh(new THREE.PlaneGeometry(7, 160), new THREE.MeshBasicMaterial({ color: 0xff2020, transparent: true, opacity: 0.35, side: THREE.DoubleSide }));
  m.rotation.x = -Math.PI / 2; m.position.set(cx, 0.3, cz);
  const g = new THREE.Group(); g.add(m); g.position.set(0, 0, 0); m.position.set(0, 0.3, 80); const holder = new THREE.Group(); holder.position.set(cx, 0, cz); holder.rotation.y = ang; holder.add(m); scene.add(holder);
  snd('Bang', 0.3);
  const a = { kind: 'beam', ang, cx, cz, t: 0, hit: false, mesh: m, holder };
  boss.attacks.push(a);
}
function pipeAttack() {
  for (let i = 0; i < 3; i++) {
    const x = ARENA.x0 + Math.random() * (ARENA.x1 - ARENA.x0), z = ARENA.z0 + Math.random() * (ARENA.z1 - ARENA.z0);
    const m = new THREE.Mesh(new THREE.CircleGeometry(6, 24), new THREE.MeshBasicMaterial({ color: 0xffaa00, transparent: true, opacity: 0.4, side: THREE.DoubleSide }));
    m.rotation.x = -Math.PI / 2; m.position.set(x, 0.35, z); scene.add(m);
    boss.attacks.push({ kind: 'pipe', x, z, t: 0, hit: false, mesh: m });
  }
  snd('Bang', 0.25);
}
function spawnDamageRook() {
  const x = ARENA.x0 + 8 + Math.random() * (ARENA.x1 - ARENA.x0 - 16), z = ARENA.z0 + 8 + Math.random() * (ARENA.z1 - ARENA.z0 - 16);
  const m = makeSprite(spriteTex.rook, 3.2, 3.2 / texAspect(spriteTex.rook)); m.position.set(x, 4, z);
  const it = { kind: 'pickup', type: 'dmg', mesh: m, base: 4, phase: Math.random() * 6, taken: false, x, z };
  world.pickups.push(it); world.bobbers.push(it); world.billboards.push(m);
}
function hurt(n, why) {
  if (G.iframes > 0 || G.bootT > 0) return; G.hp -= n; G.iframes = 1.5; G.flashT = 0.4; snd('BAL_Screech', 0.35);
  if (G.hp <= 0) gameOver(why || 'You were crushed by THE ROOK!');
}
function updateBoss(dt) {
  for (let i = timers.length - 1; i >= 0; i--) { timers[i].t -= dt; if (timers[i].t <= 0) { const f = timers[i].fn; timers.splice(i, 1); f(); } }
  if (!G.bossTime) return;
  boss.mesh.position.y = 26 + Math.sin(G.t * 1.2) * 2;
  for (let i = boss.attacks.length - 1; i >= 0; i--) {
    const a = boss.attacks[i]; a.t += dt;
    if (a.kind === 'beam') {
      a.mesh.material.opacity = a.t < 1 ? 0.25 + 0.15 * Math.sin(a.t * 30) : 0.9;
      if (a.t >= 1 && a.t < 1.6 && !a.hit) {
        const dx = P.x - a.cx, dz = P.z - a.cz; const fx = Math.sin(a.ang), fz = Math.cos(a.ang);
        const along = dx * fx + dz * fz, side = Math.abs(dx * fz - dz * fx);
        if (along > 0 && along < 160 && side < 4) { a.hit = true; hurt(1, 'THE ROOK beamed you!'); }
      }
      if (a.t >= 2) { scene.remove(a.holder); boss.attacks.splice(i, 1); }
    } else if (a.kind === 'pipe') {
      a.mesh.material.opacity = a.t < 1 ? 0.25 : 0.85; a.mesh.material.color.set(a.t < 1 ? 0xffaa00 : 0xff0000);
      if (a.t >= 1 && a.t < 1.5 && !a.hit && Math.hypot(P.x - a.x, P.z - a.z) < 6.5) { a.hit = true; hurt(1, 'A metal pipe crushed you!'); }
      if (a.t >= 2) { scene.remove(a.mesh); boss.attacks.splice(i, 1); }
    }
  }
}

// ---------------------------------------------------------------- interaction
function interact() {
  const fx = Math.sin(P.yaw), fz = Math.cos(P.yaw);
  let best = null, bd = 1e9;
  const consider = (it, x, z, r) => {
    if (it.taken) return; const dx = x - P.x, dz = z - P.z, d = Math.hypot(dx, dz);
    if (d > r) return; const dot = (dx * fx + dz * fz) / (d || 1); if (dot < 0.8 && d > 3) return;
    if (d < bd) { bd = d; best = it; }
  };
  for (const n of world.notebooks) consider(n, n.obj.pos[0], n.obj.pos[2], 12);
  for (const p of world.pickups) consider(p, p.x, p.z, 12);
  if (!best) return;
  best.taken = true; best.mesh.visible = false;
  if (best.kind === 'notebook') { collectNotebook(); best.taken = true; best.mesh.visible = false; const ix = world.bobbers.indexOf(best); if (ix >= 0) world.bobbers.splice(ix, 1); return; }
  if (best.type === 'item') collectItem(best.item);
  else if (best.type === 'coin') { addElo(best.w); say(best.w > 0 ? 'ROOK COIN' : 'EVIL COIN: elo lost!'); snd('Teleport', 0.3); }
  else if (best.type === 'golden') startBoss();
  else if (best.type === 'dmg') { G.rookHp--; G.flashT = 0.3; snd('Bang', 0.5); say('Hit! Rookaldi ' + G.rookHp + '/20'); if (G.rookHp <= 0) win('You defeated THE ROOKALDI!'); }
  const idx = world.bobbers.indexOf(best); if (idx >= 0) world.bobbers.splice(idx, 1);
}

// ---------------------------------------------------------------- end states
function gameOver(msg) { if (G.state === 'over') return; G.state = 'over'; G.endMsg = msg; document.exitPointerLock?.(); Object.values(music).forEach(a => a.pause()); snd('BAL_Screech', 0.7); }
function win(msg) { if (G.state === 'over' || G.state === 'win') return; G.state = 'win'; G.endMsg = msg; document.exitPointerLock?.(); Object.values(music).forEach(a => a.pause()); snd('BAL_Praise5', 0.9); }

// ---------------------------------------------------------------- player update (PlayerScript)
function updatePlayer(dt) {
  G.iframes -= dt; if (G.bootT > 0) G.bootT -= dt;
  const fx = Math.sin(P.yaw), fz = Math.cos(P.yaw), rx = -Math.cos(P.yaw), rz = Math.sin(P.yaw);
  let mx = 0, mz = 0;
  if (keys['KeyW'] || keys['ArrowUp']) { mx += fx; mz += fz; } if (keys['KeyS'] || keys['ArrowDown']) { mx -= fx; mz -= fz; }
  if (keys['KeyD']) { mx += rx; mz += rz; } if (keys['KeyA']) { mx -= rx; mz -= rz; }
  if (keys['ArrowLeft']) P.yaw += 2.4 * dt; if (keys['ArrowRight']) P.yaw -= 2.4 * dt;
  const l = Math.hypot(mx, mz); if (l > 0) { mx /= l; mz /= l; }
  const runKey = keys['ShiftLeft'] || keys['ShiftRight'];
  const wantRun = runKey && G.stamina > 0 && l > 0;
  const speed = wantRun ? 70 : 30;
  if (wantRun) G.stamina -= 10 * dt;
  else if (G.stamina < G.maxStamina) G.stamina += 10 * dt;
  if (G.stamina < 0 && G.stamina > -5) G.stamina = -5;
  if (l > 0) G.walkT += dt * (wantRun ? 2.2 : 1);
  const steps = Math.max(1, Math.ceil(speed * dt / 0.7));
  for (let k = 0; k < steps; k++) moveBody(P, mx * speed * dt / steps, mz * speed * dt / steps, 1.0);
  // exits
  if (G.notebooks >= 7) for (const e of world.exits) if (Math.hypot(e.x - P.x, e.z - P.z) < 9) win('You escaped THE ROOK!');
  // elo decay
  if (G.elo > 100) G.elo = Math.max(100, G.elo - dt * (G.spoop ? 14 : 14 / 15)); else G.elo = 100;
  if (G.popT > 0) G.popT -= dt; if (G.msgT > 0) G.msgT -= dt; if (G.eloPopT > 0) G.eloPopT -= dt; if (G.flashT > 0) G.flashT -= dt;
}

// ---------------------------------------------------------------- rainbow + bob (every collectible)
const tmpC = new THREE.Color();
function updateCollectibles() {
  const t = G.t;
  for (const b of world.bobbers) {
    if (b.taken) continue;
    // smooth rainbow: hue sweeps the full wheel continuously, per-item phase offset
    tmpC.setHSL(((t * 0.22) + b.phase / 6.2832) % 1, 1, 0.62);
    b.mesh.material.color.copy(tmpC);
    // smooth up/down bob
    b.mesh.position.y = b.base + 1.1 + Math.sin(t * 2.2 + b.phase) * 0.9;
  }
}
function updateBillboards() {
  for (const m of world.billboards) m.rotation.y = Math.atan2(camera.position.x - m.position.x, camera.position.z - m.position.z);
}

// ---------------------------------------------------------------- HUD
function drawHUD() {
  const w = hudc.width, h = hudc.height; H.clearRect(0, 0, w, h);
  const S = Math.max(1, Math.min(w / 900, h / 560));
  const txt = (s, x, y, c = '#fff', sz = 20, al = 'left') => { H.font = `${Math.round(sz * S)}px BBFont, 'Comic Sans MS', cursive`; H.textAlign = al; H.fillStyle = 'rgba(0,0,0,0.85)'; H.fillText(s, x + 2, y + 2); H.fillStyle = c; H.fillText(s, x, y); };
  const center = (s, y, c, sz) => txt(s, w / 2, y, c, sz, 'center');
  H.textBaseline = 'top';
  if (G.state === 'loading') { H.fillStyle = '#000'; H.fillRect(0, 0, w, h); center(G.loadErr ? 'LOAD ERROR' : 'LOADING...', h / 2 - 40 * S, G.loadErr ? '#ff6666' : '#fff', 28); center(G.loadErr || (loadTotal ? 'textures ' + loadDone + ' / ' + loadTotal : (G.loadMsg || 'downloading map...')), h / 2 + 10 * S, '#ccc', 16); return; }
  if (G.state === 'title') {
    H.fillStyle = '#d9d9dc'; H.fillRect(0, 0, w, h);
    const g = H.createLinearGradient(0, 0, 0, h); g.addColorStop(0, 'rgba(255,255,255,0.0)'); g.addColorStop(1, 'rgba(120,120,130,0.35)'); H.fillStyle = g; H.fillRect(0, 0, w, h);
    if (uiOK('title')) { const th = Math.min(h * 0.78, w * 0.5 * (UI.title.naturalHeight / UI.title.naturalWidth)), tw = th * UI.title.naturalWidth / UI.title.naturalHeight; H.drawImage(UI.title, w - tw - 12 * S, h * 0.12, tw, th); }
    if (uiOK('logo')) { const lw = Math.min(w * 0.46, 420 * S), lh = lw * UI.logo.naturalHeight / UI.logo.naturalWidth; H.drawImage(UI.logo, 14 * S, 14 * S, lw, lh); }
    const btn = (k, y) => { if (uiOK(k)) { const bw = 210 * S, bh = bw * UI[k].naturalHeight / UI[k].naturalWidth; H.drawImage(UI[k], 20 * S, y, bw, bh); } };
    btn('start', h * 0.40); btn('options', h * 0.40 + 82 * S);
    txt('Click anywhere to start', 24 * S, h * 0.40 + 190 * S, '#222', 22);
    txt('WASD move | Shift run | E / Click interact | Right-click / F use item | 1-3 slots', 24 * S, h * 0.40 + 224 * S, '#444', 14);
    txt('All OSTs by RookTheSnakeMan', w * 0.5, h - 34 * S, '#222', 18, 'center'); return;
  }
  if (G.flashT > 0) { H.fillStyle = `rgba(255,255,255,${Math.min(1, G.flashT)})`; H.fillRect(0, 0, w, h); }
  H.fillStyle = 'rgba(255,255,255,0.8)'; H.fillRect(w / 2 - 2, h / 2 - 2, 4, 4);
  // held item in a hand (HandControllerScript)
  { const bob = Math.sin(G.walkT * 7) * 9 * S, hx = w * 0.64, hy = h - 150 * S + bob + (keys['ShiftLeft'] ? 8 * S : 0);
    H.fillStyle = '#8f8f8f'; H.strokeStyle = '#4b4b4b'; H.lineWidth = 4 * S;
    H.beginPath(); H.moveTo(hx - 50 * S, h + 10); H.quadraticCurveTo(hx - 70 * S, hy + 20 * S, hx - 36 * S, hy - 20 * S);
    H.quadraticCurveTo(hx, hy - 60 * S, hx + 44 * S, hy - 20 * S); H.quadraticCurveTo(hx + 70 * S, hy + 30 * S, hx + 50 * S, h + 10); H.closePath(); H.fill(); H.stroke();
    const held = G.item[G.sel]; if (held && spriteTex[ICON_SPRITE[held]]) { H.imageSmoothingEnabled = false; H.drawImage(spriteTex[ICON_SPRITE[held]].image, hx - 56 * S, hy - 120 * S, 112 * S, 112 * S); } }
  // notebooks (top-left)
  txt(G.notebooks + '/10', 12 * S, 8 * S, '#fff', 30);
  // item slots (top-right) using the mod's ItemSlots art
  { const sw = Math.min(260 * S, w * 0.4), sh = sw * 114 / 256, sx = w - sw - 8 * S, sy = 6 * S;
    const hx = [0.277, 0.575, 0.868], hy = [0.345, 0.386, 0.395], hs = sw * 0.17;
    for (let i = 0; i < 3; i++) { const cx = sx + hx[i] * sw, cy = sy + hy[i] * sh; H.fillStyle = i === G.sel ? '#e02020' : '#f4f4f4'; H.fillRect(cx - hs / 2, cy - hs / 2, hs, hs);
      const id = G.item[i]; if (id && spriteTex[ICON_SPRITE[id]]) { H.imageSmoothingEnabled = false; H.drawImage(spriteTex[ICON_SPRITE[id]].image, cx - hs / 2, cy - hs / 2, hs, hs); } }
    if (uiOK('slots')) H.drawImage(UI.slots, sx, sy, sw, sh);
    if (G.item[G.sel]) txt(ITEM_NAMES[G.item[G.sel]], w - 10 * S, sy + sh + 4 * S, '#fff', 20, 'right'); }
  // Baldi distance meter (BaldiDistanceMeter)
  { const d = Math.hypot(P.x - baldi.x, P.z - baldi.z).toFixed(1);
    txt('this person is', 10 * S, h * 0.58, '#fff', 13); txt(d + 'm', 10 * S, h * 0.58 + 16 * S, '#fff', 13); txt('near your', 10 * S, h * 0.58 + 32 * S, '#fff', 13); txt('house', 10 * S, h * 0.58 + 48 * S, '#fff', 13); }
  // stamina (bottom-left)
  { const sx = 10 * S, sy = h - 34 * S; H.fillStyle = '#1b1b1b'; H.fillRect(sx - 3, sy - 3, 206 * S, 26 * S);
    H.fillStyle = G.stamina > 0 ? '#e8e8e8' : '#d03030'; H.fillRect(sx, sy, Math.max(0, Math.min(200, G.stamina * 2)) * S, 20 * S); }
  // elo + rank (bottom-right)
  const rk = RANKS.find(r => G.elo >= r[0]);
  { const ex = w - 40 * S; txt(String(Math.round(G.elo)), ex - 4 * S, h - 78 * S, '#fff', 26, 'right');
    if (spriteTex.gooogoei) H.drawImage(spriteTex.gooogoei.image, ex, h - 78 * S, 28 * S, 28 * S);
    H.font = `${Math.round(34 * S)}px BBFont, 'Comic Sans MS', cursive`; H.textAlign = 'right';
    const rest = rk[1].slice(1), first = rk[1][0]; const rw = H.measureText(rest).width, fw = H.measureText(first).width, rx = w - 10 * S;
    H.fillStyle = 'rgba(0,0,0,0.85)'; H.fillText(rest, rx + 2, h - 46 * S + 2); H.fillStyle = '#fff'; H.fillText(rest, rx, h - 46 * S);
    H.fillStyle = rk[2]; H.fillText(first, rx - rw, h - 46 * S);
    if (G.eloPopT > 0) txt(G.eloPop, w - 10 * S, h - 106 * S, G.eloPop[0] === '+' ? '#7dff7d' : '#ff5a5a', 22, 'right'); }
  // notebook popup (NotebookPopup)
  if (G.popT > 0) { H.globalAlpha = Math.min(1, G.popT * 1.5); center('THE ROOK', h * 0.22, '#ffdd00', 54); H.globalAlpha = 1; }
  if (G.bossTime) {
    H.fillStyle = '#000'; H.fillRect(w / 2 - 203 * S, 48 * S, 406 * S, 26 * S);
    H.fillStyle = '#e02020'; H.fillRect(w / 2 - 200 * S, 51 * S, 400 * S * (G.rookHp / 20), 20 * S); center('ROOKALDI  ' + G.rookHp + '/20', 78 * S, '#fff', 16);
    H.fillStyle = '#000'; H.fillRect(14 * S, h - 84 * S, 170 * S, 22 * S); H.fillStyle = '#4cff4c'; H.fillRect(17 * S, h - 81 * S, 164 * S * Math.max(0, G.hp / 10), 16 * S);
    txt('HP ' + G.hp, 14 * S, h - 108 * S, '#fff', 16);
  }
  if (G.msgT > 0) center(G.msg, h * 0.74, '#fff', 24);
  if (G.state === 'paused') { H.fillStyle = 'rgba(0,0,0,0.6)'; H.fillRect(0, 0, w, h); center('PAUSED', h * 0.4, '#fff', 48); center('Click to resume', h * 0.4 + 70 * S, '#ccc', 22); }
  if (G.state === 'over') { H.fillStyle = 'rgba(120,0,0,0.85)'; H.fillRect(0, 0, w, h); center('GAME OVER', h * 0.3, '#fff', 64); center(G.endMsg || '', h * 0.3 + 80 * S, '#ffd', 24); center('Notebooks: ' + G.notebooks + '   Elo: ' + Math.round(G.elo), h * 0.3 + 120 * S, '#fff', 22); center('Click to try again', h * 0.7, '#fff', 28); }
  if (G.state === 'win') { H.fillStyle = 'rgba(0,80,0,0.85)'; H.fillRect(0, 0, w, h); center('YOU WON!', h * 0.3, '#fff', 64); center(G.endMsg || '', h * 0.3 + 80 * S, '#ffd', 24); center('Elo: ' + Math.round(G.elo) + '  (' + rk[1] + ')', h * 0.3 + 120 * S, '#fff', 22); center('Click to play again', h * 0.7, '#fff', 28); }
}

// ---------------------------------------------------------------- input
function canvasLock() { if (G.state === 'play' && !locked) glc.requestPointerLock?.(); }
addEventListener('keydown', e => {
  keys[e.code] = true;
  if (G.state === 'play') {
    if (e.code === 'KeyE') interact();
    if (e.code === 'KeyF' || e.code === 'Space') { e.preventDefault(); useItem(); }
    if (e.code === 'Digit1') G.sel = 0; if (e.code === 'Digit2') G.sel = 1; if (e.code === 'Digit3') G.sel = 2;
    if (e.code === 'Escape') G.state = 'paused';
  } else if (G.state === 'paused' && e.code === 'Escape') { G.state = 'play'; canvasLock(); }
});
addEventListener('keyup', e => { keys[e.code] = false; });
addEventListener('mousemove', e => { if (locked && G.state === 'play') P.yaw -= e.movementX * 0.0024; });
addEventListener('wheel', e => { if (G.state === 'play') G.sel = (G.sel + (e.deltaY > 0 ? 1 : 2)) % 3; });
addEventListener('contextmenu', e => e.preventDefault());
addEventListener('mousedown', e => {
  if (G.state === 'title') { G.state = 'play'; musPlay('mus_School', 0.5); canvasLock(); return; }
  if (G.state === 'over' || G.state === 'win') { location.reload(); return; }
  if (G.state === 'paused') { G.state = 'play'; canvasLock(); return; }
  if (G.state !== 'play') return;
  if (!locked) { canvasLock(); return; }
  if (e.button === 0) interact(); else if (e.button === 2) useItem();
});
document.addEventListener('pointerlockchange', () => { locked = document.pointerLockElement === glc; if (!locked && G.state === 'play') G.state = 'paused'; });

// ---------------------------------------------------------------- main loop
let last = performance.now();
function frame(now) {
  requestAnimationFrame(frame);
  const dt = Math.min(0.05, (now - last) / 1000); last = now;
  if (G.state === 'play') {
    G.t += dt; updatePlayer(dt); updateBaldi(dt); updateBoss(dt);
    // bossfight ends the Baldi chase: Baldi only roams when boss not active
    if (G.bossTime) baldi.active = false, baldi.mesh.visible = false;
  } else if (G.state !== 'loading') G.t += dt * 0.5;
  if (SC) {
    camera.position.set(P.x, P.y + 2.4, P.z); camera.lookAt(P.x + Math.sin(P.yaw), P.y + 2.4, P.z + Math.cos(P.yaw));
    updateCollectibles(); updateBillboards(); renderer.render(scene, camera);
  }
  drawHUD();
}
window.__dbg = { G, P, world, get baldi() { return baldi; }, snd, startBoss, activateSpoop };
requestAnimationFrame(frame);
init().catch(e => { console.error(e); G.state = 'loading'; G.loadErr = String(e && e.message || e); });
})();
