"""Builds the fictional resumes and the 60 resume-job pairs for evaluation.

Every person here is invented. Run: uv run --no-editable python scripts/build_eval_datasets.py
Outputs eval/datasets/resumes.json and eval/datasets/pairs.csv. The pair file
has empty rater columns for the group to fill in (1-5 fit), and a `design_fit`
column: the fit each pair was built to have. That is a construction label, not
a human judgement, and the results keep the two apart.
"""

from __future__ import annotations

import csv
import json
import uuid
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
OUT = ROOT / "eval" / "datasets"
from_jobs_namespace = uuid.UUID("0a5f3c52-6f0e-4f0c-9a51-cf8f3d0c7a11")  # cvai.jobs._ID_NAMESPACE
_JOB_NAMESPACE = from_jobs_namespace

# id, language, sector group, name, city, degree, field, school,
# roles [(title, company, start, end, [bullets])], projects [(name, [bullets])], skills,
# pairs [(job slug, design fit 1-5)]
PERSONAS = [
    ("p01", "tr", "software", "Ece Yalınkaya", "İstanbul", "Lisans", "Bilgisayar Mühendisliği", "Boğaziçi Teknik Üniversitesi",
     [("Backend Geliştirici", "Kuzeyrüzgârı Yazılım", "03/2022", "Halen",
       ["Python ve FastAPI ile 12 REST API servisi geliştirdim.", "PostgreSQL sorgularını iyileştirip yanıt süresini %35 kısalttım.", "Git ile kod inceleme sürecini yürüttüm."])],
     [], ["Python", "FastAPI", "REST API", "PostgreSQL", "Git", "Docker"],
     [("backend-gelistirici", 5), ("stajyer-yazilim", 2), ("muhasebe-uzmani", 1)]),
    ("p02", "tr", "software", "Mert Sarıçam", "Ankara", "Lisans", "Yazılım Mühendisliği", "Anadolu Bilim Üniversitesi",
     [("Frontend Geliştirici", "Pusula Dijital", "06/2021", "Halen",
       ["React ve TypeScript ile müşteri paneli geliştirdim.", "Sayfa yüklenme süresini 4 saniyeden 1,5 saniyeye indirdim.", "CSS bileşen kütüphanesi kurdum."])],
     [], ["JavaScript", "TypeScript", "React", "CSS", "Git", "Figma"],
     [("frontend-gelistirici", 5), ("tam-yigin-gelistirici", 4), ("depo-sorumlusu", 1)]),
    ("p03", "tr", "software", "Zeynep Akdoğan", "İzmir", "Lisans", "Bilgisayar Mühendisliği", "Ege Kıyı Üniversitesi",
     [],
     [("Kampüs etkinlik uygulaması", ["Python ve Flask ile 300 öğrencinin kullandığı bir uygulama yazdım.", "Git ile 4 kişilik ekipte çalıştım."])],
     ["Python", "Git", "SQL", "HTML"],
     [("stajyer-yazilim", 5), ("backend-gelistirici", 3), ("kidemli-backend", 1)]),
    ("p04", "tr", "software", "Kaan Erenoğlu", "İstanbul", "Yüksek Lisans", "Bilgisayar Mühendisliği", "Marmara Kıyı Üniversitesi",
     [("Kıdemli Yazılım Mühendisi", "Demirağ Bankacılık Teknolojileri", "01/2016", "Halen",
       ["Java ve Spring Boot ile ödeme altyapısını tasarladım.", "Kafka ile günde 2 milyon olayı işleyen akış kurdum.", "6 kişilik ekibe teknik liderlik yaptım."])],
     [], ["Java", "Spring Boot", "Kafka", "PostgreSQL", "Mikroservis mimarisi", "Kubernetes"],
     [("kidemli-backend", 5), ("stajyer-yazilim", 1), ("backend-gelistirici", 3)]),
    ("p05", "tr", "software", "Selin Uçar", "Bursa", "Lisans", "Bilgisayar Mühendisliği", "Uludağ Vadisi Üniversitesi",
     [("Sistem Yöneticisi", "Ilgaz Bulut", "02/2020", "Halen",
       ["Linux sunucularda Docker ve Kubernetes ile dağıtım yaptım.", "CI/CD hattı kurarak yayın süresini %60 azalttım."])],
     [], ["Linux", "Docker", "Kubernetes", "CI/CD", "Bash", "Terraform"],
     [("devops-muhendisi", 5), ("backend-gelistirici", 3), ("grafik-tasarimci", 1)]),
    ("p06", "tr", "software", "Deniz Tokgöz", "Eskişehir", "Lisans", "Matematik Mühendisliği", "Porsuk Üniversitesi",
     [("Test Stajyeri", "Mavikanat Yazılım", "06/2025", "09/2025",
       ["Selenium ile 80 otomatik test senaryosu yazdım.", "SQL ile test verisi hazırladım."])],
     [], ["Test otomasyonu", "Selenium", "SQL", "Git"],
     [("test-muhendisi", 5), ("veri-analisti", 3), ("santiye-sefi", 1)]),
    ("p07", "tr", "data", "Burak Ilıcalı", "Ankara", "Yüksek Lisans", "İstatistik", "Başkent Ova Üniversitesi",
     [("Veri Bilimci", "Turna Analitik", "09/2022", "Halen",
       ["Python ve makine öğrenmesi ile müşteri kaybı modeli kurdum; isabet %18 arttı.", "SQL ile 40 milyon satırlık veriyi hazırladım."])],
     [], ["Python", "Makine öğrenmesi", "SQL", "İstatistik", "Pandas"],
     [("veri-bilimci", 5), ("veri-analisti", 4), ("hasta-kabul", 1)]),
    ("p08", "tr", "data", "Elif Karahan", "İzmir", "Lisans", "İşletme", "Körfez Üniversitesi",
     [("Raporlama Uzmanı", "Ege Perakende", "07/2023", "Halen",
       ["Excel ve SQL ile haftalık satış raporlarını otomatikleştirdim.", "Power BI ile 5 yönetici panosu hazırladım."])],
     [], ["SQL", "Excel", "Power BI", "Veri görselleştirme"],
     [("veri-analisti", 5), ("finans-analisti", 3), ("oyun-gelistirici", 1)]),
    ("p09", "tr", "marketing", "Aslı Demirbağ", "İstanbul", "Lisans", "Halkla İlişkiler", "Haliç Kıyısı Üniversitesi",
     [("Sosyal Medya Uzmanı", "Lale Ajans", "04/2022", "Halen",
       ["Google Ads kampanyalarıyla tıklama maliyetini %22 düşürdüm.", "4 markanın sosyal medya hesaplarını yönettim."])],
     [], ["Dijital pazarlama", "Google Ads", "Sosyal medya yönetimi", "Google Analytics", "İçerik yazarlığı"],
     [("dijital-pazarlama", 5), ("seo-uzmani", 4), ("kidemli-backend", 1)]),
    ("p10", "tr", "marketing", "Onur Başaran", "Antalya", "Ön Lisans", "Grafik Tasarım", "Akdeniz Meslek Yüksekokulu",
     [("Grafik Tasarımcı", "Turkuaz Reklam", "01/2024", "Halen",
       ["Adobe Photoshop ve Illustrator ile 120 kampanya görseli hazırladım."])],
     [], ["Adobe Photoshop", "Adobe Illustrator", "Grafik tasarım", "Figma"],
     [("grafik-tasarimci", 5), ("arayuz-tasarimcisi", 3), ("muhasebe-uzmani", 1)]),
    ("p11", "tr", "finance", "Gizem Ateşoğlu", "Ankara", "Lisans", "İktisat", "Başkent Ova Üniversitesi",
     [("Muhasebe Uzmanı", "Kırlangıç Mali Müşavirlik", "05/2020", "Halen",
       ["Aylık 60 firmanın beyannamelerini hazırladım.", "Excel makrolarıyla mutabakat süresini yarıya indirdim."])],
     [], ["Muhasebe", "Excel", "Vergi mevzuatı", "Logo Tiger"],
     [("muhasebe-uzmani", 5), ("finans-analisti", 3), ("frontend-gelistirici", 1)]),
    ("p12", "tr", "finance", "Tolga Erdem", "İstanbul", "Lisans", "İşletme", "Haliç Kıyısı Üniversitesi",
     [("Finans Stajyeri", "Sedir Yatırım", "06/2025", "09/2025",
       ["Excel ile şirket değerleme tabloları hazırladım.", "Haftalık piyasa raporu yazdım."])],
     [], ["Finansal analiz", "Excel", "Raporlama"],
     [("finans-analisti", 5), ("muhasebe-uzmani", 3), ("devops-muhendisi", 1)]),
    ("p13", "tr", "health_admin", "Merve Kılınç", "Konya", "Ön Lisans", "Tıbbi Dokümantasyon", "Selçuk Ovası Meslek Yüksekokulu",
     [("Hasta Danışmanı", "Şifa Vadisi Hastanesi", "03/2023", "Halen",
       ["Günde 80 hastanın kayıt ve randevu işlemlerini yürüttüm.", "Microsoft Office ile aylık raporlar hazırladım."])],
     [], ["İletişim", "Müşteri hizmetleri", "Microsoft Office", "Hasta kayıt sistemleri"],
     [("hasta-kabul", 5), ("musteri-destek", 4), ("veri-bilimci", 1)]),
    ("p14", "tr", "hr", "Cansu Yılmazer", "İzmir", "Lisans", "Psikoloji", "Körfez Üniversitesi",
     [("İşe Alım Uzmanı", "Kardelen Danışmanlık", "02/2021", "Halen",
       ["Yılda 150 işe alım sürecini yönettim.", "Mülakat formlarını standartlaştırdım."])],
     [], ["İşe alım", "İnsan kaynakları yönetimi", "İletişim", "Mülakat teknikleri"],
     [("ik-uzmani", 5), ("egitim-tasarimcisi", 2), ("mobil-gelistirici", 1)]),
    ("p15", "tr", "logistics", "Emre Kuşçu", "Mersin", "Lisans", "Lojistik Yönetimi", "Mersin Liman Üniversitesi",
     [("Operasyon Sorumlusu", "Martı Lojistik", "01/2022", "Halen",
       ["Günlük 200 sevkiyatın planlamasını yaptım.", "Excel ile stok takibini düzenleyip hata oranını %30 azalttım."])],
     [], ["Operasyon yönetimi", "Excel", "İletişim", "Stok yönetimi", "Tedarik zinciri yönetimi"],
     [("operasyon-uzmani", 5), ("tedarik-planlama", 4), ("grafik-tasarimci", 1)]),
    ("p16", "tr", "engineering", "Hakan Özbilen", "Kayseri", "Lisans", "İnşaat Mühendisliği", "Erciyes Eteği Üniversitesi",
     [("Saha Mühendisi", "Yapıtaşı İnşaat", "04/2015", "Halen",
       ["AutoCAD ile 3 konut projesinin uygulama çizimlerini yönettim.", "İş güvenliği denetimlerinde kaza sayısını sıfıra indirdim.", "45 kişilik ekibi koordine ettim."])],
     [], ["Şantiye yönetimi", "AutoCAD", "İş güvenliği", "Proje yönetimi"],
     [("santiye-sefi", 5), ("proje-muhendisi", 3), ("seo-uzmani", 1)]),
    # English resumes, for generalisation.
    ("p17", "en", "software", "Alex Morrow", "İstanbul", "Bachelor", "Computer Science", "Northshore Technical University",
     [("Software Engineer", "Bluefin Labs", "01/2021", "Present",
       ["Built REST APIs in Python and FastAPI serving 1 million requests a day.", "Cut PostgreSQL query time by 40%."])],
     [], ["Python", "FastAPI", "REST API", "PostgreSQL", "Git"],
     [("backend-gelistirici", 5), ("veri-bilimci", 2), ("hasta-kabul", 1)]),
    ("p18", "en", "marketing", "Jordan Pike", "İzmir", "Bachelor", "Marketing", "Westbay University",
     [("Digital Marketing Specialist", "Crestline Media", "05/2022", "Present",
       ["Ran Google Ads campaigns that lowered cost per click by 25%.", "Grew social media followers by 40% in a year."])],
     [], ["Digital marketing", "Google Ads", "Social media management", "Google Analytics"],
     [("dijital-pazarlama", 5), ("seo-uzmani", 3), ("santiye-sefi", 1)]),
    ("p19", "en", "data", "Sam Ellery", "Ankara", "Master", "Statistics", "Highfield University",
     [("Data Analyst", "Quarry Insights", "08/2023", "Present",
       ["Automated weekly reports with SQL and Excel.", "Built 6 dashboards in Tableau."])],
     [], ["SQL", "Excel", "Data visualization", "Tableau", "Python"],
     [("veri-analisti", 5), ("veri-bilimci", 3), ("depo-sorumlusu", 1)]),
    ("p20", "en", "finance", "Robin Hale", "İstanbul", "Bachelor", "Economics", "Riverside University",
     [("Accountant", "Ledgerline Partners", "03/2020", "Present",
       ["Prepared monthly tax filings for 50 clients.", "Reduced reconciliation time by half with Excel macros."])],
     [], ["Accounting", "Excel", "Tax law", "Financial reporting"],
     [("muhasebe-uzmani", 5), ("finans-analisti", 4), ("oyun-gelistirici", 1)]),
]


def resume_of(persona) -> dict:
    (pid, lang, group, name, city, degree, field, school, roles, projects, skills, _pairs) = persona
    email = f"{name.split()[0].lower()}@example.com".translate(str.maketrans("çğıöşüİ", "cgiosui"))
    structured = {
        "contact": {"full_name": name, "email": email, "phone": "+90 555 000 00 00", "location": city},
        "summary": None,
        "experience": [
            {"title": t, "company": c, "start_date": s, "end_date": e, "bullets": b,
             "is_current": e in ("Halen", "Present")}
            for t, c, s, e, b in roles
        ],
        "education": [{"institution": school, "degree": degree, "field_of_study": field,
                       "start_date": None, "end_date": None}],
        "projects": [{"name": n, "bullets": b} for n, b in projects],
        "skills": [{"name": s} for s in skills],
        "certifications": [],
        "languages": ["Türkçe", "İngilizce"] if lang == "tr" else ["English", "Turkish"],
    }
    lines = [name, f"{email} | +90 555 000 00 00 | {city}", "",
             "DENEYİM" if lang == "tr" else "EXPERIENCE"]
    for t, c, s, e, b in roles:
        lines += [f"{t}, {c} ({s} - {e})", *[f"- {x}" for x in b]]
    if projects:
        lines.append("PROJELER" if lang == "tr" else "PROJECTS")
        for n, b in projects:
            lines += [n, *[f"- {x}" for x in b]]
    lines += ["EĞİTİM" if lang == "tr" else "EDUCATION", f"{school}, {degree}, {field}",
              "BECERİLER" if lang == "tr" else "SKILLS", ", ".join(skills)]
    return {"id": pid, "language": lang, "sector": group, "structured": structured, "text": "\n".join(lines)}


def main() -> None:
    OUT.mkdir(parents=True, exist_ok=True)
    resumes = [resume_of(p) for p in PERSONAS]
    (OUT / "resumes.json").write_text(json.dumps(resumes, ensure_ascii=False, indent=1) + "\n", "utf-8")
    jobs = json.loads((ROOT / "data" / "demo_jobs.json").read_text("utf-8"))["jobs"]
    known = {j["id"] for j in jobs}
    with (OUT / "pairs.csv").open("w", newline="", encoding="utf-8") as handle:
        writer = csv.writer(handle)
        writer.writerow(["pair_id", "resume_id", "job_slug", "job_id", "sector", "language",
                         "design_fit", "rater_1", "rater_2", "rater_3"])
        n = 0
        for persona in PERSONAS:
            for slug, fit in persona[-1]:
                assert slug in known, slug
                n += 1
                writer.writerow([f"pair{n:02d}", persona[0], slug, str(uuid.uuid5(_JOB_NAMESPACE, slug)),
                                 persona[2], persona[1], fit, "", "", ""])
    print(f"{len(resumes)} resumes, {n} pairs")


if __name__ == "__main__":
    main()
