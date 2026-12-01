import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { AmmoSystem } from '../src/weapons/AmmoSystem.js';
import { ShootingSystem } from '../src/weapons/ShootingSystem.js';
import { CollisionSystem } from '../src/systems/CollisionSystem.js';
import { Zombie } from '../src/enemies/Zombie.js';
import { ZombieAI, ZombieState } from '../src/enemies/ZombieAI.js';
import { FlowField } from '../src/enemies/FlowField.js';
import { ZombieManager } from '../src/enemies/ZombieManager.js';
import { CONFIG } from '../src/config.js';
import { WORLD, buildColliders, getLevel, LEVEL_COUNT, PLAYER_START, SAFE_ZONE } from '../src/world/levelData.js';

// Pruebas de la lógica pura del juego (sin WebGL): munición, disparos, IA de zombis, colisiones y nivel.

const model = () => {
  const g = new THREE.Group();
  g.add(new THREE.Mesh(new THREE.BoxGeometry(0.5, 1.8, 0.4), new THREE.MeshStandardMaterial()));
  return { scene: g, animations: [] };
};
const makeCollision = () => new CollisionSystem(WORLD);
const makeZombie = (x, z, type = 'walker', detect) =>
  new Zombie({ id: 1, spawn: { x, z }, typeName: type, model: model(), detect });

// ---------- RF02 munición (cargador + reserva + recarga) ----------
test('RF02: munición independiente por arma con cargador y reserva, tope máximo', () => {
  const ammo = new AmmoSystem(CONFIG.WEAPONS);
  const [rf, pt] = CONFIG.WEAPONS.map((w) => w.ammo);
  assert.equal(rf.magazine, 30); assert.equal(rf.reserveMax, 120);
  assert.equal(pt.magazine, 15); assert.equal(pt.reserveMax, 60);
  assert.equal(ammo.mag('rifle'), rf.magazine, 'cargador lleno al empezar');
  assert.equal(ammo.reserve('rifle'), rf.reserveInitial);
  assert.equal(ammo.get('pistol'), pt.magazine + pt.reserveInitial);
  const total0 = ammo.get('rifle');
  ammo.consume('rifle');
  assert.equal(ammo.get('rifle'), total0 - 1);
  assert.equal(ammo.get('pistol'), pt.magazine + pt.reserveInitial, 'la pistola no cambia');
  while (ammo.consume('pistol'));
  assert.equal(ammo.mag('pistol'), 0, 'el cargador queda vacío');
  assert.equal(ammo.consume('pistol'), false, 'no se puede disparar con el cargador vacío');
  assert.equal(ammo.get('pistol'), ammo.reserve('pistol'), 'la reserva sigue intacta');
  const room = ammo.max('rifle') - ammo.reserve('rifle');
  assert.equal(ammo.add('rifle', 9999), room, 'solo añade hasta el máximo de reserva');
  assert.equal(ammo.reserve('rifle'), 120);
  assert.equal(ammo.isFull('rifle'), true);
});

test('RF02: recargar pasa balas de la reserva al cargador sin crear ni perder balas', () => {
  const ammo = new AmmoSystem(CONFIG.WEAPONS);
  assert.equal(ammo.canReload('rifle'), ammo.reserve('rifle') > 0 && ammo.mag('rifle') < ammo.magazineSize('rifle'));
  ammo.add('rifle', 30);
  for (let i = 0; i < 7; i++) ammo.consume('rifle');
  const total = ammo.get('rifle');
  assert.equal(ammo.canReload('rifle'), true);
  const moved = ammo.reload('rifle');
  assert.equal(moved, 7, 'rellena justo lo gastado');
  assert.equal(ammo.mag('rifle'), ammo.magazineSize('rifle'));
  assert.equal(ammo.get('rifle'), total, 'el total no cambia al recargar');
  assert.equal(ammo.canReload('rifle'), false, 'cargador lleno');
  // sin reserva: no recarga
  const empty = new AmmoSystem([{ id: 'x', ammo: { magazine: 5, reserveInitial: 0, reserveMax: 10 } }]);
  assert.equal(empty.mag('x'), 5);
  empty.consume('x');
  assert.equal(empty.canReload('x'), false, 'sin reserva no se puede recargar');
  // reserva parcial
  const part = new AmmoSystem([{ id: 'y', ammo: { magazine: 5, reserveInitial: 2, reserveMax: 20 } }]);
  while (part.consume('y'));
  assert.equal(part.reload('y'), 2, 'solo se mueve lo que hay en la reserva');
  assert.equal(part.mag('y'), 2);
});

test('RF01/RF02: sin munición en el cargador no se dispara (aunque quede reserva)', () => {
  const { shooting, weapon, origin, ammo, z } = setup();
  while (ammo.consume('rifle'));
  const r = shooting.fire(weapon, origin, fwd);
  assert.equal(r.fired, false);
  assert.equal(r.reason, 'NO_AMMO');
  assert.equal(z.health, 2);
});

// ---------- RF07 disparos ----------
function setup() {
  const collision = makeCollision();
  const scene = new THREE.Scene();
  const zm = new ZombieManager({ scene, collision, assets: null });
  const z = makeZombie(0, -10);
  scene.add(z.group);
  zm.zombies.push(z); zm._rebuildCaches();
  scene.updateMatrixWorld(true);
  const ammo = new AmmoSystem(CONFIG.WEAPONS);
  const shooting = new ShootingSystem({ ammo, collision, zombies: zm });
  const weapon = { id: 'rifle', range: 100, damage: 1 };
  const origin = new THREE.Vector3(0, 1.7, 0);
  return { collision, zm, z, ammo, shooting, weapon, origin };
}
const fwd = new THREE.Vector3(0, -0.02, -1).normalize();

test('RF07: el zombi muere con exactamente 2 impactos válidos', () => {
  const { z, shooting, weapon, origin } = setup();
  assert.equal(z.health, 2);
  const r1 = shooting.fire(weapon, origin, fwd);
  assert.ok(r1.fired && r1.hit && !r1.killed);
  assert.equal(z.health, 1);
  assert.equal(z.isAlive, true);
  const r2 = shooting.fire(weapon, origin, fwd);
  assert.ok(r2.hit && r2.killed);
  assert.equal(z.health, 0);
  assert.equal(z.state, ZombieState.DEAD);
});

test('RF07: un disparo que falla no reduce la resistencia; el muerto ya no es objetivo', () => {
  const { z, shooting, weapon, origin, ammo } = setup();
  const miss = shooting.fire(weapon, origin, new THREE.Vector3(1, 0, -1).normalize());
  assert.ok(miss.fired && !miss.hit);
  assert.equal(z.health, 2);
  assert.equal(ammo.get('rifle'), CONFIG.WEAPONS[0].ammo.magazine + CONFIG.WEAPONS[0].ammo.reserveInitial - 1, 'el fallo gasta munición');
  shooting.fire(weapon, origin, fwd); shooting.fire(weapon, origin, fwd);
  assert.equal(z.state, ZombieState.DEAD);
  shooting.zombies._rebuildCaches();
  const after = shooting.fire(weapon, origin, fwd);
  assert.ok(after.fired && !after.hit, 'no se puede dañar a un zombi muerto');
});

test('RF07: una pared entre jugador y zombi bloquea el disparo', () => {
  const { z, shooting, weapon, origin, collision } = setup();
  collision.addBox({ minX: -3, maxX: 3, minZ: -6, maxZ: -5, minY: 0, maxY: 4 });
  const r = shooting.fire(weapon, origin, fwd);
  assert.ok(r.fired && !r.hit);
  assert.ok(r.surfacePoint);
  assert.equal(z.health, 2);
});

test('RF07: el rayo usa la posición actual del zombi aunque no se haya renderizado', () => {
  const { z, shooting, weapon, origin } = setup();
  z.position.set(0, 0, -20); // se movió sin que nadie actualizara matrixWorld
  const r = shooting.fire(weapon, origin, fwd);
  assert.ok(r.hit, 'debe impactar en la nueva posición');
});

// ---------- RF05 comportamiento ----------
test('RF05: INACTIVO fuera de rango, ACTIVO dentro, y persigue acercándose', () => {
  const ai = new ZombieAI(makeCollision());
  const z = makeZombie(0, 0, 'walker', 10);
  const far = { x: 0, z: 30 };
  for (let i = 0; i < 60; i++) ai.update(z, far, 1 / 60);
  assert.equal(z.state, ZombieState.IDLE);
  assert.equal(z.position.x, 0); assert.equal(z.position.z, 0, 'inactivo: no se mueve');
  const near = { x: 0, z: 8 };
  ai.update(z, near, 1 / 60);
  assert.equal(z.state, ZombieState.ACTIVE);
  const d0 = Math.hypot(near.x - z.position.x, near.z - z.position.z);
  for (let i = 0; i < 60; i++) ai.update(z, near, 1 / 60);
  const d1 = Math.hypot(near.x - z.position.x, near.z - z.position.z);
  assert.ok(d1 < d0 - 1, `debe acercarse (${d0.toFixed(2)} -> ${d1.toFixed(2)})`);
  // actualiza dirección: el jugador se mueve hacia +X
  ai.update(z, { x: z.position.x + 12, z: z.position.z }, 1 / 60);
  assert.ok(Math.abs(z.heading - Math.PI / 2) < 0.5, 'dirección hacia +X');
});

test('RF05: la distancia de detección es configurable por zombi', () => {
  const ai = new ZombieAI(makeCollision());
  const a = makeZombie(0, 0, 'walker', 5), b = makeZombie(0, 0, 'walker', 20);
  const p = { x: 0, z: 12 };
  ai.updateState(a, p); ai.updateState(b, p);
  assert.equal(a.state, ZombieState.IDLE);
  assert.equal(b.state, ZombieState.ACTIVE);
});

test('RF07/RF09: los zombis muertos no persiguen ni tocan al jugador', () => {
  const collision = makeCollision();
  const zm = new ZombieManager({ scene: new THREE.Scene(), collision, assets: null });
  const z = makeZombie(0, 0, 'walker', 50);
  zm.zombies.push(z); zm._rebuildCaches();
  const player = { x: 0, z: 0.5 };
  assert.equal(zm.findContact(player, CONFIG.player.radius), z, 'vivo: hay contacto');
  z.takeDamage(1); z.takeDamage(1);
  zm._rebuildCaches();
  assert.equal(zm.findContact(player, CONFIG.player.radius), null, 'muerto: sin contacto');
  const before = { ...z.position };
  for (let i = 0; i < 120; i++) zm.update(1 / 60, i / 60, { x: 10, z: 10 });
  assert.equal(z.position.x, before.x); assert.equal(z.position.z, before.z, 'muerto: no se mueve');
});

test('RF05: los zombis respetan los límites del escenario y las paredes', () => {
  const collision = makeCollision();
  collision.addBox({ minX: -5, maxX: 5, minZ: -2, maxZ: -1, minY: 0, maxY: 4 });
  const ai = new ZombieAI(collision);
  const z = makeZombie(0, 0, 'runner', 100);
  for (let i = 0; i < 600; i++) ai.update(z, { x: 0, z: -20 }, 1 / 60);
  assert.ok(z.position.z >= -1.001 - 0.5 || Math.abs(z.position.x) > 5, 'no atraviesa la pared (puede rodearla)');
  const edge = makeZombie(WORLD.maxX - 0.2, 0, 'runner', 500);
  for (let i = 0; i < 300; i++) ai.update(edge, { x: WORLD.maxX + 50, z: 0 }, 1 / 60);
  assert.ok(edge.position.x <= WORLD.maxX);
});

test('RF05: un zombi que pierde de vista al jugador (muy lejos) vuelve a INACTIVO', () => {
  const ai = new ZombieAI(makeCollision());
  const z = makeZombie(0, 0, 'walker', 10);
  ai.updateState(z, { x: 0, z: 5 });
  assert.equal(z.state, ZombieState.ACTIVE);
  ai.updateState(z, { x: 0, z: 10 * z.loseFactor + 5 });
  assert.equal(z.state, ZombieState.IDLE);
});

// ---------- colisiones del jugador ----------
test('el jugador no atraviesa cajas (se desliza)', () => {
  const c = makeCollision();
  c.addBox({ minX: -2, maxX: 2, minZ: -2, maxZ: 2 });
  const p = { x: 0, z: 3 };
  for (let i = 0; i < 100; i++) { p.z -= 0.1; c.resolveCircle(p, 0.45); }
  assert.ok(p.z >= 2.45 - 1e-6, `z=${p.z}`);
});

// ---------- validación de los niveles ----------
const levels = Array.from({ length: LEVEL_COUNT }, (_, i) => getLevel(i));
const levelCollision = (L) => { const c = makeCollision(); c.addBoxes(buildColliders(L)); return c; };

test('hay 3 niveles distintos (nombre, mapa y extracción)', () => {
  assert.equal(LEVEL_COUNT, 3);
  assert.equal(new Set(levels.map((L) => L.name)).size, 3);
  assert.equal(new Set(levels.map((L) => `${L.extraction.x},${L.extraction.z}`)).size, 3, 'cada nivel tiene su extracción');
  assert.notDeepEqual(levels[0].buildings, levels[1].buildings);
  const sp = levels.map((L) => L.spec);
  assert.ok(sp[0].zombies < sp[1].zombies, 'el nivel 2 tiene más zombis que el 1');
  assert.ok(!sp[0].boss && !sp[1].boss && sp[2].boss, 'solo el último nivel tiene jefe');
  assert.ok(sp[0].speedMul < sp[1].speedMul && sp[1].speedMul < sp[2].speedMul, 'la velocidad sube');
});

for (const L of levels) {
  test(`nivel ${L.id}: ningún zombi, caja, reaparición, inicio o extracción está dentro de un obstáculo`, () => {
    const c = levelCollision(L);
    const bad = [];
    L.zombieSpawns.forEach((s, i) => c.overlapsCircle(s.x, s.z, 0.5) && bad.push(`zombi#${i} (${s.x},${s.z})`));
    L.respawnPoints.forEach((s, i) => c.overlapsCircle(s.x, s.z, 0.5) && bad.push(`reaparición#${i}`));
    L.ammoBoxes.forEach((s, i) => c.overlapsCircle(s.x, s.z, 0.6) && bad.push(`caja#${i} (${s.x},${s.z})`));
    c.overlapsCircle(PLAYER_START.x, PLAYER_START.z, 0.5) && bad.push('inicio');
    c.overlapsCircle(L.extraction.x, L.extraction.z, 0.5) && bad.push('extracción');
    assert.deepEqual(bad, []);
    assert.equal(L.zombieSpawns.length, L.spec.zombies);
    assert.ok(L.respawnPoints.length >= 100, 'pocos puntos de reaparición');
  });

  test(`nivel ${L.id}: los zombis iniciales empiezan lejos del jugador y fuera de la zona segura`, () => {
    for (const s of L.zombieSpawns) {
      assert.ok(Math.hypot(s.x - PLAYER_START.x, s.z - PLAYER_START.z) > 85, `zombi (${s.x},${s.z}) demasiado cerca del inicio`);
      assert.ok(!(s.x > SAFE_ZONE.x1 && s.x < SAFE_ZONE.x2 && s.z > SAFE_ZONE.z1), 'zombi dentro de la zona segura');
    }
  });

  test(`nivel ${L.id}: existe un camino transitable desde el inicio hasta la extracción (BFS, celdas de 0.5 m, pasa por la puerta)`, () => {
    const c = levelCollision(L);
    const cell = 0.5, r = CONFIG.player.radius;
    const W = Math.round((WORLD.maxX - WORLD.minX) / cell), H = Math.round((WORLD.maxZ - WORLD.minZ) / cell);
    const toI = (x, z) => [Math.round((x - WORLD.minX) / cell), Math.round((z - WORLD.minZ) / cell)];
    const free = (i, j) => i >= 0 && j >= 0 && i < W && j < H && !c.overlapsCircle(WORLD.minX + i * cell, WORLD.minZ + j * cell, r);
    const [si, sj] = toI(PLAYER_START.x, PLAYER_START.z), [ei, ej] = toI(L.extraction.x, L.extraction.z);
    const seen = new Uint8Array(W * H); const q = [[si, sj]]; seen[sj * W + si] = 1; let found = false;
    for (let head = 0; head < q.length; head++) {
      const [i, j] = q[head];
      if (Math.hypot(i - ei, j - ej) * cell <= CONFIG.mission.extractionRadius - 0.5) { found = true; break; }
      for (const [di, dj] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
        const ni = i + di, nj = j + dj;
        if (free(ni, nj) && !seen[nj * W + ni]) { seen[nj * W + ni] = 1; q.push([ni, nj]); }
      }
    }
    assert.ok(found, 'no hay camino hasta la zona de extracción');
  });

  test(`nivel ${L.id}: la extracción está escondida (lejos del inicio, tras muros, con una sola entrada)`, () => {
    const d = Math.hypot(L.extraction.x - PLAYER_START.x, L.extraction.z - PLAYER_START.z);
    assert.ok(d > CONFIG.mission.finalStageDistance * 2.5, `extracción demasiado cerca (${d.toFixed(0)} m)`);
    assert.ok(L.colliders.filter((b) => b.tag === 'wall').length >= 5, 'faltan muros del recinto');
    // el hueco de la entrada existe en el lado indicado y el lado opuesto es muro
    const c = levelCollision(L), g = L.extGate, k = L.extCompound;
    const gx = k.gateSide === 'east' ? k.x2 : k.x1, wallX = k.gateSide === 'east' ? k.x1 : k.x2;
    assert.equal(c.overlapsCircle(gx, (g.z1 + g.z2) / 2, CONFIG.player.radius), false, 'la puerta está bloqueada');
    assert.equal(c.overlapsCircle(wallX, (k.z1 + k.z2) / 2, 0.3), true, 'el lado opuesto debe ser muro');
  });

  test(`nivel ${L.id}: hay suficiente munición pero es limitada`, () => {
    // impactos necesarios: población inicial + (si hay jefe) su vida + las oleadas que invoca (media de waveMin..waveMax)
    const b = L.spec.boss;
    const summoned = b ? (b.health / b.waveEvery) * ((b.waveMin + b.waveMax) / 2) * CONFIG.combat.zombieHealth : 0;
    const need = L.zombieSpawns.length * CONFIG.combat.zombieHealth + (b ? b.health : 0) + Math.round(summoned);
    const rifle = CONFIG.WEAPONS[0].ammo.magazine + CONFIG.WEAPONS[0].ammo.reserveInitial + L.ammoBoxes.filter((b) => b.weapon === 'rifle').length * CONFIG.COLLECTIBLES.ammoBox.rifle;
    const pistol = CONFIG.WEAPONS[1].ammo.magazine + CONFIG.WEAPONS[1].ammo.reserveInitial + L.ammoBoxes.filter((b) => b.weapon === 'pistol').length * CONFIG.COLLECTIBLES.ammoBox.pistol;
    assert.ok(rifle + pistol >= need, `munición total ${rifle + pistol} < impactos necesarios (${need})`);
    assert.ok(rifle + pistol < need * 12, 'la munición no debe ser abundante');
  });
}

// ---------- modo caza, pathfinding y reaparición ----------
test('RF05: el modo caza amplía la detección y se revierte al reiniciar', () => {
  const z = makeZombie(0, 0, 'walker');
  const base = z.detectionRange;
  z.setHunt(CONFIG.HUNT);
  assert.ok(z.detectionRange >= CONFIG.HUNT.range);
  z.reset();
  assert.equal(z.detectionRange, base, 'el reinicio restaura el rango propio');
});

test('RF05: un zombi en modo caza se activa y llega al jugador rodeando un edificio', () => {
  const c = new CollisionSystem({ minX: -60, maxX: 60, minZ: -60, maxZ: 60 });
  c.addBoxes([{ minX: -2, maxX: 2, minZ: -30, maxZ: 6, minY: 0, maxY: 10, tag: 'building' }]);
  const flow = new FlowField(c);
  const ai = new ZombieAI(c, flow);
  const z = makeZombie(0, -40, 'walker');
  z.setHunt(CONFIG.HUNT);
  const player = { x: 0, z: 10 };
  let activated = false;
  for (let t = 0; t < 120; t += 1 / 30) {
    flow.update(player, 1 / 30);
    ai.update(z, player, 1 / 30);
    activated ||= z.state === ZombieState.ACTIVE;
    if (Math.hypot(z.position.x - player.x, z.position.z - player.z) < 1.5) break;
  }
  assert.ok(activated, 'debe activarse a 50 m en modo caza');
  assert.ok(Math.hypot(z.position.x - player.x, z.position.z - player.z) < 3, 'no llegó al jugador (se atascó en el edificio)');
});

function levelManager(L) {
  const collision = levelCollision(L);
  const scene = new THREE.Scene();
  const zm = new ZombieManager({ scene, collision, assets: null });
  zm.configure(L);
  L.zombieSpawns.slice(0, 6).forEach((sp, i) => {
    const z = new Zombie({ id: i, spawn: sp, typeName: sp.type, model: model(), speedMul: L.spec.speedMul });
    z.onStateChange = (zomb, st) => { zm._rebuildCaches(); if (st === ZombieState.DEAD && zm.respawnDelay > 0) zm._queue.push({ z: zomb, t: zm.respawnDelay }); };
    scene.add(z.group); zm.zombies.push(z);
  });
  zm._rebuildCaches();
  return { zm, collision };
}

test('RF05: desde que empieza la partida TODOS los zombis acaban cazando al jugador desde cualquier punto (escalonado)', () => {
  const L = levels[0];
  const { zm } = levelManager(L);
  zm.resetAll(true);
  const [lo, hi] = L.spec.alertWindow;
  assert.ok(zm.zombies.every((z) => z.alertAt >= lo && z.alertAt <= hi), 'cada zombi tiene su momento de alerta dentro de la ventana del nivel');
  const player = { x: PLAYER_START.x, z: PLAYER_START.z };
  const dist = () => zm.zombies.map((z) => Math.hypot(z.position.x - player.x, z.position.z - player.z));
  const d0 = dist();
  assert.ok(Math.max(...d0) > 120, 'el test necesita zombis lejanos');
  for (let i = 0; i < 60 * (hi + 20); i++) zm.update(1 / 60, i / 60, player);
  assert.ok(zm.zombies.every((z) => z.state === ZombieState.ACTIVE), 'todos deben estar ACTIVOS pasada la ventana de alerta');
  const d1 = dist();
  assert.ok(d1.every((d, i) => d < d0[i] - 5), 'todos deben haberse acercado al jugador aunque empezaran lejísimos');
});

test('sin ventana de alerta, los zombis cazan desde el primer instante', () => {
  const { zm } = levelManager(levels[0]);
  zm.alertWindow = [0, 0];
  zm.resetAll(true);
  assert.ok(zm.zombies.every((z) => z.state === ZombieState.ACTIVE && z.alertAt === 0));
});

test('la zona segura es un santuario: los zombis no entran aunque el jugador esté dentro', () => {
  const { zm } = levelManager(levels[0]);
  zm.resetAll(true);
  const z = zm.zombies[0];
  z.position.set(0, 0, SAFE_ZONE.z1 - 6);                    // frente a la puerta
  const player = { x: 0, z: 150 };
  for (let i = 0; i < 60 * 40; i++) zm.update(1 / 60, i / 60, player);
  assert.ok(z.position.z < SAFE_ZONE.z1, `el zombi entró en la zona segura (z=${z.position.z.toFixed(1)})`);
  assert.equal(zm.findContact(player, CONFIG.player.radius), null, 'nadie debe tocar al jugador dentro de la zona segura');
});

test('los zombis eliminados reaparecen lejos del jugador, con vida completa y cazando', () => {
  const L = levels[1];
  const { zm } = levelManager(L);
  zm.resetAll(true);
  const player = { x: PLAYER_START.x, z: PLAYER_START.z };
  const victim = zm.zombies[0];
  victim.takeDamage(); victim.takeDamage();
  assert.equal(victim.state, ZombieState.DEAD);
  assert.equal(zm.aliveCount, 5);
  for (let i = 0; i < 60 * (L.spec.respawnDelay + CONFIG.RESPAWN.jitter + 2); i++) zm.update(1 / 60, i / 60, player);
  assert.equal(zm.aliveCount, 6, 'la población debe recuperarse');
  assert.equal(victim.health, victim.maxHealth);
  assert.equal(victim.state, ZombieState.ACTIVE);
  assert.equal(victim.hitbox.layers.mask, 1, 'vuelve a ser un objetivo del Raycaster');
});

test('el respawn nunca aparece cerca del jugador', () => {
  const { zm } = levelManager(levels[2]);
  const player = { x: 0, z: 0 };
  for (let i = 0; i < 200; i++) {
    const p = zm._pickRespawnPoint(player);
    assert.ok(p && Math.hypot(p.x - player.x, p.z - player.z) >= CONFIG.RESPAWN.minDistance, 'punto de reaparición demasiado cercano');
  }
});

// ---------- jefe final ----------
const bossLevel = levels[2];

test('el nivel 3 tiene un jefe enorme con mucha vida, dentro del recinto y fuera de obstáculos; los demás no', () => {
  assert.equal(levels[0].boss, null);
  assert.equal(levels[1].boss, null);
  const b = bossLevel.boss, k = bossLevel.extCompound;
  assert.ok(b, 'falta el jefe');
  assert.ok(b.x > k.x1 && b.x < k.x2 && b.z > k.z1 && b.z < k.z2, 'el jefe debe empezar dentro del recinto');
  assert.equal(levelCollision(bossLevel).overlapsCircle(b.x, b.z, CONFIG.ZOMBIE_TYPES.boss.radius + 0.3), false);
  const t = CONFIG.ZOMBIE_TYPES.boss;
  assert.ok(t.height >= 4 && t.radius > 0.8 && t.health >= 20, 'el jefe debe ser grande y aguantar mucho');
  assert.ok(b.reserve >= b.waveMax * 6, 'la reserva alcanza para varias oleadas a la vez (las muertas vuelven a ella)');
});

function bossManager() {
  const L = bossLevel;
  const collision = levelCollision(L);
  const scene = new THREE.Scene();
  const zm = new ZombieManager({ scene, collision, assets: null });
  zm.configure(L);
  const mk = (id, spawn, typeName, extra) => {
    const z = new Zombie({ id, spawn, typeName, model: model(), speedMul: L.spec.speedMul });
    z.isExtra = extra;
    if (extra) z.makeDormant();
    zm._register(z);
    return z;
  };
  zm.boss = mk(1, L.boss, 'boss', false);
  for (let i = 0; i < L.boss.reserve; i++) mk(100 + i, { x: 0, z: -50 }, ['walker', 'runner', 'lurker'][i % 3], true);
  zm._rebuildCaches();
  return { zm, L };
}

test('jefe: tiene la vida y el tamaño configurados y muere tras exactamente `health` impactos', () => {
  const { zm } = bossManager();
  const b = zm.boss;
  assert.equal(b.maxHealth, CONFIG.ZOMBIE_TYPES.boss.health);
  assert.ok(b.isBoss && b.radius > 0.8);
  for (let i = 0; i < b.maxHealth - 1; i++) assert.equal(b.takeDamage(1).killed, false);
  assert.equal(b.takeDamage(1).killed, true);
  assert.equal(b.state, ZombieState.DEAD);
  zm.update(1 / 60, 0, { x: 0, z: 0 });
  assert.equal(zm._queue.filter((q) => q.z === b).length, 0, 'el jefe no reaparece');
});

test('jefe: la reserva no cuenta como zombis vivos hasta que se invoca, y las invocadas cazan', () => {
  const { zm } = bossManager();
  assert.equal(zm.aliveCount, 1, 'solo el jefe está vivo al principio');
  const player = { x: 0, z: 0 };
  const out = zm.summon(4, player);
  assert.equal(out.length, 4);
  assert.equal(zm.aliveCount, 5);
  for (const z of out) {
    assert.equal(z.state, ZombieState.ACTIVE);
    assert.equal(z.dormant, false);
    assert.ok(Math.hypot(z.position.x - player.x, z.position.z - player.z) >= 45, 'no aparecen encima del jugador');
    assert.equal(z.hitbox.layers.mask, 1, 'las invocadas son objetivos del Raycaster');
  }
});

test('jefe: las invocadas muertas vuelven a la reserva y se pueden invocar de nuevo (sin cantidad fija)', () => {
  const { zm } = bossManager();
  const player = { x: 0, z: 0 };
  let total = 0;
  for (let round = 0; round < 6; round++) {
    const out = zm.summon(5, player);
    total += out.length;
    for (const z of out) { z.takeDamage(1); z.takeDamage(1); }
    for (let i = 0; i < 60 * 9; i++) zm.update(1 / 60, i / 60, player);   // el cadáver desaparece
    assert.ok(zm.zombies.filter((z) => z.isExtra && z.dormant).length >= zm.level.boss.reserve - 5 * 0, 'la reserva se recupera');
  }
  assert.ok(total >= 25, `se pudieron invocar más zombis que el tamaño de una oleada (${total})`);
  assert.equal(zm.aliveCount, 1, 'solo queda el jefe');
});

test('jefe: alcanza al jugador desde más lejos que un zombi normal', () => {
  const { zm } = bossManager();
  const b = zm.boss;
  b.position.set(10, 0, 0);
  const r = CONFIG.player.radius;
  assert.equal(zm.findContact({ x: 10 + 1.5, z: 0 }, r), b, 'a 1.5 m el jefe ya toca');
  const n = makeZombie(50, 0, 'walker');
  zm.zombies.push(n); zm._rebuildCaches();
  assert.equal(zm.findContact({ x: 50 + 1.5, z: 0 }, r), null, 'un zombi normal aún no');
});

test('jefe: resetAll lo devuelve a su sitio con vida completa y esconde la reserva', () => {
  const { zm, L } = bossManager();
  zm.boss.takeDamage(5);
  zm.summon(3, { x: 0, z: 0 });
  zm.resetAll(true);
  assert.equal(zm.boss.health, zm.boss.maxHealth);
  assert.equal(zm.boss.position.x, L.boss.x);
  assert.equal(zm.aliveCount, 1);
});

test('jefe: al caer, los zombis invocados se desploman y los normales siguen vivos', () => {
  const { zm } = bossManager();
  const normal = makeZombie(60, 0, 'walker');
  zm.zombies.push(normal);
  zm._register; // (el normal no se registra: solo comprobamos que collapseExtras no lo toca)
  zm._rebuildCaches();
  const out = zm.summon(4, { x: 0, z: 0 });
  assert.equal(out.length, 4);
  zm.collapseExtras();
  assert.ok(out.every((z) => z.state === ZombieState.DEAD));
  assert.equal(normal.state, ZombieState.IDLE, 'los zombis normales no se tocan');
  assert.equal(zm.boss.isAlive, true);
});
