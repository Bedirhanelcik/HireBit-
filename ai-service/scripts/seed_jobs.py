"""Writes the simulated postings to Supabase. Safe to run again.

    uv run --no-editable python scripts/seed_jobs.py
"""

from __future__ import annotations

import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "src"))

import psycopg  # noqa: E402

from cvai.config import CvaiSettings  # noqa: E402
from cvai.jobs import from_file  # noqa: E402

ROOT = Path(__file__).resolve().parents[1]

COMPANY = """
insert into public.companies
  (slug, name, description, industry, employee_count, founded_year, location, is_demo, data_source)
values (%s, %s, %s, %s, %s, %s, %s, true, 'seed_demo')
on conflict (slug) do update set
  name = excluded.name, description = excluded.description, industry = excluded.industry,
  employee_count = excluded.employee_count, founded_year = excluded.founded_year,
  location = excluded.location
returning id
"""

JOB = """
insert into public.jobs
  (id, company_id, title, description, location, work_mode, seniority, employment_type,
   status, published_at, is_demo, structured)
values (%s, %s, %s, %s, %s, %s::public.work_mode, %s::public.seniority_level, 'full_time',
        'published', now(), true, %s::jsonb)
on conflict (id) do update set
  company_id = excluded.company_id, title = excluded.title, description = excluded.description,
  location = excluded.location, work_mode = excluded.work_mode, seniority = excluded.seniority,
  structured = excluded.structured
"""


def main() -> int:
    dsn = CvaiSettings().database_url
    if not dsn:
        print("SUPABASE_DB_URL is not set. Nothing to do.")
        return 2
    listings = from_file(ROOT / "data" / "demo_jobs.json")
    with psycopg.connect(dsn, connect_timeout=8, prepare_threshold=None) as connection:
        ids: dict[str, str] = {}
        for item in listings:
            company = item.company
            if company.slug not in ids:
                row = connection.execute(COMPANY, tuple(company.model_dump().values())).fetchone()
                ids[company.slug] = row[0]
            connection.execute(
                JOB,
                (
                    item.id,
                    ids[company.slug],
                    item.structured.title,
                    item.description,
                    company.location,
                    item.work_mode,
                    item.seniority,
                    item.structured.model_dump_json(),
                ),
            )
    print(f"{len(ids)} companies, {len(listings)} postings.")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
