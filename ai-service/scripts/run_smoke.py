"""One live run of the whole team against the real model. Opt-in, uses quota.

    uv run --no-editable python scripts/run_smoke.py [match|tailor|jobs|ask]

The person and the posting are invented. Nothing is written to a database.
"""

from __future__ import annotations

import sys
import time
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "src"))

from cvai.api.main import build_knowledge, build_provider  # noqa: E402
from cvai.config import CvaiSettings  # noqa: E402
from cvai.mcp_client import McpTools  # noqa: E402
from cvai.orchestrator.graph import run  # noqa: E402
from cvai.orchestrator.state import AgentTeam  # noqa: E402

RESUME = """Deniz Kaya
deniz.kaya@example.com

DENEYİM
Backend Geliştirici, Northwind Yazılım (2021 - 2024)
- Python ve FastAPI ile sipariş servisini geliştirdi, yanıt süresini %43 azalttı.
- PostgreSQL geçişinde ekibe yardım etti.

EĞİTİM
Örnek Üniversitesi, Bilgisayar Mühendisliği, Lisans (2017 - 2021)

BECERİLER
Python, FastAPI, PostgreSQL, Git
"""

JOB = """Backend Developer
Ekibimize en az 2 yıl deneyimli backend geliştirici arıyoruz.
Aranan: Python, REST API, PostgreSQL, Kafka. Tercihen Docker.
Bilgisayar mühendisliği veya ilgili bölümlerden lisans mezunu.
Sorumluluklar: servis geliştirme, veritabanı tasarımı, kod inceleme.
"""

QUESTIONS = {
    "match": "Bu ilana uygun muyum, başvurmalı mıyım?",
    "tailor": "CV'mi bu ilana göre uyarla. Kafka da ekle.",
    "jobs": "CV'me uygun ilanları bul.",
    "ask": "ATS bir CV'yi nasıl okur, hangi biçimlerden kaçınmalıyım?",
}


def main() -> int:
    sys.stdout.reconfigure(encoding="utf-8")
    scenario = sys.argv[1] if len(sys.argv) > 1 else "match"
    if scenario not in QUESTIONS:
        print(f"Unknown scenario. Choose one of: {', '.join(QUESTIONS)}")
        return 2

    settings = CvaiSettings()
    provider = build_provider(settings)
    if provider is None:
        print("No Gemini key configured. Nothing to do.")
        return 2

    tools = McpTools()
    print(f"tools   : {', '.join(tools.tool_names())} (over MCP)")
    team = AgentTeam.build(provider, tools, knowledge=build_knowledge(tools))
    inputs = {
        "match": {"resume": {"text": RESUME}, "job": {"text": JOB}},
        "tailor": {"resume": {"text": RESUME}, "job": {"text": JOB}},
        "jobs": {"resume": {"text": RESUME}},
        "ask": {},
    }[scenario]
    started = time.perf_counter()
    result = run(QUESTIONS[scenario], team=team, inputs=inputs)

    print(f"status  : {result.status} in {time.perf_counter() - started:.1f}s")
    print(f"selected: {result.decision['selected_capabilities']}")
    print(f"plan    : {result.executed_plan}")
    print(f"usage   : {result.usage}")
    for step in result.steps:
        print(f"  {step['seq']:>2} {step['agent']:<12} {step['action']:<18} {step['status']:<8} "
              f"{step['duration_ms']} ms  {step['tool'] or '-'}  {step['detail']}")
    for name, outcome in result.outcomes.items():
        if outcome["status"] != "ok":
            print(f"{name}: {outcome}")

    if match := result.outputs.get("skill_matching"):
        print(f"score   : {match['score']}")
        for skill in match["skills"]:
            print(f"  {skill['skill']}: {skill['status']}")
    if found := result.outputs.get("job_search"):
        for item in found["jobs"][:8]:
            score = item.get("match", {}).get("score")
            print(f"  {score} {item['structured']['title']} @ {item['company']['name']}")
    if answer := result.outputs.get("rag_search"):
        print(f"answer  : {answer['answer']}")
        print(f"sources : {[s['source_file'] for s in answer['sources']]}")
    if advice := result.outputs.get("career_recommendation"):
        print(f"advice  : {advice['verdict']} - {advice['summary']}")
    if written := result.outputs.get("resume_optimization"):
        print(f"rounds  : {written['rounds']}, missing: {written['missing_skills']}")
        print(f"skills  : {[s['name'] for s in written['resume']['skills']]}")
        for role in written["resume"]["experience"]:
            for bullet in role["bullets"]:
                print(f"  - {bullet['text']} {bullet['source_ids']}")
        for issue in written["removed"]:
            print(f"  removed {issue['path']}: {issue['text']} ({issue['reason']})")
    return 0 if result.status == "succeeded" else 1


if __name__ == "__main__":
    raise SystemExit(main())
