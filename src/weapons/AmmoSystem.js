/**
 * Munición independiente por arma (RF02) con CARGADOR y RESERVA.
 *  - Se dispara del cargador. Con R (o al disparar con el cargador vacío) se recarga desde la reserva.
 *  - Las cajas del escenario suman a la reserva (sin pasar el máximo total del arma).
 *  - `get()` devuelve las balas TOTALES (cargador + reserva); `mag()` y `reserve()` por separado.
 * Valores: CONFIG.WEAPONS[i].ammo = { initial, max, magazine, reloadTime }  (src/config.js).
 */
export class AmmoSystem {
  /** @param {Array<{id:string, ammo:{initial:number,max:number,magazine?:number}}>} weaponConfigs */
  constructor(weaponConfigs) {
    this.configs = new Map(weaponConfigs.map((w) => [w.id, w.ammo]));
    this.mags = new Map();
    this.reserves = new Map();
    this.reset();
  }

  reset() {
    for (const [id, a] of this.configs) {
      const mag = Math.min(this.magazineSize(id), a.initial);
      this.mags.set(id, mag);
      this.reserves.set(id, a.initial - mag);
    }
  }

  /** Tamaño del cargador (sin `magazine` configurado = el arma no recarga: todo es cargador). */
  magazineSize(id) {
    const a = this.configs.get(id);
    return a?.magazine ?? a?.max ?? 0;
  }

  reloadTime(id) {
    return this.configs.get(id)?.reloadTime ?? 1.5;
  }

  mag(id) { return this.mags.get(id) ?? 0; }
  reserve(id) { return this.reserves.get(id) ?? 0; }
  /** Balas totales (cargador + reserva). */
  get(id) { return this.mag(id) + this.reserve(id); }
  max(id) { return this.configs.get(id)?.max ?? 0; }

  /** ¿Hay una bala en el cargador? */
  canFire(id) { return this.mag(id) > 0; }

  /** Descuenta UNA bala del cargador. Devuelve false (y no hace nada) si el cargador está vacío. */
  consume(id) {
    if (!this.canFire(id)) return false;
    this.mags.set(id, this.mag(id) - 1);
    return true;
  }

  /** ¿Tiene sentido recargar? (cargador no lleno y queda reserva) */
  canReload(id) {
    return this.mag(id) < this.magazineSize(id) && this.reserve(id) > 0;
  }

  /** Pasa balas de la reserva al cargador. Devuelve cuántas se movieron. */
  reload(id) {
    if (!this.canReload(id)) return 0;
    const moved = Math.min(this.magazineSize(id) - this.mag(id), this.reserve(id));
    this.mags.set(id, this.mag(id) + moved);
    this.reserves.set(id, this.reserve(id) - moved);
    return moved;
  }

  isFull(id) {
    return this.get(id) >= this.max(id);
  }

  /** Suma balas a la reserva sin superar el máximo total. Devuelve cuántas se añadieron realmente. */
  add(id, amount) {
    const added = Math.max(0, Math.min(this.max(id) - this.get(id), amount));
    this.reserves.set(id, this.reserve(id) + added);
    return added;
  }
}
