import { CONFIG } from '../config.js';
import { createFallbackZombie } from '../systems/AssetLoader.js';
import { Zombie } from './Zombie.js';
import { ZombieAI, ZombieState } from './ZombieAI.js';
import { FlowField } from './FlowField.js';

/**
 * Crea y gestiona todos los zombis: carga de modelos, actualización de IA, separación entre
 * zombis, contacto con el jugador (GAME OVER) y reinicio de la partida.
 */
export class ZombieManager {
  constructor({ scene, collision, assets }) {
    this.scene = scene;
    this.collision = collision;
    this.assets = assets;
    this.flow = new FlowField(collision);          // se construye con los colisionadores ya cargados
    this.ai = new ZombieAI(collision, this.flow);
    this.zombies = [];
    this._alive = [];
    this._hitboxes = [];
    this.onStateChange = null; // (zombie, state)
    this.onRespawn = null;     // (zombie)
    this.respawnPoints = [];
    this.respawnDelay = 0;     // 0 = sin reaparición
    this.speedMul = 1;
    this._queue = [];          // zombis muertos esperando reaparecer: { z, t }
    this.hunting = false;
    this.alertWindow = [0, 0]; // [min, max] s: cuándo se da cuenta cada zombi al empezar la partida
    this.clock = 0;
    this.level = null;
    this.boss = null;                 // jefe final (si el nivel tiene)
    this.onZombieDamaged = null;      // (zombie, amount) tras cada impacto
  }

  /**
   * Prepara el nivel: campo de flujo con sus colisionadores, zona segura vedada, reaparición y dificultad.
   * @param {{safeZone:object, respawnPoints:object[], spec:{respawnDelay:number, speedMul:number}}} level
   */
  configure(level) {
    this.level = level;
    this.flow = new FlowField(this.collision);
    this.ai = new ZombieAI(this.collision, this.flow);
    this.ai.noEntry = level.safeZone;
    this.respawnPoints = level.respawnPoints;
    this.respawnDelay = level.spec.respawnDelay;
    this.speedMul = level.spec.speedMul;
    this.alertWindow = level.spec.alertWindow ?? [0, 0];
    this._queue.length = 0;
  }

  /** Carga los GLB necesarios (uno por modelo distinto) y crea los zombis. */
  async spawnAll(spawns) {
    const bossCfg = this.level?.boss ?? null;
    const types = new Set(spawns.map((s) => s.type));
    if (bossCfg) ['boss', 'walker', 'runner', 'lurker'].forEach((t) => types.add(t));
    const modelKeys = [...new Set([...types].map((t) => CONFIG.ZOMBIE_TYPES[t].model))];
    const models = {};
    await Promise.all(
      modelKeys.map(async (key) => {
        const cfg = CONFIG.ZOMBIE_MODELS[key];
        models[key] = await this.assets.load(cfg.path, `zombi: ${key}`, createFallbackZombie);
      }),
    );

    const make = (id, s, typeName) => {
      const key = CONFIG.ZOMBIE_TYPES[typeName].model;
      return new Zombie({
        id,
        spawn: s,
        typeName,
        model: models[key],
        detect: s.detect,
        modelRotationY: ((CONFIG.ZOMBIE_MODELS[key].rotationY ?? 0) * Math.PI) / 180,
        speedMul: this.speedMul,
      });
    };
    spawns.forEach((s, i) => this._register(make(i, s, s.type)));
    if (bossCfg) {
      this.boss = this._register(make(spawns.length, bossCfg, 'boss'));
      // reserva de zombis para las oleadas del jefe (aparecen al azar; no hay una cantidad fija)
      for (let i = 0; i < (bossCfg.reserve ?? 0); i++) {
        const t = i % 10 < 6 ? 'walker' : i % 10 < 8 ? 'runner' : 'lurker';
        const z = make(1000 + i, { x: 0, z: -50 }, t);
        z.isExtra = true;
        z.makeDormant();
        this._register(z);
      }
    }
    this._rebuildCaches();
  }

  /** Conecta eventos del zombi con el manager (reaparición, reserva, daño) y lo añade a la escena. */
  _register(z) {
    z.onStateChange = (zomb, st) => {
      this._rebuildCaches();
      if (st === ZombieState.DEAD && !zomb.isBoss) {
        if (zomb.isExtra) this._queue.push({ z: zomb, t: 8, pool: true });   // el cadáver desaparece y vuelve a la reserva
        else if (this.respawnDelay > 0) this._queue.push({ z: zomb, t: this.respawnDelay + Math.random() * CONFIG.RESPAWN.jitter });
      }
      this.onStateChange?.(zomb, st);
    };
    z.onDamage = (zomb, amount) => this.onZombieDamaged?.(zomb, amount);
    this.scene.add(z.group);
    this.zombies.push(z);
    return z;
  }

  _rebuildCaches() {
    this._alive = this.zombies.filter((z) => z.isAlive);
    this._hitboxes = this._alive.map((z) => z.hitbox);
  }

  /** Hitboxes de los zombis vivos (objetivos del Raycaster). */
  get hitboxes() {
    return this._hitboxes;
  }

  get aliveCount() {
    return this._alive.length;
  }

  /** @param {{x:number,z:number}} player */
  update(dt, time, player) {
    if (this._alive.some((z) => z.state === ZombieState.ACTIVE)) this.flow.update(player, dt);
    for (const z of this._alive) this.ai.update(z, player, dt);
    this._separate();
    this._updateRespawn(dt, player);
    this._updateAlerts(dt);
    for (const z of this.zombies) if (!z.dormant) z.update(dt, time);
  }

  /** MODO CAZA: todos detectan al jugador desde cualquier punto (y los que ya están en pie pasan a ACTIVO sin avisar). */
  setHunt(on) {
    this.hunting = on;
    this.clock = 0;
    const [lo, hi] = this.alertWindow;
    for (const z of this.zombies) {
      if (on && hi > 0) { z.alertAt = lo + Math.random() * (hi - lo); continue; }   // lo cazarán cuando les toque
      z.alertAt = 0;
      z.setHunt(on ? CONFIG.HUNT : null);
      if (on) z.forceActive();
    }
  }

  /** Al empezar la partida cada zombi tiene su momento de "darse cuenta": entonces pasa a cazar al jugador desde cualquier punto. */
  _updateAlerts(dt) {
    this.clock += dt;
    if (!this.hunting) return;
    for (const z of this._alive) {
      if (z.alertAt > 0 && this.clock >= z.alertAt) { z.alertAt = 0; z.setHunt(CONFIG.HUNT); z.forceActive(); }
    }
  }

  /** Reaparición: los zombis eliminados vuelven (ya cazando) lejos del jugador, para mantener la población del nivel. */
  _updateRespawn(dt, player) {
    for (let i = this._queue.length - 1; i >= 0; i--) {
      const q = this._queue[i];
      q.t -= dt;
      if (q.t > 0) continue;
      if (q.pool) { this._queue.splice(i, 1); q.z.makeDormant(); continue; }
      const p = this._pickRespawnPoint(player);
      if (!p) { q.t = 1; continue; }            // reintenta en 1 s
      this._queue.splice(i, 1);
      q.z.respawnAt(p.x, p.z, this.hunting ? CONFIG.HUNT : null);
      this._rebuildCaches();
      this.onRespawn?.(q.z);
    }
  }

  /** Invoca `count` zombis de la reserva en puntos de calle a 45–95 m del jugador (ya cazando). Devuelve los invocados. */
  summon(count, player) {
    const out = [];
    for (let i = 0; i < count; i++) {
      const pool = this.zombies.filter((z) => z.isExtra && z.dormant);
      if (!pool.length) break;
      const p = this._pickPointBetween(player, 45, 95) ?? this._pickRespawnPoint(player);
      if (!p) break;
      const z = pool[Math.floor(Math.random() * pool.length)];
      z.respawnAt(p.x, p.z, CONFIG.HUNT);
      out.push(z);
    }
    this._rebuildCaches();
    return out;
  }

  /** Al caer el jefe, los zombis que había invocado se desploman (los normales siguen). */
  collapseExtras() {
    for (const z of this.zombies) if (z.isExtra && z.isAlive) z.die();
  }

  _pickPointBetween(player, min, max) {
    const pts = this.respawnPoints;
    for (let tries = 0; tries < 80 && pts.length; tries++) {
      const p = pts[Math.floor(Math.random() * pts.length)];
      const d = Math.hypot(p.x - player.x, p.z - player.z);
      if (d >= min && d <= max) return p;
    }
    return null;
  }

  _pickRespawnPoint(player) {
    const { minDistance, maxDistance } = CONFIG.RESPAWN;
    const pts = this.respawnPoints;
    if (!pts.length) return null;
    let fallback = null;
    for (let tries = 0; tries < 40; tries++) {
      const p = pts[Math.floor(Math.random() * pts.length)];
      const d = Math.hypot(p.x - player.x, p.z - player.z);
      if (d < minDistance) continue;
      if (d <= maxDistance) return p;
      fallback ??= p;
    }
    return fallback;
  }

  /** Evita que los zombis activos se amontonen en el mismo punto. */
  _separate() {
    const a = this._alive;
    for (let i = 0; i < a.length; i++) {
      for (let j = i + 1; j < a.length; j++) {
        const zi = a[i], zj = a[j];
        if (zi.state !== ZombieState.ACTIVE && zj.state !== ZombieState.ACTIVE) continue;
        const dx = zj.position.x - zi.position.x, dz = zj.position.z - zi.position.z;
        const d = Math.hypot(dx, dz), min = zi.radius + zj.radius;
        if (d > 0 && d < min) {
          const push = (min - d) / 2;
          const nx = dx / d, nz = dz / d;
          if (zi.state === ZombieState.ACTIVE) { zi.position.x -= nx * push; zi.position.z -= nz * push; this.collision.resolveCircle(zi.position, zi.radius); }
          if (zj.state === ZombieState.ACTIVE) { zj.position.x += nx * push; zj.position.z += nz * push; this.collision.resolveCircle(zj.position, zj.radius); }
        }
      }
    }
  }

  /** Devuelve el primer zombi VIVO que toca al jugador (RF09) o null. */
  findContact(player, playerRadius) {
    const base = Math.max(CONFIG.combat.contactDistance, playerRadius + 0.5);
    for (const z of this._alive) {
      const reach = Math.max(base, z.radius + playerRadius + 0.2);   // el jefe, más grande, alcanza desde más lejos
      if (Math.hypot(z.position.x - player.x, z.position.z - player.z) <= reach) return z;
    }
    return null;
  }

  /** Cantidad de zombis vivos a menos de `radius` y distancia al más cercano. */
  threat(player, radius) {
    let count = 0, nearest = Infinity;
    for (const z of this._alive) {
      const d = Math.hypot(z.position.x - player.x, z.position.z - player.z);
      if (d < nearest) nearest = d;
      if (d <= radius) count++;
    }
    return { count, nearest };
  }

  /** Reinicia todos los zombis a su posición inicial. `hunt` = true: empiezan ya cazando (partida); false: inactivos (menú). */
  resetAll(hunt = false) {
    this._queue.length = 0;
    for (const z of this.zombies) { z.reset(); if (z.isExtra) z.makeDormant(); }
    this._rebuildCaches();
    this.setHunt(hunt);
  }

  dispose() {
    for (const z of this.zombies) {
      this.scene.remove(z.group);
      z.dispose();
    }
    this.zombies.length = 0;
    this.boss = null;
    this._queue.length = 0;
    this._rebuildCaches();
  }
}
