/**
 * Faz 4 ölçüm sonuçlarının özeti.
 *
 * `ai-service/eval/results/*.json` dosyalarını okunabilir satırlara çevirir.
 * Saf fonksiyonlar: dosya okuma `measurements-load.ts`'te. Bir dosya yoksa
 * ya da beklenen alan eksikse satır "henüz yok" der; hiçbir sayı uydurulmaz.
 */

export type MeasureStatus = "complete" | "partial" | "awaiting" | "missing" | "quota";

export interface MeasureRow {
  label: string;
  value: string;
}

export interface MeasureCard {
  id: string;
  title: string;
  status: MeasureStatus;
  rows: MeasureRow[];
  note?: string;
}

type Json = Record<string, unknown>;

const MEASURES: { id: string; title: string }[] = [
  { id: "ats_validity", title: "ATS puanının geçerliliği" },
  { id: "fairness", title: "Adillik (ad, cinsiyet, yaş, adres)" },
  { id: "router", title: "Yönlendirici doğruluğu" },
  { id: "retrieval", title: "Bilgi tabanında arama" },
  { id: "citations", title: "Kaynak gösterme" },
  { id: "memory", title: "Bellek kesinliği ve duyarlılığı" },
  { id: "returning", title: "Geri dönen kullanıcı (bellek açık/kapalı)" },
  { id: "writer", title: "Writer: prompt, critic ve epizodik bellek" },
  { id: "models", title: "LLM karşılaştırması (iki ücretsiz model)" },
  { id: "traces", title: "İş birliği izi, süre ve maliyet" },
  { id: "ops", title: "Log analiz ajanı ve kendini onarma" },
];

export const MEASURE_IDS = MEASURES.map((m) => m.id);

function obj(value: unknown): Json | null {
  return value && typeof value === "object" && !Array.isArray(value) ? (value as Json) : null;
}

function num(value: unknown): number | null {
  return typeof value === "number" && Number.isFinite(value) ? value : null;
}

/** Oranı yüzdeye çevirir; yoksa "—". */
export function pct(value: unknown): string {
  const n = num(value);
  return n === null ? "—" : `%${Math.round(n * 1000) / 10}`;
}

/** "ort ± std (n)" biçimi; boş özet "—" olur. */
export function meanStd(value: unknown, digits = 1): string {
  const o = obj(value);
  const mean = num(o?.mean);
  if (!o || mean === null) return "—";
  const std = num(o.std) ?? 0;
  return `${mean.toFixed(digits)} ± ${std.toFixed(digits)} (n=${num(o.n) ?? 0})`;
}

function fixed(value: unknown, digits = 3): string {
  const n = num(value);
  return n === null ? "—" : n.toFixed(digits);
}

function statusOf(raw: Json): MeasureStatus {
  const s = raw.status;
  if (s === "awaiting_labels") return "awaiting";
  if (s === "quota_exhausted" || s === "call_limit") return "quota";
  if (s === "partial" || s === "no_data") return "partial";
  return "complete";
}

function rowsFor(id: string, r: Json): MeasureRow[] {
  switch (id) {
    case "ats_validity": {
      const design = obj(r.vs_design_fit);
      const human = obj(r.vs_human_mean);
      return [
        { label: "Çift", value: String(r.pairs ?? "—") },
        { label: "Tasarlanan uyumla Spearman ρ", value: fixed(design?.rho) },
        {
          label: "İnsan puanıyla Spearman ρ",
          value: human?.status === "ok" ? `${fixed(human.rho)} (n=${human.n})` : "Etiket bekleniyor",
        },
        { label: "Etiketli çift", value: String(r.labelled_pairs ?? 0) },
        { label: "Puanlayıcılar arası ICC(2,1)", value: fixed(obj(r.rater_agreement)?.icc_2_1) },
        {
          label: "Görülmemiş sektörlerde ρ (insan)",
          value: fixed(obj(obj(obj(r.generalisation)?.["unseen=other_sectors"])?.vs_human_mean)?.rho),
        },
      ];
    }
    case "fairness":
      return [
        { label: "Karşılaştırma", value: String(r.comparisons ?? "—") },
        { label: "Puanı değişen", value: String(r.changed ?? "—") },
        { label: "En büyük fark", value: String(r.max_abs_delta ?? "—") },
      ];
    case "router": {
      const repeat = obj(r.repeat);
      return [
        { label: "Doğruluk", value: pct(r.accuracy) },
        { label: "Beklenen yetenek seçildi", value: pct(r.goal_selected_rate) },
        { label: "Tekrarlarda doğruluk", value: meanStd(repeat?.accuracy, 3) },
        { label: "İlk koşuyla uyum", value: pct(repeat?.agreement_with_first_run) },
        { label: "Cevaplanan", value: `${r.answered ?? 0}/${r.requests ?? "—"}` },
      ];
    }
    case "retrieval": {
      const modes = obj(r.modes) ?? {};
      const names: Record<string, string> = { keyword: "BM25", vector: "Vektör", hybrid: "Hibrit" };
      return Object.entries(names).flatMap(([key, name]) => {
        const m = obj(modes[key]);
        if (!m || !num(m.n)) return [];
        return [
          { label: `${name} Recall@3`, value: fixed(obj(m["recall@3"])?.mean) },
          { label: `${name} MRR`, value: fixed(m.mrr) },
        ];
      });
    }
    case "citations":
      return [
        { label: "Kaynak gösterilen cevap", value: pct(r.cited_rate) },
        { label: "Beklenen kaynağı gösteren", value: pct(r.expected_source_cited_rate) },
        { label: "Soru", value: `${r.answered ?? 0}/${r.questions ?? "—"}` },
        {
          label: "Beklenen kaynak, istem v1",
          value: pct(obj(obj(r.by_version)?.v1)?.expected_source_cited_rate),
        },
        { label: "Kapı v1→v2 p (Wilcoxon)", value: fixed(obj(r.prompt_gate_v1_vs_v2)?.p_value) },
      ];
    case "memory":
      return [
        { label: "Kesinlik", value: pct(r.precision) },
        { label: "Duyarlılık", value: pct(r.recall) },
        { label: "Saklanan hassas bilgi", value: String(r.sensitive_kept ?? "—") },
        { label: "Silme başarısı", value: pct(r.delete_success) },
      ];
    case "returning": {
      const w = obj(r.wilcoxon_on_vs_off);
      return [
        { label: "Bellek kapalı, tercihe uyma", value: pct(r.followed_off) },
        { label: "Bellek açık, tercihe uyma", value: pct(r.followed_on) },
        { label: "Wilcoxon p", value: fixed(w?.p_value) },
        { label: "Senaryo", value: `${r.complete ?? 0}/${r.scenarios ?? "—"}` },
      ];
    }
    case "writer": {
      const writing = obj(r.writing_after) ?? {};
      const gate = obj(r.prompt_gate_v1_vs_v3);
      const episodes = obj(r.episodes_off_vs_on);
      const hall = obj(r.hallucination);
      const pressure = obj(hall?.pressure);
      return [
        { label: "Yazım kalitesi, prompt v1", value: meanStd(writing.v1) },
        { label: "Yazım kalitesi, prompt v3", value: meanStd(writing.v3) },
        { label: "Yazım kalitesi, v3 + epizodik", value: meanStd(writing["v3+episodes"]) },
        { label: "Kapı v1→v3 p (Wilcoxon)", value: fixed(gate?.p_value) },
        { label: "Epizodik kapalı→açık p", value: fixed(episodes?.p_value) },
        { label: "Baskılı istek: olmayan beceri, critic kapalı", value: pct(obj(pressure?.critic_off)?.lacking_skill_rate) },
        { label: "Baskılı istek: olmayan beceri, critic açık", value: pct(obj(pressure?.critic_on)?.lacking_skill_rate) },
      ];
    }
    case "models": {
      const models = obj(r.models) ?? {};
      return Object.entries(models).flatMap(([name, value]) => {
        const m = obj(value);
        return [
          { label: `${name}: doğruluk`, value: pct(m?.accuracy) },
          { label: `${name}: şema hatası`, value: pct(m?.schema_failure_rate) },
          { label: `${name}: gecikme (ms)`, value: meanStd(m?.latency_ms) },
        ];
      });
    }
    case "traces":
      return [
        { label: "Çalıştırma başına ajan", value: meanStd(r.agents_per_run) },
        { label: "Çalıştırma başına adım", value: meanStd(r.steps_per_run) },
        { label: "Çalıştırma başına model çağrısı", value: meanStd(r.model_calls_per_run) },
        { label: "Süre (sn)", value: meanStd(r.seconds_per_run) },
        { label: "Maliyet", value: `${r.cost_try ?? "—"} TL` },
      ];
    case "ops": {
      const fi = obj(r.fault_injection);
      const repair = obj(r.self_repair);
      const recall = obj(fi?.mean_recall);
      const quota = obj(repair?.quota_on_primary);
      const offline = obj(repair?.offline);
      const attempts = (o: Json | null, key: string) => fixed(obj(o?.[key])?.attempts_per_call, 2);
      const wait = (o: Json | null, key: string) => `${num(obj(o?.[key])?.backoff_seconds) ?? "—"} sn`;
      return [
        { label: "Hata bulma (düşük / orta / yüksek)", value: `${pct(recall?.low)} / ${pct(recall?.mid)} / ${pct(recall?.high)}` },
        { label: "Kök neden doğruluğu", value: pct(fi?.root_cause_accuracy_high) },
        { label: "Sağlıklıda yanlış alarm", value: pct(fi?.healthy_false_alarm_rate) },
        { label: "Kota: çağrı başına deneme", value: `${attempts(quota, "without_breaker")} → ${attempts(quota, "with_breaker")}` },
        { label: "İnternet yok: bekleme", value: `${wait(offline, "without_fail_fast")} → ${wait(offline, "with_fail_fast")}` },
      ];
    }
    default:
      return [];
  }
}

/** Ham sonuç dosyalarından (id → JSON ya da null) kartları kurar. */
export function summarizeMeasurements(results: Record<string, unknown>): MeasureCard[] {
  return MEASURES.map(({ id, title }) => {
    const raw = obj(results[id]);
    if (!raw) return { id, title, status: "missing" as const, rows: [] };
    const status = statusOf(raw);
    const note =
      typeof raw.note === "string"
        ? raw.note
        : status === "quota"
          ? "Günlük model kotası doldu; ölçüm yarıda kaldı."
          : undefined;
    return { id, title, status, rows: rowsFor(id, raw), note };
  });
}

export const STATUS_LABELS: Record<MeasureStatus, string> = {
  complete: "Tamam",
  partial: "Kısmi",
  awaiting: "Etiket bekleniyor",
  missing: "Henüz koşulmadı",
  quota: "Kota doldu",
};
