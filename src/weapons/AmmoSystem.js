/**
 * Munición independiente por arma (RF02) con CARGADOR y RESERVA.
 *  - Se dispara del cargador. Con R (o al disparar con el cargador vacío) se recarga desde la reserva.
 *  - Las cajas del escenario suman a la reserva hasta `reserveMax` (fusil 120, pistola 60).
 *  - `get()` devuelve las balas TOTALES (cargador + reserva); `mag()` y `reserve()` por separado.
 * Valores: CONFIG.WEAPONS[i].ammo = { magazine, reserveInitial, reserveMax, reloadTime }  (src/config.js).
 */
export class AmmoSystem {
  /** @param {Array<{id:string, ammo:{magazine:number, reserveInitial:number, reserveMax:number, reloadTime?:number}}>} weaponConfigs */
  constructor(weaponConfigs) {
    this.configs = new Map(weaponConfigs.map((w) => [w.id, w.ammo]));
    this.mags = new Map();
    this.reserves = new Map();
    this.reset();
  }

  reset() {
    for (const [id, a] of this.configs) {
      this.mags.set(id, a.magazine);                                   // empiezas con el cargador lleno
      this.reserves.set(id, Math.min(a.reserveInitial ?? 0, a.reserveMax));
    }
  }

  magazineSize(id) { return this.configs.get(id)?.magazine ?? 0; }
  reloadTime(id) { return this.configs.get(id)?.reloadTime ?? 1.5; }
  /** Tope de la reserva (munición guardada). */
  max(id) { return this.configs.get(id)?.reserveMax ?? 0; }

  mag(id) { return this.mags.get(id) ?? 0; }
  reserve(id) { return this.reserves.get(id) ?? 0; }
  /** Balas totales (cargador + reserva). */
  get(id) { return this.mag(id) + this.reserve(id); }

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

  /** ¿La reserva está llena? (entonces una caja no se puede recoger). */
  isFull(id) {
    return this.reserve(id) >= this.max(id);
  }

  /** Suma balas a la reserva sin superar `reserveMax`. Devuelve cuántas se añadieron realmente. */
  add(id, amount) {
    const added = Math.max(0, Math.min(this.max(id) - this.reserve(id), amount));
    this.reserves.set(id, this.reserve(id) + added);
    return added;
  }
}
