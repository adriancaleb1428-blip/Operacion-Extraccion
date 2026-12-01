/** Pantalla de victoria (RF08): "¡MISIÓN COMPLETADA! Has llegado a la zona de extracción." */
export class VictoryScreen {
  constructor({ onRestart, onNext, onMenu }) {
    this.root = document.getElementById('victory');
    this.stats = document.getElementById('victory-stats');
    this.next = document.getElementById('btn-victory-next');
    this.title = document.getElementById('victory-title');
    this.lead = document.getElementById('victory-lead');
    this.next.addEventListener('click', onNext);
    document.getElementById('btn-victory-restart').addEventListener('click', onRestart);
    document.getElementById('btn-victory-menu').addEventListener('click', onMenu);
  }

  show({ seconds, kills, shots, level = 1, total = 1, levelName = '', hasNext = false }) {
    const m = Math.floor(seconds / 60), s = Math.floor(seconds % 60).toString().padStart(2, '0');
    this.stats.textContent = `Nivel ${level} de ${total} (${levelName}) · Tiempo: ${m}:${s} · Zombis eliminados: ${kills} · Disparos: ${shots}`;
    this.next.classList.toggle('hidden', !hasNext);
    this.lead.textContent = hasNext ? 'Has llegado a la zona de extracción. ¡Hay más infectados esperando en el siguiente nivel!' : 'Has llegado a la zona de extracción. ¡Campaña completada: los 3 niveles superados!';
    this.title.textContent = hasNext ? '¡MISIÓN COMPLETADA!' : '¡MISIÓN COMPLETADA!';
    this.root.classList.remove('hidden');
    (hasNext ? this.next : document.getElementById('btn-victory-restart')).focus({ preventScroll: true });
  }

  hide() {
    this.root.classList.add('hidden');
  }
}
