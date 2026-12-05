import { gameRequest, wheelAngle } from './games';
import type { ListWheel } from './games';

const colors = ['#d4ae77', '#253541', '#aa8050', '#1e2b32', '#bd9564', '#30414d'];

export function watchListWheel(root: HTMLElement, initial: ListWheel | null) {
  const stage = root.querySelector<HTMLElement>('[data-list-stage]');
  const prizeStage = root.querySelector<HTMLElement>('[data-prize-stage]');
  const wheel = stage?.querySelector<HTMLElement>('[data-list-wheel]');
  const status = stage?.querySelector<HTMLElement>('[data-list-status]');
  const winners = stage?.querySelector<HTMLOListElement>('[data-list-winners]');
  const empty = stage?.querySelector<HTMLElement>('[data-no-winners]');
  const participants = stage?.querySelector<HTMLOListElement>('[data-participants]');
  const heading = root.querySelector<HTMLElement>('[data-wheel-heading]');
  const description = root.querySelector<HTMLElement>('[data-wheel-description]');
  if (!stage || !prizeStage || !wheel || !status || !winners || !empty || !participants || !heading || !description) return;
  let current: ListWheel | null = null;
  let angle = 0;
  let timer = 0;
  let reveal = 0;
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
    root.toggleAttribute('data-list-active', true);
    stage.hidden = false;
    prizeStage.hidden = true;
    heading.textContent = 'por lista';
    description.textContent = 'Sigue la ruleta y consulta los ganadores en orden.';
    const count = round.participants.length;
    if (fresh) {
      const step = 360 / count;
      const gradient = round.participants.map((_, i) => colors[i % colors.length] + ' ' + i * step + 'deg ' + (i + 1) * step + 'deg');
      wheel.style.background = 'conic-gradient(from ' + (-step / 2) + 'deg,' + gradient.join(',') + ')';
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

    window.clearTimeout(reveal);
    const last = round.draws.at(-1);
    const target = last ? wheelAngle(last.index, count) : 0;
    const animate = !fresh && !matchMedia('(prefers-reduced-motion: reduce)').matches;
    wheel.classList.toggle('is-spinning', animate);
    angle = animate ? angle + 1080 + ((target - angle % 360 + 360) % 360) : target;
    wheel.style.setProperty('--wheel-angle', angle + 'deg');
    const showResults = () => {
      const finished = round.draws.length >= (round.winningSpins.at(-1) ?? Infinity);
      const names = round.draws.filter(draw => draw.rank).map(draw => item(round.participants[draw.index]));
      empty.hidden = names.length > 0;
      winners.replaceChildren(...names);
      status.textContent = last ? 'Salida ' + round.draws.length + ' · ' + round.participants[last.index] +
        (last.rank ? ' · Puesto ' + last.rank : ' · Sin premio') + (finished ? ' · Ruleta finalizada' : '') :
        'Esperando el primer giro del administrador.';
    };
    if (animate) {
      status.textContent = 'Girando la ruleta…';
      reveal = window.setTimeout(showResults, 2350);
    } else showResults();
  };

  const poll = async () => {
    try {
      if (!document.hidden) {
        const { round } = await gameRequest<{ round: ListWheel | null }>('ruleta/lista');
        if (stopped) return;
        if (round) draw(round);
        else if (current) { location.reload(); return; }
      }
    } catch {
      // Keep the last confirmed round if the request fails.
    }
    if (!stopped) timer = window.setTimeout(poll, current ? 4500 : 15000);
  };

  if (initial) draw(initial);
  timer = window.setTimeout(poll, initial ? 4500 : 15000);
  document.addEventListener('astro:before-swap', () => {
    stopped = true;
    window.clearTimeout(timer);
    window.clearTimeout(reveal);
  }, { once: true });
}
