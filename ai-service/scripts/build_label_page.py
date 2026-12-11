"""Build a one-file page for rating the 60 resume-posting pairs by hand.

The page hides the system score and the design fit, so the rating is blind.
Ratings stay in the browser; "CSV indir" saves a pairs.csv with the rater
column filled, to put in place of eval/datasets/pairs.csv.

    uv run --no-editable python scripts/build_label_page.py
"""

from __future__ import annotations

import csv
import html
import json
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT / "src"))

from cvai.evaluation import data  # noqa: E402

OUT = ROOT / "eval" / "labeling" / "index.html"
PAIRS = ROOT / "eval" / "datasets" / "pairs.csv"


SENIORITY = {"intern": "Stajyer", "junior": "Başlangıç", "mid": "Orta", "senior": "Kıdemli", "lead": "Lider"}
EDUCATION = {"high_school": "Lise", "associate": "Ön lisans", "bachelor": "Lisans", "master": "Yüksek lisans", "doctorate": "Doktora"}


def job_text(job) -> str:
    parts = [f"{job.title} · {job.company or ''}", job.summary or ""]
    if job.required_skills:
        parts.append("Gerekli: " + ", ".join(job.required_skills))
    if job.preferred_skills:
        parts.append("Tercihen: " + ", ".join(job.preferred_skills))
    if job.min_years_experience is not None:
        parts.append(f"En az {job.min_years_experience:g} yıl deneyim")
    if job.seniority:
        parts.append(f"Seviye: {SENIORITY.get(job.seniority.value, job.seniority.value)}")
    if job.education_level:
        level = EDUCATION.get(job.education_level.value, job.education_level.value)
        fields = ", ".join(job.education_fields or [])
        parts.append(f"Eğitim: {level}" + (f" ({fields})" if fields else ""))
    if job.responsibilities:
        parts.append("Görevler:\n- " + "\n- ".join(job.responsibilities))
    return "\n".join(p for p in parts if p)


def main() -> None:
    resumes, jobs = data.resumes(), data.jobs()
    with PAIRS.open(encoding="utf-8") as f:
        rows = list(csv.DictReader(f))
    items = [
        {
            "pair_id": r["pair_id"],
            "resume": resumes[r["resume_id"]]["text"],
            "job": job_text(jobs[r["job_slug"]]),
        }
        for r in rows
    ]
    header = list(rows[0].keys())
    page = TEMPLATE.replace("__ITEMS__", json.dumps(items, ensure_ascii=False)).replace(
        "__ROWS__", json.dumps(rows, ensure_ascii=False)
    ).replace("__HEADER__", json.dumps(header))
    OUT.parent.mkdir(parents=True, exist_ok=True)
    OUT.write_text(page, encoding="utf-8")
    print(OUT)


TEMPLATE = r"""<!DOCTYPE html>
<html lang="tr"><head><meta charset="utf-8"><title>CV–ilan uyum puanlama</title>
<style>
body{font-family:system-ui,sans-serif;margin:0;background:#fafaf7;color:#0e0e12}
header{position:sticky;top:0;background:#0e0e12;color:#fafaf7;padding:12px 20px;display:flex;gap:16px;align-items:center;flex-wrap:wrap;z-index:2}
header select,header button{font:inherit;padding:6px 10px}
main{max-width:1200px;margin:auto;padding:20px}
.cols{display:grid;grid-template-columns:1fr 1fr;gap:16px}
pre{white-space:pre-wrap;background:#fff;border:3px solid #0e0e12;padding:14px;margin:0;font:14px/1.5 ui-monospace,monospace;max-height:60vh;overflow:auto}
.scale{display:flex;gap:8px;margin:18px 0;flex-wrap:wrap}
.scale button{font:inherit;font-size:18px;padding:12px 16px;border:3px solid #0e0e12;background:#fff;cursor:pointer;min-width:150px;text-align:left}
.scale button.on{background:#7c3aed;color:#fff}
.nav{display:flex;gap:8px}
.nav button{font:inherit;padding:8px 14px}
@media(max-width:800px){.cols{grid-template-columns:1fr}}
</style></head><body>
<header>
 <strong>CV–ilan uyum puanlama</strong>
 <label>Puanlayan: <select id="rater"><option value="rater_1">rater_1</option><option value="rater_2">rater_2</option><option value="rater_3">rater_3</option></select></label>
 <span id="progress"></span>
 <button id="download">CSV indir</button>
</header>
<main>
 <p>Bu aday bu ilana ne kadar uygun? Sadece metne bakarak karar ver. 1–5 tuşlarıyla da puanlayabilirsin.</p>
 <h2 id="title"></h2>
 <div class="cols"><div><h3>CV</h3><pre id="resume"></pre></div><div><h3>İlan</h3><pre id="job"></pre></div></div>
 <div class="scale" id="scale"></div>
 <div class="nav"><button id="prev">← Önceki</button><button id="next">Sonraki →</button><button id="skip">İlk puanlanmamışa git</button></div>
</main>
<script>
const ITEMS=__ITEMS__, ROWS=__ROWS__, HEADER=__HEADER__;
const LABELS=["1 · Hiç uygun değil","2 · Az uygun","3 · Kısmen uygun","4 · Uygun","5 · Çok uygun"];
let i=0;
const rater=()=>document.getElementById("rater").value;
const key=()=>"cvai-labels-"+rater();
const load=()=>JSON.parse(localStorage.getItem(key())||"{}");
const save=v=>localStorage.setItem(key(),JSON.stringify(v));
function show(){
 const it=ITEMS[i], v=load();
 document.getElementById("title").textContent=`Çift ${i+1} / ${ITEMS.length} (${it.pair_id})`;
 document.getElementById("resume").textContent=it.resume;
 document.getElementById("job").textContent=it.job;
 const s=document.getElementById("scale"); s.innerHTML="";
 LABELS.forEach((t,k)=>{const b=document.createElement("button");b.textContent=t;if(v[it.pair_id]==k+1)b.className="on";b.onclick=()=>rate(k+1);s.appendChild(b)});
 document.getElementById("progress").textContent=`${Object.keys(v).length} / ${ITEMS.length} puanlandı`;
}
function rate(n){const v=load();v[ITEMS[i].pair_id]=n;save(v);if(i<ITEMS.length-1)i++;show();window.scrollTo(0,0)}
document.getElementById("prev").onclick=()=>{if(i>0)i--;show()};
document.getElementById("next").onclick=()=>{if(i<ITEMS.length-1)i++;show()};
document.getElementById("skip").onclick=()=>{const v=load();const k=ITEMS.findIndex(x=>!v[x.pair_id]);if(k>=0)i=k;show()};
document.getElementById("rater").onchange=show;
document.addEventListener("keydown",e=>{if(e.key>="1"&&e.key<="5")rate(+e.key);if(e.key==="ArrowRight")document.getElementById("next").click();if(e.key==="ArrowLeft")document.getElementById("prev").click()});
document.getElementById("download").onclick=()=>{
 const all={};["rater_1","rater_2","rater_3"].forEach(r=>all[r]=JSON.parse(localStorage.getItem("cvai-labels-"+r)||"{}"));
 const esc=x=>/[",\n]/.test(x)?'"'+x.replace(/"/g,'""')+'"':x;
 const lines=[HEADER.join(",")].concat(ROWS.map(r=>HEADER.map(h=>esc(String(h.startsWith("rater_")?(all[h][r.pair_id]??r[h]??""):(r[h]??"")))).join(",")));
 const a=document.createElement("a");a.href=URL.createObjectURL(new Blob([lines.join("\n")+"\n"],{type:"text/csv"}));a.download="pairs.csv";a.click();
};
show();
</script></body></html>
"""

if __name__ == "__main__":
    main()
