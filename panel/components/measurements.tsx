import { STATUS_LABELS, type MeasureCard } from "@/lib/measurements";

/** Faz 4 ölçüm kartları. Sayılar yalnızca sonuç dosyalarından gelir. */
export function Measurements({ cards }: { cards: MeasureCard[] }) {
  return (
    <div className="grid gap-px border border-line bg-line sm:grid-cols-2 lg:grid-cols-3">
      {cards.map((card) => (
        <article key={card.id} className="bg-surface p-6">
          <header className="flex items-start justify-between gap-3">
            <h3 className="text-sm font-medium text-fg">{card.title}</h3>
            <span className="mono-label shrink-0 text-faint">{STATUS_LABELS[card.status]}</span>
          </header>
          {card.rows.length ? (
            <dl className="mt-4 space-y-2">
              {card.rows.map((row) => (
                <div key={row.label} className="flex justify-between gap-4 text-sm">
                  <dt className="text-muted">{row.label}</dt>
                  <dd className="font-mono text-fg tabular-nums">{row.value}</dd>
                </div>
              ))}
            </dl>
          ) : (
            <p className="mt-4 text-sm text-muted">Sonuç dosyası yok.</p>
          )}
          {card.note ? <p className="mt-4 font-mono text-xs leading-relaxed text-faint">{card.note}</p> : null}
        </article>
      ))}
    </div>
  );
}
