import {
  CHECK_LABELS,
  SEVERITY_LABELS,
  STATE_LABELS,
  VERDICT_LABELS,
  duration,
  percent,
  type OpsReport,
  type OpsState,
  type Severity,
} from "@/lib/ops-report";

/**
 * Log analiz ajanının raporu. Sayılar yalnızca rapordan gelir; bileşen hiçbir
 * şey hesaplamaz, yalnızca gösterir.
 */

const STATE_TONE: Record<OpsState, string> = {
  healthy: "text-emerald-600 dark:text-emerald-400",
  degraded: "text-amber-600 dark:text-amber-400",
  down: "text-red-600 dark:text-red-400",
};

const SEVERITY_TONE: Record<Severity, string> = {
  critical: "border-red-500/60",
  warning: "border-amber-500/60",
  info: "border-line",
};

const CHECK_TONE: Record<string, string> = {
  ok: "bg-emerald-500",
  degraded: "bg-amber-500",
  down: "bg-red-500",
  off: "bg-faint",
};

function Stat({ label, value, note }: { label: string; value: string; note?: string }) {
  return (
    <div className="bg-surface p-5">
      <p className="mono-label text-faint">{label}</p>
      <p className="display mt-2 text-2xl text-fg tabular-nums">{value}</p>
      {note ? <p className="mt-1 text-xs text-muted">{note}</p> : null}
    </div>
  );
}

function Heading({ children }: { children: React.ReactNode }) {
  return <h2 className="eyebrow mb-4">{children}</h2>;
}

export function OpsReportView({ report }: { report: OpsReport }) {
  const { stats, quality } = report;
  const peak = Math.max(1, ...stats.hourly.map((h) => h.runs));
  // Uzun pencerede (30 gün) son 48 saat okunur; çubuklar tek tek görünür kalır.
  const hourly = stats.hourly.slice(-48);

  return (
    <div className="space-y-14">
      {/* Durum ve ajanın özeti */}
      <section className="border border-line bg-surface p-6 sm:p-8">
        <div className="flex flex-wrap items-baseline justify-between gap-3">
          <p className={`display text-3xl ${STATE_TONE[report.state]}`}>{STATE_LABELS[report.state]}</p>
          <p className="mono-label text-faint">
            {`${report.windowHours} saat · ${stats.runs} çalıştırma · ${report.generatedAt.replace("T", " ").slice(0, 16)}`}
          </p>
        </div>
        <p className="mt-5 max-w-3xl text-base leading-relaxed text-fg">{report.summary.text}</p>
        {report.summary.rootCause ? (
          <p className="mt-3 max-w-3xl text-sm text-muted">
            <span className="text-fg">Kök neden: </span>
            {report.summary.rootCause}
          </p>
        ) : null}
        {report.summary.priorities.length ? (
          <ol className="mt-4 list-decimal space-y-1 ps-5 text-sm text-muted">
            {report.summary.priorities.map((p) => (
              <li key={p}>{p}</li>
            ))}
          </ol>
        ) : null}
        <p className="mt-5 font-mono text-xs text-faint">
          {report.summary.source === "ai"
            ? "Özet: model, yalnızca aşağıdaki bulguları okuyarak yazdı."
            : "Özet: kurallarla yazıldı (model çağrısı yok)."}
          {report.economyMode ? " · Tasarruf modu açık." : ""}
        </p>
      </section>

      {/* Bağımlılıklar */}
      <section>
        <Heading>Bağımlılık kontrolleri</Heading>
        <div className="grid gap-px border border-line bg-line sm:grid-cols-2 lg:grid-cols-4">
          {report.checks.map((check) => (
            <div key={check.name} className="bg-surface p-5">
              <div className="flex items-center gap-2">
                <span aria-hidden="true" className={`h-2 w-2 rounded-full ${CHECK_TONE[check.status] ?? "bg-faint"}`} />
                <span className="text-sm font-medium text-fg">{CHECK_LABELS[check.name] ?? check.name}</span>
                <span className="mono-label ms-auto text-faint">{check.status}</span>
              </div>
              <p className="mt-2 text-xs leading-relaxed text-muted">{check.detail}</p>
              {check.latencyMs !== null ? (
                <p className="mt-1 font-mono text-xs text-faint">{duration(check.latencyMs)}</p>
              ) : null}
            </div>
          ))}
        </div>
      </section>

      {/* Sayılar */}
      <section>
        <Heading>Çalışma</Heading>
        <div className="grid gap-px border border-line bg-line sm:grid-cols-3 lg:grid-cols-5">
          <Stat label="Çalıştırma" value={String(stats.runs)} />
          <Stat label="Hatalı çalıştırma" value={percent(stats.errorRate)} note="en az bir ajan başarısız" />
          <Stat label="Süre p50" value={duration(stats.p50)} />
          <Stat label="Süre p95" value={duration(stats.p95)} />
          <Stat label="Model çağrısı / çalıştırma" value={stats.llmCallsPerRun.toFixed(1)} note={`${stats.retries} yeniden deneme`} />
        </div>
        {hourly.some((h) => h.runs) ? (
          <figure className="mt-6 border border-line p-5">
            <div className="flex h-24 items-end gap-px" role="img" aria-label="Saatlik çalıştırma ve hata sayısı">
              {hourly.map((h) => (
                <div key={h.hour} className="flex flex-1 flex-col justify-end" title={`${h.hour}: ${h.runs} çalıştırma, ${h.errors} hatalı`}>
                  <div className="bg-red-500/80" style={{ height: `${(h.errors / peak) * 96}px` }} />
                  <div className="bg-accent/70" style={{ height: `${((h.runs - h.errors) / peak) * 96}px` }} />
                </div>
              ))}
            </div>
            <figcaption className="mt-3 font-mono text-xs text-faint">
              Saatlik çalıştırmalar (son {hourly.length} saat) · kırmızı: hatalı
            </figcaption>
          </figure>
        ) : null}
      </section>

      {/* Bulgular */}
      <section>
        <Heading>{`Bulgular (${report.findings.length})`}</Heading>
        {report.findings.length ? (
          <ul className="space-y-3">
            {report.findings.map((f) => (
              <li key={f.id} className={`border-s-2 ${SEVERITY_TONE[f.severity]} bg-surface p-5`}>
                <div className="flex flex-wrap items-baseline gap-3">
                  <span className="mono-label text-faint">{SEVERITY_LABELS[f.severity]}</span>
                  <h3 className="text-sm font-medium text-fg">{f.title}</h3>
                </div>
                <dl className="mt-3 grid gap-2 text-sm sm:grid-cols-[7rem_1fr]">
                  <dt className="text-faint">Görülen</dt>
                  <dd className="text-muted">{f.evidence}</dd>
                  <dt className="text-faint">Olası neden</dt>
                  <dd className="text-muted">{f.cause}</dd>
                  <dt className="text-faint">Ne yapılmalı</dt>
                  <dd className="text-fg">{f.action}</dd>
                </dl>
              </li>
            ))}
          </ul>
        ) : (
          <p className="text-sm text-muted">Bulgu yok.</p>
        )}
      </section>

      {/* Kendini onarma */}
      <section>
        <Heading>Kendini onarma: alınan önlemler</Heading>
        {report.actions.length ? (
          <div className="overflow-x-auto border border-line">
            <table className="w-full text-sm">
              <thead className="bg-surface text-left">
                <tr className="mono-label text-faint">
                  <th className="p-3 font-normal">Önlem</th>
                  <th className="p-3 font-normal">Tür</th>
                  <th className="p-3 font-normal">Durum</th>
                  <th className="p-3 font-normal">Hata oranı önce → sonra</th>
                  <th className="p-3 font-normal">Sonuç</th>
                </tr>
              </thead>
              <tbody>
                {report.actions.map((a) => (
                  <tr key={a.id} className="border-t border-line align-top">
                    <td className="p-3 text-fg">{a.description}</td>
                    <td className="p-3 text-muted">{a.automatic ? "otomatik" : "iyileştirme kaydı"}</td>
                    <td className="p-3 font-mono text-xs text-muted">{a.status}</td>
                    <td className="p-3 font-mono text-xs text-muted tabular-nums">{`${percent(a.before)} → ${percent(a.after)}`}</td>
                    <td className="p-3 text-muted">{a.verdict ? (VERDICT_LABELS[a.verdict] ?? a.verdict) : "—"}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : (
          <p className="text-sm text-muted">Bu pencerede önlem gerektiren bulgu olmadı.</p>
        )}
      </section>

      {/* Ajanlar ve hata kodları */}
      <section className="grid gap-10 lg:grid-cols-[2fr_1fr]">
        <div>
          <Heading>Ajanlar (p95 süreye göre)</Heading>
          <div className="overflow-x-auto border border-line">
            <table className="w-full text-sm">
              <thead className="bg-surface text-left">
                <tr className="mono-label text-faint">
                  <th className="p-3 font-normal">Ajan</th>
                  <th className="p-3 font-normal">Adım</th>
                  <th className="p-3 font-normal">Hatalı</th>
                  <th className="p-3 font-normal">Tekrar</th>
                  <th className="p-3 font-normal">p50</th>
                  <th className="p-3 font-normal">p95</th>
                </tr>
              </thead>
              <tbody className="font-mono text-xs tabular-nums">
                {stats.agents.map((a) => (
                  <tr key={a.agent} className="border-t border-line">
                    <td className="p-3 font-sans text-sm text-fg">{a.agent}</td>
                    <td className="p-3 text-muted">{a.steps}</td>
                    <td className="p-3 text-muted">{a.failed}</td>
                    <td className="p-3 text-muted">{a.retries}</td>
                    <td className="p-3 text-muted">{duration(a.p50)}</td>
                    <td className="p-3 text-fg">{duration(a.p95)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
        <div>
          <Heading>Hata kodları</Heading>
          {stats.errorsByCode.length ? (
            <ul className="divide-y divide-line border border-line">
              {stats.errorsByCode.map((e) => (
                <li key={e.code} className="flex justify-between gap-4 p-3 text-sm">
                  <span className="text-muted">{e.label}</span>
                  <span className="font-mono text-fg tabular-nums">{e.count}</span>
                </li>
              ))}
            </ul>
          ) : (
            <p className="text-sm text-muted">Hata yok.</p>
          )}
          {stats.inputIssues.length ? (
            <>
              <p className="mono-label mt-6 mb-2 text-faint">Girdi sorunları (hata sayılmaz)</p>
              <ul className="divide-y divide-line border border-line">
                {stats.inputIssues.map((e) => (
                  <li key={e.code} className="flex justify-between gap-4 p-3 text-sm">
                    <span className="text-muted">{e.label}</span>
                    <span className="font-mono text-fg tabular-nums">{e.count}</span>
                  </li>
                ))}
              </ul>
            </>
          ) : null}
        </div>
      </section>

      {/* Kalite */}
      <section>
        <Heading>Kalite sinyalleri (ek model çağrısı yok)</Heading>
        <div className="grid gap-px border border-line bg-line sm:grid-cols-2 lg:grid-cols-4">
          <Stat
            label="Critic'in iddia sildiği yazım"
            value={percent(quality.criticCatchShare)}
            note={`${quality.writerRuns} Writer çalıştırması`}
          />
          <Stat
            label="Yazım puanı değişimi"
            value={quality.meanWritingGain === null ? "—" : quality.meanWritingGain.toFixed(1)}
            note="ortalama, sonra − önce"
          />
          <Stat label="Yönlendirici yedeğe düştü" value={percent(quality.routerFallbackShare)} />
          <Stat label="Boş dönen adım" value={percent(quality.emptyStepShare)} />
        </div>
      </section>

      {/* Son olaylar */}
      <section>
        <Heading>Son log olayları (uyarı ve hata)</Heading>
        {report.events.length ? (
          <ul className="max-h-80 overflow-y-auto border border-line font-mono text-xs">
            {[...report.events].reverse().map((e, i) => (
              <li key={`${e.ts}-${i}`} className="flex gap-3 border-b border-line p-2 last:border-0">
                <span className="shrink-0 text-faint">{e.ts.slice(11, 19)}</span>
                <span className={e.level === "error" || e.level === "critical" ? "text-red-500" : "text-amber-500"}>
                  {e.level}
                </span>
                <span className="shrink-0 text-faint">{e.logger}</span>
                <span className="break-words text-muted">{e.message}</span>
              </li>
            ))}
          </ul>
        ) : (
          <p className="text-sm text-muted">Bu süreçte uyarı veya hata kaydı yok.</p>
        )}
        <p className="mt-3 font-mono text-xs text-faint">
          Tam kayıt: ai-service/logs/service.jsonl (JSON satırları; e-posta, telefon ve anahtarlar maskelenir).
        </p>
      </section>
    </div>
  );
}
