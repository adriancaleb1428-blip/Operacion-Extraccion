/**
 * DATOS DE LOS NIVELES (calles, edificios, vehículos, zombis, suministros).
 * La cuadrícula de calles es común; cada nivel (LEVEL_SPECS) cambia las manzanas, la semilla, la posición de la
 * extracción, el clima y la dificultad. Todo se genera de forma DETERMINISTA (semillas fijas).
 * Es solo datos + utilidades puras (sin three.js) para poder validarlo en tests.
 *
 * Coordenadas: X = este(+)/oeste(-),  Z = sur(+)/norte(-).
 * El jugador empieza al SUR (z ≈ +150) y la zona de extracción está ESCONDIDA dentro de un recinto amurallado
 * con una única entrada (extCompound / extGate de cada nivel).
 */

export const WORLD = { minX: -160, maxX: 160, minZ: -160, maxZ: 160 };

// ---------- calles ----------
export const AVENUES = [-110, -55, 0, 55, 110].map((x) => ({ x, w: x === 0 ? 14 : 12 }));      // N-S
export const CROSS_STREETS = [-110, -55, 0, 55, 110].map((z) => ({ z, w: 12 }));                 // E-O (ascendente en z)

/** Tramos libres entre calles (las manzanas). */
function gaps(min, max, roads, key) {
  const out = [];
  let cur = min;
  for (const r of roads) {
    out.push([cur, r[key] - r.w / 2]);
    cur = r[key] + r.w / 2;
  }
  out.push([cur, max]);
  return out;
}
export const BLOCK_X = gaps(WORLD.minX, WORLD.maxX, AVENUES, 'x');            // oeste -> este
export const BLOCK_Z = gaps(WORLD.minZ, WORLD.maxZ, CROSS_STREETS, 'z');      // norte -> sur

// ---------- puntos clave comunes ----------
export const PLAYER_START = { x: 0, z: 150, yaw: 0 };
export const SAFE_ZONE = { x1: -18, x2: 18, z1: 128, z2: 156, gateHalfWidth: 5 };
export const POLE = { x: -8, z: SAFE_ZONE.z1 + 6 };   // poste del reflector

// ---------- generador pseudoaleatorio con semilla ----------
export function mulberry32(seed) {
  let a = seed >>> 0;
  return () => {
    a |= 0; a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

// ---------- tamaños ----------
export const VEHICLE_SIZES = {
  car: { L: 4.4, W: 1.9, H: 1.5 },
  van: { L: 5.2, W: 2.1, H: 2.1 },
  truck: { L: 7.5, W: 2.5, H: 3.0 },
  bus: { L: 11, W: 2.6, H: 3.2 },
  wreck: { L: 4.2, W: 1.9, H: 1.3 },
};
export const CONTAINER_SIZE = { L: 6.1, W: 2.44, H: 2.6 };
const CAR_COLORS = [0x7a2020, 0x2f4f6f, 0x3a5a3a, 0x8a8a8a, 0xb0a070, 0x9a7a1a, 0x6a2a6a, 0x4a5a6a, 0x5a1a1a, 0x8a6a2a, 0x2a2a3a, 0x1f4a4a, 0x7a7a2a, 0x3a3a3a, 0x8a2a2a, 0x6a6a7a];

// ======================================================================= DEFINICIÓN DE LOS NIVELES
// Tipo de cada manzana [fila norte->sur][columna oeste->este]
//  b = edificios · park/parking/construction/containers = patios abiertos · START = zona segura · EXT = extracción
const KINDS_1 = [
  ['b', 'b', 'b', 'b', 'b', 'EXT'],
  ['b', 'b', 'b', 'b', 'construction', 'b'],
  ['b', 'parking', 'b', 'containers', 'b', 'b'],
  ['b', 'b', 'park', 'parking', 'b', 'b'],
  ['b', 'construction', 'b', 'b', 'containers', 'b'],
  ['b', 'b', 'START', 'START', 'b', 'b'],
];
const KINDS_2 = [ // este nivel se ESPEJA: la extracción queda al noroeste
  ['b', 'b', 'b', 'b', 'b', 'EXT'],
  ['b', 'containers', 'b', 'b', 'b', 'b'],
  ['b', 'b', 'b', 'parking', 'construction', 'b'],
  ['b', 'park', 'b', 'b', 'b', 'b'],
  ['b', 'b', 'containers', 'b', 'parking', 'b'],
  ['b', 'b', 'START', 'START', 'b', 'b'],
];
const KINDS_3 = [ // extracción al norte (centro-este): hay que cruzar la ciudad en diagonal
  ['b', 'construction', 'b', 'EXT', 'b', 'b'],
  ['b', 'b', 'park', 'b', 'b', 'b'],
  ['containers', 'b', 'b', 'parking', 'b', 'construction'],
  ['b', 'parking', 'b', 'b', 'park', 'b'],
  ['b', 'b', 'construction', 'b', 'containers', 'b'],
  ['b', 'b', 'START', 'START', 'b', 'b'],
];

/**
 * Cada nivel: mapa + clima + dificultad.
 *  zombies = población viva (se mantiene: cada zombi eliminado reaparece tras `respawnDelay` s lejos del jugador)
 *  alertWindow = [min, max] segundos tras empezar en los que cada zombi empieza a cazar al jugador ([0, 0] = todos desde el primer instante).
 *  mix = [corte walker, corte runner] de un reparto aleatorio (el resto son lurker); speedMul = multiplicador de velocidad.
 */
export const LEVEL_SPECS = [
  {
    id: 1, name: 'CIUDAD ABANDONADA', subtitle: 'Cruza el centro hasta el recinto de rescate.', seed: 0, mirrorX: false, kinds: KINDS_1,
    zombies: 30, mix: [0.7, 0.88], speedMul: 1.0, respawnDelay: 14, ammoBoxes: 24, alertWindow: [0, 0],
    chokes: [[0, 80], [0, 28], [0, -30], [0, -80], [-55, 30], [-55, -80], [55, 80], [55, -30], [110, 30], [-110, -30], [110, -80], [-55, 130], [-110, 80], [55, 135]],
    theme: {
      fog: 0x2d2f38, fogDensity: 0.0125, hemiSky: 0x8d9bc0, hemiGround: 0x2b2a2e, hemiIntensity: 1.55, sun: 0xb7c4ff, sunIntensity: 1.35, moon: 0xdfe6ff,
      sky: [[0, '#06080f'], [0.35, '#121a2c'], [0.62, '#3a3a4a'], [0.78, '#7a5240'], [0.9, '#c07a4a'], [1, '#6a4a3a']],
    },
  },
  {
    id: 2, name: 'ZONA INDUSTRIAL', subtitle: 'Amanece entre contenedores y almacenes. Más zombis, más rápidos.', seed: 101, mirrorX: true, kinds: KINDS_2,
    zombies: 36, mix: [0.6, 0.86], speedMul: 1.05, respawnDelay: 12, ammoBoxes: 30, alertWindow: [0, 0],
    theme: {
      fog: 0x40382e, fogDensity: 0.0135, hemiSky: 0xc0a98d, hemiGround: 0x2e2a26, hemiIntensity: 1.5, sun: 0xffc890, sunIntensity: 1.5, moon: 0xffe3b0,
      sky: [[0, '#14110f'], [0.35, '#2a2320'], [0.62, '#5a4636'], [0.78, '#a56a3a'], [0.9, '#e69a4a'], [1, '#8a5a38']],
    },
  },
  {
    id: 3, name: 'BARRIO INFECTADO', subtitle: 'El foco de la infección: noche roja, un jefe colosal y un recinto en el extremo norte.', seed: 202, mirrorX: false, kinds: KINDS_3,
    zombies: 22, mix: [0.55, 0.84], speedMul: 1.08, respawnDelay: 16, ammoBoxes: 28, alertWindow: [0, 0],
    // JEFE FINAL: health = impactos que aguanta; cada `waveEvery` impactos recibidos invoca entre waveMin y waveMax zombis al azar
    // (de una reserva de `reserve`, sin cantidad fija: depende de cuánto daño le hagas).
    boss: { name: 'EL COLOSO', health: 24, waveEvery: 4, waveMin: 2, waveMax: 4, reserve: 36 },
    theme: {
      fog: 0x2e1618, fogDensity: 0.0155, hemiSky: 0xb07a80, hemiGround: 0x2a1c1e, hemiIntensity: 1.45, sun: 0xff9a9a, sunIntensity: 1.25, moon: 0xff9d8a,
      sky: [[0, '#0a0405'], [0.35, '#1f0a0e'], [0.62, '#42141a'], [0.78, '#7a2424'], [0.9, '#b8402a'], [1, '#5a1e1e']],
    },
  },
];
export const LEVEL_COUNT = LEVEL_SPECS.length;

// ======================================================================= GENERACIÓN
const blockRect = (ix, iz) => ({ x1: BLOCK_X[ix][0], x2: BLOCK_X[ix][1], z1: BLOCK_Z[iz][0], z2: BLOCK_Z[iz][1] });
const nearRoad = (v, roads, key, margin) => roads.some((r) => Math.abs(v - r[key]) < r.w / 2 + margin);
const inStartArea = (x, z) => z > 112 && Math.abs(x) < 30;

/** Divide un rectángulo en nx*nz solares separados por callejones de `gap` metros. */
function splitLots(x1, x2, z1, z2, nx, nz, gap, rng, hMin, hMax, inset = 1) {
  const lots = [];
  const wx = (x2 - x1 - 2 * inset - gap * (nx - 1)) / nx;
  const wz = (z2 - z1 - 2 * inset - gap * (nz - 1)) / nz;
  for (let i = 0; i < nx; i++) {
    for (let j = 0; j < nz; j++) {
      const bx1 = x1 + inset + i * (wx + gap);
      const bz1 = z1 + inset + j * (wz + gap);
      lots.push({ x1: bx1, x2: bx1 + wx, z1: bz1, z2: bz1 + wz, h: Math.round(hMin + rng() * (hMax - hMin)), style: Math.floor(rng() * 3) });
    }
  }
  return lots;
}

export const vehicleBox = (v) => {
  const s = VEHICLE_SIZES[v.t];
  const hx = (v.rot === 90 ? s.L : s.W) / 2, hz = (v.rot === 90 ? s.W : s.L) / 2;
  return { minX: v.x - hx, maxX: v.x + hx, minZ: v.z - hz, maxZ: v.z + hz, minY: 0, maxY: s.H };
};
export const barrierBox = (b) => ({
  minX: b.x - b.w / 2, maxX: b.x + b.w / 2, minZ: b.z - b.d / 2, maxZ: b.z + b.d / 2, minY: 0,
  maxY: b.t === 'jersey' ? 1.0 : b.t === 'sandbag' ? 1.1 : b.t === 'dumpster' ? 1.5 : 1.2,
});
export function containerBox(c) {
  const hx = (c.rot === 90 ? CONTAINER_SIZE.L : CONTAINER_SIZE.W) / 2, hz = (c.rot === 90 ? CONTAINER_SIZE.W : CONTAINER_SIZE.L) / 2;
  return { minX: c.x - hx, maxX: c.x + hx, minZ: c.z - hz, maxZ: c.z + hz, minY: 0, maxY: c.stacked ? CONTAINER_SIZE.H * 2 : CONTAINER_SIZE.H };
}

/** Muros del recinto de extracción (con el hueco de la entrada en el lado `gateSide`: 'west' o 'east'). */
export function extractionWalls(c, g) {
  const t = 0.4, H = 5;
  const sideWall = (x, gated) => (gated
    ? [{ minX: x - t, maxX: x + t, minZ: c.z1, maxZ: g.z1, minY: 0, maxY: H }, { minX: x - t, maxX: x + t, minZ: g.z2, maxZ: c.z2, minY: 0, maxY: H }]
    : [{ minX: x - t, maxX: x + t, minZ: c.z1, maxZ: c.z2, minY: 0, maxY: H }]);
  return [
    { minX: c.x1 - t, maxX: c.x2 + t, minZ: c.z2 - t, maxZ: c.z2 + t, minY: 0, maxY: H },            // sur
    { minX: c.x1 - t, maxX: c.x2 + t, minZ: c.z1 - t, maxZ: c.z1 + t, minY: 0, maxY: H },            // norte
    ...sideWall(c.x1, c.gateSide === 'west'),
    ...sideWall(c.x2, c.gateSide === 'east'),
  ];
}

function buildRaw(spec) {
  const S = spec.seed, kinds = spec.kinds;

  // ---- recinto de extracción (derivado de la manzana EXT) ----
  let extCompound = null;
  kinds.forEach((row, iz) => row.forEach((k, ix) => {
    if (k === 'EXT') { const r = blockRect(ix, iz); extCompound = { x1: r.x1 + 5, x2: r.x2 - 5, z1: r.z1 + 5, z2: r.z2 - 5, gateSide: 'west' }; }
  }));
  const c = extCompound;
  const extGate = { z1: c.z1 + 10, z2: c.z1 + 15 };                         // hueco de 5 m en el muro oeste
  const extraction = { x: c.x2 - 14, z: c.z1 + 16, radius: 5 };
  const helicopter = { x: c.x2 - 6, z: c.z1 + 6, L: 8, W: 2.6, H: 3.2 };
  const inExtArea = (x, z) => x > c.x1 - 10 && x < c.x2 + 10 && z > c.z1 - 10 && z < c.z2 + 10;
  const inExtCompound = (x, z, m = 0) => x > c.x1 - m && x < c.x2 + m && z > c.z1 - m && z < c.z2 + m;

  // ---- edificios ----
  const brng = mulberry32(20240613 + S);
  const buildings = [];
  for (let iz = 0; iz < BLOCK_Z.length; iz++) {
    for (let ix = 0; ix < BLOCK_X.length; ix++) {
      const kind = kinds[iz][ix], r = blockRect(ix, iz);
      if (kind === 'b') {
        const w = r.x2 - r.x1, d = r.z2 - r.z1;
        buildings.push(...splitLots(r.x1, r.x2, r.z1, r.z2, w > 60 ? 3 : w > 40 ? 2 : 1, d > 60 ? 3 : d > 40 ? 2 : 1, 2, brng, 12, 34));
      } else if (kind === 'START') {
        const left = ix === 2; // solo flancos: el centro es la zona segura
        buildings.push(...splitLots(left ? r.x1 : 22, left ? -22 : r.x2, r.z1, r.z2, 1, 2, 2, brng, 10, 22));
      }
    }
  }

  // ---- patios abiertos ----
  const yrng = mulberry32(777 + S);
  const yard = { vehicles: [], containers: [], trees: [], rubble: [], benches: [] };
  const ycolor = () => CAR_COLORS[Math.floor(yrng() * CAR_COLORS.length)];
  for (let iz = 0; iz < BLOCK_Z.length; iz++) {
    for (let ix = 0; ix < BLOCK_X.length; ix++) {
      const kind = kinds[iz][ix], r = blockRect(ix, iz);
      const w = r.x2 - r.x1, h = r.z2 - r.z1, cx = (r.x1 + r.x2) / 2, cz = (r.z1 + r.z2) / 2;
      if (kind === 'parking') {
        for (const z of [r.z1 + h * 0.25, r.z1 + h * 0.75]) {
          for (let x = r.x1 + 8; x <= r.x2 - 6; x += 7) {
            if (yrng() < 0.22) continue; // plazas vacías
            yard.vehicles.push({ t: yrng() < 0.2 ? 'van' : 'car', x, z, rot: 0, c: ycolor() });
          }
        }
      } else if (kind === 'containers') {
        for (const z of [r.z1 + 8, r.z2 - 8]) {
          for (let x = r.x1 + 9; x <= r.x2 - 8; x += 11) yard.containers.push({ x, z, rot: 90, c: ycolor(), stacked: yrng() < 0.4 });
        }
        yard.containers.push({ x: r.x1 + w * 0.3, z: cz, rot: 90, c: 0x7a3a1a, stacked: false }, { x: r.x1 + w * 0.72, z: cz, rot: 90, c: 0x2a5a5a, stacked: true });
      } else if (kind === 'construction') {
        yard.containers.push({ x: r.x1 + w * 0.2, z: r.z1 + h * 0.18, rot: 90, c: 0x9a6a1a, stacked: false }, { x: r.x1 + w * 0.65, z: r.z1 + h * 0.3, rot: 90, c: 0x3a5a7a, stacked: false }, { x: r.x1 + w * 0.8, z: r.z1 + h * 0.8, rot: 90, c: 0x5a3a3a, stacked: true });
        yard.rubble.push({ x: r.x1 + w * 0.3, z: r.z1 + h * 0.65, w: 5, d: 3.4, h: 1.3 }, { x: r.x1 + w * 0.75, z: r.z1 + h * 0.55, w: 3.6, d: 4, h: 1.1 }, { x: r.x1 + w * 0.45, z: r.z1 + h * 0.85, w: 3, d: 2.6, h: 0.9 });
      } else if (kind === 'park') {
        const fountain = { x: cx, z: cz, w: 5, d: 5, h: 1.2 };
        yard.rubble.push(fountain);
        for (let i = 0; i < 18; i++) {
          const x = r.x1 + 4 + yrng() * (w - 8), z = r.z1 + 4 + yrng() * (h - 8);
          if (Math.hypot(x - fountain.x, z - fountain.z) < 6) continue;
          yard.trees.push({ x, z, h: 4 + yrng() * 3 });
        }
        yard.benches.push({ x: cx + 8, z: cz, w: 1.8, d: 0.6 }, { x: cx - 8, z: cz + 6, w: 0.6, d: 1.8 }, { x: cx, z: cz - 9, w: 1.8, d: 0.6 });
      }
    }
  }

  // ---- vehículos abandonados en avenidas y calles (rot 0 = eje largo en Z, 90 = en X) ----
  const vrng = mulberry32(1337 + S);
  const vehicles = [];
  const pick = () => { const r = vrng(); return r < 0.55 ? 'car' : r < 0.7 ? 'van' : r < 0.8 ? 'truck' : r < 0.87 ? 'bus' : 'wreck'; };
  for (const a of AVENUES) {
    for (let z = -150; z < 150; z += 22 + vrng() * 14) {
      if (nearRoad(z, CROSS_STREETS, 'z', 9) || inStartArea(a.x, z) || inExtArea(a.x, z)) continue;
      vehicles.push({ t: pick(), x: a.x + (vrng() < 0.5 ? -1 : 1) * (2.4 + vrng() * 2), z, rot: 0, c: CAR_COLORS[Math.floor(vrng() * CAR_COLORS.length)] });
    }
  }
  for (const st of CROSS_STREETS) {
    for (let x = -150; x < 150; x += 24 + vrng() * 14) {
      if (nearRoad(x, AVENUES, 'x', 9) || inStartArea(x, st.z) || inExtArea(x, st.z)) continue;
      const t = pick() === 'bus' ? 'car' : pick();
      vehicles.push({ t, x, z: st.z + (vrng() < 0.5 ? -1 : 1) * (2.2 + vrng() * 2), rot: 90, c: CAR_COLORS[Math.floor(vrng() * CAR_COLORS.length)] });
    }
  }

  // ---- barreras ----
  const rng = mulberry32(4711 + S);
  const barriers = [];
  let chokes = spec.chokes;
  if (!chokes) { // retenes aleatorios a mitad de tramo de las avenidas
    const mids = [-135, -82.5, -27.5, 27.5, 82.5, 135];
    const cand = [];
    for (const a of AVENUES) for (const z of mids) if (!inStartArea(a.x, z) && !inExtArea(a.x, z)) cand.push([a.x, z]);
    for (let i = cand.length - 1; i > 0; i--) { const j = Math.floor(rng() * (i + 1)); [cand[i], cand[j]] = [cand[j], cand[i]]; }
    chokes = cand.slice(0, 14);
  }
  for (const [ax, z] of chokes) { // línea de barreras con un paso de 3 m en el centro
    const a = AVENUES.find((v) => v.x === ax);
    const segW = a.w / 2 - 1.5;
    barriers.push({ t: 'jersey', x: ax - 1.5 - segW / 2, z, w: segW, d: 0.7 }, { t: 'jersey', x: ax + 1.5 + segW / 2, z, w: segW, d: 0.7 });
  }
  const sz = SAFE_ZONE;
  barriers.push({ t: 'sandbag', x: -8.5, z: sz.z1, w: 7, d: 0.9 }, { t: 'sandbag', x: 8.5, z: sz.z1, w: 7, d: 0.9 });
  for (let i = 0; i < 70; i++) {
    const avenue = rng() < 0.55;
    let x, z;
    if (avenue) { const a = AVENUES[Math.floor(rng() * AVENUES.length)]; x = a.x + (rng() < 0.5 ? -1 : 1) * (a.w / 2 - 1.4); z = -150 + rng() * 300; if (nearRoad(z, CROSS_STREETS, 'z', 2)) continue; }
    else { const cs = CROSS_STREETS[Math.floor(rng() * CROSS_STREETS.length)]; z = cs.z + (rng() < 0.5 ? -1 : 1) * (cs.w / 2 - 1.4); x = -150 + rng() * 300; if (nearRoad(x, AVENUES, 'x', 2)) continue; }
    if (inStartArea(x, z) || inExtArea(x, z)) continue;
    barriers.push(rng() < 0.4 ? { t: 'dumpster', x, z, w: 2.4, d: 1.4 } : { t: 'crate', x, z, w: 1.4, d: 1.4 });
  }
  // interior del recinto: cobertura sin bloquear el camino de la puerta al helipuerto
  barriers.push({ t: 'jersey', x: c.x1 + 9, z: c.z2 - 9, w: 4, d: 0.7 }, { t: 'crate', x: c.x1 + 6, z: c.z1 + 6, w: 1.4, d: 1.4 }, { t: 'crate', x: c.x1 + 11, z: c.z1 + 4, w: 1.4, d: 1.4 }, { t: 'sandbag', x: c.x2 - 8, z: c.z2 - 6, w: 5, d: 0.8 });

  // ---- farolas ----
  const lamps = [];
  for (const a of AVENUES) {
    for (const side of [-1, 1]) {
      for (let z = -150 + (side > 0 ? 16 : 0); z < 150; z += 32) {
        const x = a.x + side * (a.w / 2 + 0.5);
        if (nearRoad(z, CROSS_STREETS, 'z', 1.5) || (z > SAFE_ZONE.z1 - 1 && Math.abs(x) < 22)) continue;
        lamps.push({ x, z, dir: -side });
      }
    }
  }

  // ---- colisionadores (los barriles se añaden después) ----
  const colliders = [];
  const add = (b, tag) => colliders.push({ ...b, tag });
  for (const b of buildings) add({ minX: b.x1, maxX: b.x2, minZ: b.z1, maxZ: b.z2, minY: 0, maxY: b.h }, 'building');
  for (const v of [...vehicles, ...yard.vehicles]) add(vehicleBox(v), 'vehicle');
  for (const b of barriers) add(barrierBox(b), 'barrier');
  for (const k of yard.containers) add(containerBox(k), 'container');
  for (const r of yard.rubble) add({ minX: r.x - r.w / 2, maxX: r.x + r.w / 2, minZ: r.z - r.d / 2, maxZ: r.z + r.d / 2, minY: 0, maxY: r.h }, 'rubble');
  for (const t of yard.trees) add({ minX: t.x - 0.35, maxX: t.x + 0.35, minZ: t.z - 0.35, maxZ: t.z + 0.35, minY: 0, maxY: t.h }, 'tree');
  for (const b of yard.benches) add({ minX: b.x - b.w / 2, maxX: b.x + b.w / 2, minZ: b.z - b.d / 2, maxZ: b.z + b.d / 2, minY: 0, maxY: 0.9 }, 'bench');
  for (const l of lamps) add({ minX: l.x - 0.2, maxX: l.x + 0.2, minZ: l.z - 0.2, maxZ: l.z + 0.2, minY: 0, maxY: 7 }, 'lamp');
  const t = 0.25; // zona segura: vallas (puerta abierta en el centro de la valla norte)
  add({ minX: sz.x1 - t, maxX: sz.x1 + t, minZ: sz.z1, maxZ: sz.z2 + t, minY: 0, maxY: 3 }, 'fence');
  add({ minX: sz.x2 - t, maxX: sz.x2 + t, minZ: sz.z1, maxZ: sz.z2 + t, minY: 0, maxY: 3 }, 'fence');
  add({ minX: sz.x1, maxX: sz.x2, minZ: sz.z2 - t, maxZ: sz.z2 + t, minY: 0, maxY: 3 }, 'fence');
  add({ minX: sz.x1, maxX: -12, minZ: sz.z1 - t, maxZ: sz.z1 + t, minY: 0, maxY: 3 }, 'fence');
  add({ minX: 12, maxX: sz.x2, minZ: sz.z1 - t, maxZ: sz.z1 + t, minY: 0, maxY: 3 }, 'fence');
  add({ minX: POLE.x - 0.15, maxX: POLE.x + 0.15, minZ: POLE.z - 0.15, maxZ: POLE.z + 0.15, minY: 0, maxY: 6 }, 'pole');
  for (const w of extractionWalls(extCompound, extGate)) add(w, 'wall');
  add({ minX: helicopter.x - helicopter.W / 2, maxX: helicopter.x + helicopter.W / 2, minZ: helicopter.z - helicopter.L / 2, maxZ: helicopter.z + helicopter.L / 2, minY: 0, maxY: helicopter.H }, 'helicopter');

  const freeAt = (x, z, r) => !colliders.some((k) => {
    const cx = Math.min(Math.max(x, k.minX), k.maxX), cz = Math.min(Math.max(z, k.minZ), k.maxZ);
    return (x - cx) ** 2 + (z - cz) ** 2 < r * r;
  });
  const inBounds = (x, z, m = 4) => x > WORLD.minX + m && x < WORLD.maxX - m && z > WORLD.minZ + m && z < WORLD.maxZ - m;
  const inSafe = (x, z) => x > SAFE_ZONE.x1 - 3 && x < SAFE_ZONE.x2 + 3 && z > SAFE_ZONE.z1 - 3;
  const streetPoint = (r) => {
    if (r() < 0.5) {
      const a = AVENUES[Math.floor(r() * AVENUES.length)];
      return { x: a.x + (r() - 0.5) * (a.w - 3), z: WORLD.minZ + 8 + r() * (WORLD.maxZ - WORLD.minZ - 16) };
    }
    const st = CROSS_STREETS[Math.floor(r() * CROSS_STREETS.length)];
    return { x: WORLD.minX + 8 + r() * (WORLD.maxX - WORLD.minX - 16), z: st.z + (r() - 0.5) * (st.w - 3) };
  };

  // ---- barriles con fuego (en las avenidas) y zonas de peligro (en los cruces) ----
  const frng = mulberry32(5150 + S);
  const fireBarrels = [];
  for (let tries = 0; tries < 4000 && fireBarrels.length < 10; tries++) {
    const a = AVENUES[Math.floor(frng() * AVENUES.length)];
    const x = a.x + (frng() < 0.5 ? -1 : 1) * (2.5 + frng() * 2), z = -150 + frng() * 300;
    if (inStartArea(x, z) || inExtArea(x, z) || !freeAt(x, z, 1.3) || fireBarrels.some((b) => Math.hypot(b.x - x, b.z - z) < 25)) continue;
    fireBarrels.push({ x: +x.toFixed(1), z: +z.toFixed(1) });
  }
  fireBarrels.push({ x: c.x1 + 14, z: c.z2 - 4 });                       // brasero junto al recinto
  for (const f of fireBarrels) add({ minX: f.x - 0.4, maxX: f.x + 0.4, minZ: f.z - 0.4, maxZ: f.z + 0.4, minY: 0, maxY: 1.0 }, 'barrel');
  const labels = ['PELIGRO', 'ZONA INFECTADA', 'BIOPELIGRO'];
  const hazards = [];
  for (let tries = 0; tries < 200 && hazards.length < 6; tries++) {
    const a = AVENUES[Math.floor(frng() * AVENUES.length)], st = CROSS_STREETS[Math.floor(frng() * CROSS_STREETS.length)];
    if (inStartArea(a.x, st.z) || inExtArea(a.x, st.z) || hazards.some((h) => h.x === a.x && h.z === st.z)) continue;
    hazards.push({ x: a.x, z: st.z, w: 11, d: 9, label: labels[hazards.length % 3] });
  }

  // ---- cajas de munición: repartidas por las calles, separadas ≥ 24 m ----
  const arng = mulberry32(9001 + S);
  const ammoBoxes = [{ weapon: 'rifle', x: 3.5, z: 123 }, { weapon: 'pistol', x: -3.5, z: 123 }]; // fuera de la puerta de la zona segura
  for (let tries = 0; tries < 8000 && ammoBoxes.length < spec.ammoBoxes; tries++) {
    const p = streetPoint(arng);
    if (!inBounds(p.x, p.z) || inSafe(p.x, p.z) || inExtCompound(p.x, p.z, 6) || !freeAt(p.x, p.z, 1.0)) continue;
    if (ammoBoxes.some((b) => Math.hypot(b.x - p.x, b.z - p.z) < 24)) continue;
    ammoBoxes.push({ weapon: arng() < 0.55 ? 'rifle' : 'pistol', x: +p.x.toFixed(1), z: +p.z.toFixed(1) });
  }

  // ---- zombis iniciales: guardianes del recinto, de las cajas y grupos en las calles (todos ≥ 90 m del inicio) ----
  const zrng = mulberry32(31337 + S);
  const zombieSpawns = [
    { x: c.x1 + 12, z: c.z2 - 9, type: 'walker' }, { x: c.x2 - 7, z: c.z2 - 9, type: 'runner' },
    { x: c.x1 + 9, z: c.z1 + 10, type: 'walker' }, { x: c.x1 + 22, z: c.z1 + 5, type: 'lurker' },
  ];
  const ztype = () => { const r = zrng(); return r < spec.mix[0] ? 'walker' : r < spec.mix[1] ? 'runner' : 'lurker'; };
  const ok = (x, z) => inBounds(x, z) && !inSafe(x, z) && !inExtCompound(x, z, 2)
    && Math.hypot(x - PLAYER_START.x, z - PLAYER_START.z) > 90 && freeAt(x, z, 0.6)
    && !zombieSpawns.some((o) => Math.hypot(o.x - x, o.z - z) < 3);
  for (const b of ammoBoxes.slice(2)) {
    if (zombieSpawns.length >= spec.zombies) break;
    if (zrng() > 0.5) continue;
    const ang = zrng() * Math.PI * 2, d = 5 + zrng() * 4;
    const x = b.x + Math.cos(ang) * d, z = b.z + Math.sin(ang) * d;
    if (ok(x, z)) zombieSpawns.push({ x: +x.toFixed(1), z: +z.toFixed(1), type: ztype() });
  }
  for (let tries = 0; tries < 8000 && zombieSpawns.length < spec.zombies; tries++) {
    const p = streetPoint(zrng);
    const n = 1 + Math.floor(zrng() * 3);
    for (let i = 0; i < n && zombieSpawns.length < spec.zombies; i++) {
      const x = p.x + (zrng() - 0.5) * 7, z = p.z + (zrng() - 0.5) * 7;
      if (ok(x, z)) zombieSpawns.push({ x: +x.toFixed(1), z: +z.toFixed(1), type: ztype() });
    }
  }

  // ---- jefe final: dentro del recinto, junto a la zona de extracción, y cajas de munición para la pelea ----
  let boss = null;
  if (spec.boss) {
    const cx = (c.x1 + c.x2) / 2;
    const cands = [[cx, c.z1 + 25], [cx - 4, c.z1 + 27], [cx + 4, c.z1 + 27], [cx, c.z1 + 29]];
    const spot = cands.find(([x, z]) => freeAt(x, z, 1.8) && Math.hypot(x - extraction.x, z - extraction.z) > 7) ?? cands[0];
    boss = { x: spot[0], z: spot[1], ...spec.boss };
    [[c.x1 + 5, c.z1 + 22, 'rifle'], [c.x2 - 5, c.z1 + 26, 'pistol'], [c.x1 + 6, c.z2 - 5, 'rifle'], [c.x2 - 5, c.z1 + 6, 'pistol']].forEach(([x, z, weapon]) => {
      if (freeAt(x, z, 1.0)) ammoBoxes.push({ weapon, x, z });
    });
  }

  // ---- puntos de reaparición (calles libres, fuera de la zona segura y del recinto) ----
  const rrng = mulberry32(777777 + S);
  const respawnPoints = [];
  for (let tries = 0; tries < 6000 && respawnPoints.length < 160; tries++) {
    const p = streetPoint(rrng);
    if (inBounds(p.x, p.z) && !inSafe(p.x, p.z) && !inExtCompound(p.x, p.z, 2) && freeAt(p.x, p.z, 0.7)) respawnPoints.push({ x: +p.x.toFixed(1), z: +p.z.toFixed(1) });
  }

  return {
    kinds, extCompound, extGate, extraction, helicopter, buildings, yard, vehicles, barriers, fireBarrels, hazards, lamps,
    colliders, ammoBoxes, zombieSpawns, respawnPoints, boss,
  };
}

/** Refleja el nivel en el eje X (el oeste pasa a ser el este): otro mapa con la misma cuadrícula de calles. */
function mirrorRaw(r) {
  const mx = (o) => ({ ...o, x: -o.x });
  const mrect = (b) => ({ ...b, x1: -b.x2, x2: -b.x1 });
  const mbox = (b) => ({ ...b, minX: -b.maxX, maxX: -b.minX });
  return {
    ...r,
    kinds: r.kinds.map((row) => [...row].reverse()),
    extCompound: { ...mrect(r.extCompound), gateSide: r.extCompound.gateSide === 'west' ? 'east' : 'west' },
    extraction: mx(r.extraction), helicopter: mx(r.helicopter),
    buildings: r.buildings.map(mrect),
    yard: { vehicles: r.yard.vehicles.map(mx), containers: r.yard.containers.map(mx), trees: r.yard.trees.map(mx), rubble: r.yard.rubble.map(mx), benches: r.yard.benches.map(mx) },
    vehicles: r.vehicles.map(mx), barriers: r.barriers.map(mx), fireBarrels: r.fireBarrels.map(mx), hazards: r.hazards.map(mx),
    lamps: r.lamps.map((l) => ({ ...l, x: -l.x, dir: -l.dir })),
    colliders: r.colliders.map(mbox), ammoBoxes: r.ammoBoxes.map(mx), zombieSpawns: r.zombieSpawns.map(mx), respawnPoints: r.respawnPoints.map(mx),
    boss: r.boss ? mx(r.boss) : null,
  };
}

const _levels = [];
/** Devuelve (y cachea) los datos completos del nivel `index` (0-based). */
export function getLevel(index = 0) {
  const i = Math.max(0, Math.min(LEVEL_COUNT - 1, index));
  if (!_levels[i]) {
    const spec = LEVEL_SPECS[i];
    const raw = buildRaw(spec);
    const data = spec.mirrorX ? mirrorRaw(raw) : raw;
    _levels[i] = {
      index: i, id: spec.id, name: spec.name, subtitle: spec.subtitle, spec, theme: spec.theme, safeZone: SAFE_ZONE, playerStart: PLAYER_START,
      ...data, walls: extractionWalls(data.extCompound, data.extGate),
    };
  }
  return _levels[i];
}

/** Copia de los colisionadores estáticos del nivel (los usan WorldBuilder, el juego y los tests). */
export function buildColliders(level = getLevel(0)) {
  return level.colliders.map((c) => ({ ...c }));
}
