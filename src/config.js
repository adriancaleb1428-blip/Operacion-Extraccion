/**
 * CONFIGURACIÓN CENTRAL DEL JUEGO
 * ---------------------------------------------------------------------------
 * Aquí se ajusta casi todo el balance sin tocar la lógica:
 *   - Cargador / reserva / recarga        -> WEAPONS[i].ammo (magazine, reserveInitial, reserveMax, reloadTime)
 *   - Munición que da cada caja           -> COLLECTIBLES.ammoBox
 *   - Velocidad / detección de zombis     -> ZOMBIE_TYPES; modo caza -> HUNT; reaparición -> RESPAWN
 *   - Zombis, ventana de alerta y cajas por nivel -> LEVEL_SPECS en levelData.js
 *   - Rutas de los modelos GLB            -> WEAPONS[i].model.path / ZOMBIE_MODELS
 * Los 3 niveles (mapa, clima, dificultad) y las posiciones generadas están en src/world/levelData.js.
 */

const BASE = import.meta.env?.BASE_URL ?? './';
const asset = (p) => `${BASE}assets/${p}`;

export const CONFIG = {
  player: {
    eyeHeight: 1.7,      // altura de los ojos (m)
    radius: 0.45,        // radio de colisión (m)
    speed: 5.0,          // velocidad máxima (m/s)
    acceleration: 38,    // aceleración / frenado -> movimiento fluido
    bobAmount: 0.045,    // balanceo de cámara al caminar
    pitchLimit: 1.45,    // límite vertical (rad) ~ 83°
    mouseSensitivity: 1, // multiplicador de PointerLockControls.pointerSpeed
  },

  mission: {
    extractionRadius: 5,      // radio de la zona de extracción (m)
    finalStageDistance: 80,   // distancia a la extracción que activa la etapa FINAL (y revela la señal)
    instructionsSeconds: 9,   // tiempo que se muestran las instrucciones iniciales
  },

  combat: {
    zombieHealth: 2,          // RF07: exactamente 2 puntos de resistencia
    damagePerHit: 1,          // RF07: cada impacto válido resta 1
    contactDistance: 0.95,    // distancia (centro a centro) a la que un zombi "toca" al jugador
    hitMarkerSeconds: 0.18,
  },

  // Arma 1 = principal (tecla 1), Arma 2 = secundaria (tecla 2)
  WEAPONS: [
    {
      id: 'rifle',
      slot: 1,
      name: 'FUSIL DE ASALTO',
      model: {
        path: asset('models/weapons/rifle.glb'),
        length: 0.55,              // largo del modelo en pantalla (m) -> se escala automáticamente
        rotationY: 180,             // los GLB de Quaternius apuntan a +Z: se giran 180° para apuntar a -Z (grados)
        viewPosition: [0.14, -0.17, -0.5], // posición en primera persona (x derecha, y arriba, z adelante negativa)
      },
      // magazine = balas por cargador · reserveInitial = reserva al empezar · reserveMax = tope de munición guardada
      ammo: { magazine: 30, reserveInitial: 30, reserveMax: 120, reloadTime: 1.6 },
      range: 140,
      damage: 1,
      kick: 0.07,
      flash: 0xffc060,
    },
    {
      id: 'pistol',
      slot: 2,
      name: 'PISTOLA',
      model: {
        path: asset('models/weapons/pistol.glb'),
        length: 0.3,
        rotationY: 180,
        viewPosition: [0.11, -0.12, -0.36],
      },
      ammo: { magazine: 15, reserveInitial: 15, reserveMax: 60, reloadTime: 1.2 },
      range: 70,
      damage: 1,
      kick: 0.09,
      flash: 0xffd9a0,
    },
  ],

  COLLECTIBLES: {
    pickupRadius: 1.9,
    // Munición que otorga cada tipo de caja (se suma sin pasar el máximo del arma)
    ammoBox: { rifle: 20, pistol: 12 },
  },

  // MODO CAZA (desde que empieza la partida): TODOS los zombis detectan al jugador en cualquier punto del mapa
  // (`range` ≥ diagonal del mapa) y no lo pierden nunca. Dentro de la zona segura no pueden entrar.
  // Para volver a la detección por distancia de cada tipo, pon `range: 0`.
  HUNT: { range: 600, loseFactor: 100 },

  // Reaparición: un zombi eliminado vuelve tras `delay` s (el nivel puede cambiarlo) en un punto de calle a una
  // distancia del jugador entre `minDistance` y `maxDistance` (si no hay, cualquiera ≥ minDistance).
  RESPAWN: { minDistance: 80, maxDistance: 190, jitter: 4 },

  // Tipos de zombi. `detect` = distancia de detección (m); `loseFactor` = factor de histéresis
  // (se vuelve INACTIVO si el jugador se aleja más de detect * loseFactor).
  ZOMBIE_TYPES: {
    walker: { speed: 2.3, detect: 15, loseFactor: 1.8, model: 'a', height: 1.8 },
    runner: { speed: 3.7, detect: 12, loseFactor: 1.6, model: 'b', height: 1.85 },
    lurker: { speed: 1.9, detect: 24, loseFactor: 1.5, model: 'c', height: 1.75 },
    // JEFE FINAL (nivel 3): enorme, lento, mucha vida (health = impactos necesarios), radio de colisión grande y teñido de rojo
    boss: { speed: 1.9, detect: 30, loseFactor: 3, model: 'c', height: 5.2, radius: 1.1, health: 24, tint: 0x6a0c0c, boss: true },
  },

  // Modelos GLB de zombis disponibles (se asignan por tipo). Agrega más y referencia su clave.
  ZOMBIE_MODELS: {
    a: { path: asset('models/zombies/zombie_a.glb'), rotationY: 0 },
    b: { path: asset('models/zombies/zombie_b.glb'), rotationY: 0 },
    c: { path: asset('models/zombies/zombie_c.glb'), rotationY: 0 },
  },

  render: {
    maxPixelRatio: 1.75,
    fov: 75,
    far: 420,
    shadowMapSize: 2048,
    shadowRadius: 48,
  },
};
