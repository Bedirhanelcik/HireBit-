"""Live resume analysis against the real model. Opt-in, costs real quota.

The unit suite substitutes the provider so it can be deterministic and free.
That substitution covers the extraction of structure from prose and nothing
else -- but it does mean the suite never proves the real model can produce a
`StructuredResume` at all. This script closes that gap, and it is the only
thing here that spends quota:

    uv run --no-editable python scripts/resume_smoke.py [path/to/resume.pdf]

With no argument it builds a real PDF from the test fixture, so the script is
runnable without supplying a personal document.
"""

from __future__ import annotations

import sys
import time
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "src"))
sys.path.insert(0, str(Path(__file__).resolve().parents[1]))

from intencareer_ai.agents.resume import analyze_resume  # noqa: E402
from intencareer_ai.api.main import build_provider  # noqa: E402
from intencareer_ai.config import IntenCareerSettings  # noqa: E402
from intencareer_ai.observability import RunRecorder  # noqa: E402
from intencareer_ai.provider.gemini import UsageLedger  # noqa: E402
from intencareer_ai.resume.extraction import extract_document  # noqa: E402
from intencareer_ai.scoring.ats import verify_score  # noqa: E402


def load_bytes() -> tuple[bytes, str]:
    if len(sys.argv) > 1:
        path = Path(sys.argv[1])
        return path.read_bytes(), path.name

    from tests.fixtures.documents import RESUME_LINES, make_pdf

    return make_pdf([RESUME_LINES]), "fixture-resume.pdf"


def main() -> int:
    settings = IntenCareerSettings()
    if not settings.configured:
        print("No Gemini key configured (GEMINI_API_KEYS or GEMINI_API_KEY). Nothing to do.")
        return 2

    provider = build_provider(settings)
    assert provider is not None

    data, filename = load_bytes()
    print(f"document        : {filename} ({len(data):,} bytes)")

    extracted = extract_document(data, filename)
    print(f"extracted       : {extracted.word_count} words, {extracted.page_count} page(s)")

    recorder = RunRecorder()
    ledger = UsageLedger()
    started = time.perf_counter()

    result = analyze_resume(
        extracted.text, provider=provider, ledger=ledger, recorder=recorder
    )

    elapsed = int((time.perf_counter() - started) * 1000)

    if not result["is_resume"]:
        print(f"\nclassified as NOT a resume: {result.get('reason')}")
        return 1

    structured = result["structured"]
    ats = result["ats"]
    narrative = result["narrative"]

    print(f"\nparsed by the real model")
    print(f"  name          : {structured['contact'].get('full_name')}")
    print(f"  email         : {structured['contact'].get('email')}")
    print(f"  roles         : {len(structured['experience'])}")
    print(f"  skills        : {len(structured['skills'])}")
    print(f"  education     : {len(structured['education'])}")

    print(f"\nATS score       : {ats['score']}/100   ({ats['scoring_version']})")
    ok = verify_score(ats["score"], ats["factors"])
    print(f"  reconstructs from its factors: {ok}")
    for factor in ats["factors"]:
        print(
            f"    {factor['key']:<23} raw={factor['raw_score']:4.2f} "
            f"pts={factor['weighted_points']:5.1f}  {factor['detail'][:58]}"
        )

    print("\nnarrative (generated FROM the factors above)")
    for key in ("strengths", "weaknesses", "recommendations"):
        for item in narrative.get(key, [])[:3]:
            print(f"  {key[:4]}: {item[:96]}")

    print("\ntrace (recorded, not narrated)")
    for step in recorder.as_dicts():
        print(f"  {step['seq']}. {step['action']:<20} {step['status']:<6} {step['duration_ms']:>6}ms  {(step['detail'] or '')[:52]}")

    usage = ledger.snapshot()
    print(f"\nusage           : {usage['llm_call_count']} calls, "
          f"{usage['input_tokens']} in / {usage['output_tokens']} out tokens, "
          f"{usage['retry_count']} retries, {elapsed}ms wall")

    return 0 if ok else 1


if __name__ == "__main__":
    raise SystemExit(main())
