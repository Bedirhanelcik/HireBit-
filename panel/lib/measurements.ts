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
  { id: "traces", title: "İş birliği izi, süre ve maliyet" },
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
      const gain = obj(r.match_gain) ?? {};
      const gate = obj(r.prompt_gate_v1_vs_v2);
      const episodes = obj(r.episodes_off_vs_on);
      const hall = obj(r.hallucination);
      return [
        { label: "Puan artışı v1", value: meanStd(gain.v1) },
        { label: "Puan artışı v2", value: meanStd(gain.v2) },
        { label: "Puan artışı v1 + epizodik", value: meanStd(gain["v1+episodes"]) },
        { label: "Kapı v1→v2 p", value: fixed(gate?.p_value) },
        { label: "Epizodik kapalı→açık p", value: fixed(episodes?.p_value) },
        { label: "Kaynaksız iddia, critic kapalı", value: pct(obj(hall?.critic_off)?.unsupported_rate) },
        { label: "Kaynaksız iddia, critic açık", value: pct(obj(hall?.critic_on)?.unsupported_rate) },
      ];
    }
    case "traces":
      return [
        { label: "Çalıştırma başına ajan", value: meanStd(r.agents_per_run) },
        { label: "Çalıştırma başına adım", value: meanStd(r.steps_per_run) },
        { label: "Çalıştırma başına model çağrısı", value: meanStd(r.model_calls_per_run) },
        { label: "Süre (sn)", value: meanStd(r.seconds_per_run) },
        { label: "Maliyet", value: `${r.cost_try ?? "—"} TL` },
      ];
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
