import { cloudImage } from '../lib/cloud-image';
import { haircutDate, haircutWeekLabel, type groupHaircuts } from '../lib/haircut-weeks';

export default function HaircutWeekGrid({ weeks, onSelect }: {
  weeks: ReturnType<typeof groupHaircuts>;
  onSelect: (photoId: string) => void;
}) {
  return weeks.map(([start, items]) => <section className="cut-week" key={start} aria-labelledby={'cut-week-' + start}>
    <div className="cut-week-heading">
      <h3 id={'cut-week-' + start}>{haircutWeekLabel(start)}</h3>
      <p>{items.length === 1 ? '1 foto' : `${items.length} fotos`}</p>
    </div>
    <div className="cut-week-grid">
      {items.map((photo, index) => <button type="button" className="cut-thumbnail" key={photo.id} onClick={() => onSelect(photo.id)}
        aria-label={`Abrir foto ${index + 1} de la semana ${haircutWeekLabel(start)}`}>
        <img src={cloudImage(photo.imageUrl, 600)} alt="" loading="lazy" decoding="async"
          onError={event => { if (event.currentTarget.src !== photo.imageUrl) event.currentTarget.src = photo.imageUrl; }} />
        {photo.createdAt > 0 && <span>{haircutDate.format(photo.createdAt)}</span>}
      </button>)}
    </div>
  </section>);
}
