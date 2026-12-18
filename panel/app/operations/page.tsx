import type { Metadata } from "next";

import { OpsReportView } from "@/components/ops-report";
import { OPS_SNAPSHOT_RELATIVE_PATH, loadOpsReport } from "@/lib/ops-load";

export const metadata: Metadata = {
  title: "Sistem sağlığı",
  description: "Log analiz ajanının raporu: hatalar, yavaşlık, bağımlılıklar ve alınan önlemler.",
};

// Her istekte yeniden okunur: sağlık raporu önbellekten gösterilmez.
export const dynamic = "force-dynamic";

export default async function OperationsPage() {
  const loaded = await loadOpsReport({
    baseUrl: process.env.OPS_API_URL?.trim() || null,
    token: process.env.CVAI_SERVICE_TOKEN?.trim() || null,
  });

  return (
    <>
      <section className="relative overflow-hidden border-b border-line">
        <div aria-hidden="true" className="grid-texture" />
        <div className="relative mx-auto max-w-6xl px-5 pt-20 pb-14 sm:px-8 sm:pt-24 sm:pb-16">
          <p className="eyebrow reveal">Log analiz ajanı</p>
          <h1 className="display reveal mt-6 text-4xl text-fg sm:text-5xl">Sistem sağlığı</h1>
          <p className="reveal mt-6 max-w-2xl text-base leading-relaxed text-muted" style={{ animationDelay: "120ms" }}>
            Her çalıştırma anonim olarak kaydedilir. Ajan bu kayıtları, log olaylarını ve canlı bağımlılık
            kontrollerini okur; sorunu bulur, nedenini söyler, uygun önlemi kendisi alır ve önlemin işe yarayıp
            yaramadığını bir sonraki analizde ölçer.
          </p>
        </div>
      </section>

      <section>
        <div className="mx-auto max-w-6xl px-5 py-16 sm:px-8 sm:py-20">
          {loaded.origin !== "live" ? (
            <p className="mb-8 border border-dashed border-line p-4 font-mono text-xs leading-relaxed text-faint">
              {loaded.liveError ? `${loaded.liveError} ` : ""}
              {loaded.origin === "snapshot"
                ? `Son anlık görüntü gösteriliyor: ${OPS_SNAPSHOT_RELATIVE_PATH} (scripts/ops_report.py).`
                : `Anlık görüntü de yok. Üretmek için: cd ai-service && uv run --no-editable python scripts/ops_report.py`}
            </p>
          ) : null}
          {loaded.origin === "none" ? null : <OpsReportView report={loaded.report} />}
        </div>
      </section>
    </>
  );
}
