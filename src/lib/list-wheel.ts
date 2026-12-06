import { gameRequest, wheelAngle } from './games';
import type { ListWheel } from './games';

const colors = ['#d4ae77', '#253541', '#aa8050', '#1e2b32', '#bd9564', '#30414d'];
const spinDuration = 1200;

export function watchListWheel(root: HTMLElement) {
  const stage = root.querySelector<HTMLElement>('[data-list-stage]');
  const availability = root.querySelector<HTMLElement>('[data-list-availability]');
  const wheel = stage?.querySelector<HTMLElement>('[data-list-wheel]');
  const result = stage?.querySelector<HTMLElement>('[data-list-result]');
  const verdict = result?.querySelector<HTMLElement>('[data-list-verdict]');
  const name = result?.querySelector<HTMLElement>('[data-list-name]');
  const status = stage?.querySelector<HTMLElement>('[data-list-status]');
  const winners = stage?.querySelector<HTMLOListElement>('[data-list-winners]');
  const empty = stage?.querySelector<HTMLElement>('[data-no-winners]');
  const participants = stage?.querySelector<HTMLOListElement>('[data-participants]');
  if (!stage || !availability || !wheel || !result || !verdict || !name || !status || !winners || !empty || !participants) return;
  let current: ListWheel | null = null;
  let angle = 0;
  let timer = 0;
  let motion: Animation | undefined;
  let polling = false;
  let stopped = false;

  function item(text: string) {
    const li = document.createElement('li');
    li.textContent = text;
    return li;
  }

  const draw = (round: ListWheel) => {
    if (current?.roundId === round.roundId && current.draws.length === round.draws.length) return;
    const fresh = current?.roundId !== round.roundId;
    current = round;
    availability.textContent = '';
    stage.hidden = false;
    const count = round.participants.length;
    if (fresh) {
      const step = 360 / count;
      wheel.style.setProperty('--sector-size', step + 'deg');
      wheel.toggleAttribute('data-dense', count > 24);
      wheel.replaceChildren(...round.participants.map((name, index) => {
        const sector = document.createElement('span');
        sector.className = 'game-wheel-sector';
        sector.style.setProperty('--sector', index * step + 'deg');
        const label = document.createElement('span');
        label.textContent = count <= 12 ? name : String(index + 1);
        sector.append(label);
        return sector;
      }));
      participants.replaceChildren(...round.participants.map(item));
    }

    motion?.cancel();
    const last = round.draws.at(-1);
    const target = last ? wheelAngle(last.index, count) : 0;
    const animate = !fresh && !matchMedia('(prefers-reduced-motion: reduce)').matches;
    const origin = angle;
    angle = target;
    wheel.style.setProperty('--wheel-angle', target + 'deg');
    const showResults = () => {
      if (stopped || current !== round) return;
      const finished = round.draws.length >= (round.winningSpins.at(-1) ?? Infinity);
      const winning = round.draws.filter(draw => draw.rank);
      const winningIndexes = new Set(winning.map(draw => draw.index));
      const step = 360 / count;
      const sectors = Array.from(wheel.children);
      const gradient = sectors.map((sector, index) => {
        const won = winningIndexes.has(index);
        sector.toggleAttribute('data-winner', won);
        sector.toggleAttribute('data-selected', last?.index === index);
        const color = won ? (last?.index === index ? '#f5d787' : '#d7ab5e') : colors[index % colors.length];
        return `${color} ${index * step}deg ${(index + 1) * step}deg`;
      });
      wheel.style.background = `conic-gradient(from ${-step / 2}deg,${gradient.join(',')})`;
      empty.hidden = winning.length > 0;
      winners.replaceChildren(...winning.map(draw => {
        const row = item(round.participants[draw.index]);
        const position = document.createElement('span');
        position.textContent = 'Puesto ' + draw.rank;
        row.prepend(position);
        return row;
      }));
      result.dataset.outcome = last ? (last.rank ? 'winner' : 'none') : 'waiting';
      verdict.hidden = name.hidden = !last;
      if (last) {
        verdict.textContent = last.rank ? 'Ganador · Puesto ' + last.rank : 'Sin premio';
        name.textContent = round.participants[last.index];
      }
      status.textContent = last ? 'Salida ' + round.draws.length + (finished ? ' · Ruleta finalizada' : '') :
        'Esperando el primer giro del administrador.';
    };
    if (!animate) { showResults(); return; }
    result.dataset.outcome = 'waiting';
    verdict.hidden = name.hidden = true;
    wheel.querySelector('[data-selected]')?.removeAttribute('data-selected');
    status.textContent = 'Girando la ruleta…';
    const end = origin + 720 + (target - origin + 360) % 360;
    motion = wheel.animate([{ transform: `rotate(${origin}deg)` }, { transform: `rotate(${end}deg)` }], {
      duration: spinDuration, easing: 'cubic-bezier(.16,.72,.21,1)'
    });
    void motion.finished.then(showResults, () => {});
  };

  const poll = async () => {
    window.clearTimeout(timer);
    if (stopped || polling || document.hidden) return;
    polling = true;
    let interval = 8000;
    try {
      const { round } = await gameRequest<{ round: ListWheel | null }>('ruleta/lista');
      if (stopped) return;
      if (round) {
        draw(round);
        interval = round.draws.length < (round.winningSpins.at(-1) ?? 0) ? 1500 : 4500;
      } else {
        motion?.cancel();
        current = null;
        stage.hidden = true;
        if (availability.textContent !== 'Aún no hay un sorteo por nombres publicado.') {
          availability.textContent = 'Aún no hay un sorteo por nombres publicado.';
        }
      }
    } catch {
      if (!stopped && !current) availability.textContent = 'No pudimos consultar el sorteo. Volveremos a intentarlo.';
    } finally {
      polling = false;
      if (!stopped && !document.hidden) timer = window.setTimeout(poll, interval);
    }
  };

  document.addEventListener('visibilitychange', poll);
  document.addEventListener('astro:before-swap', () => {
    stopped = true;
    window.clearTimeout(timer);
    motion?.cancel();
    document.removeEventListener('visibilitychange', poll);
  }, { once: true });
  void poll();
}
