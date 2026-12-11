/**
 * Row Level Security, tested against the real database.
 *
 * The scenario is built once and shared: two candidates, two employers at two
 * different companies, a published job at each, resumes for both candidates,
 * and one application from candidate A to company 1's job.
 *
 * Each test asserts what a specific identity can and cannot reach. The
 * negative assertions are the point — "candidate B cannot read candidate A's
 * resume" is the claim the product makes about the most sensitive data it
 * holds, and it has to be demonstrated rather than designed.
 */

import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type pg from "pg";

import {
  connect,
  createUser,
  deleteUser,
  expectWriteRefused,
  isTableUnreachable,
  visibleCount,
} from "./harness";

let client: pg.Client;

const ids = {
  candidateA: "",
  candidateB: "",
  employer1: "",
  employer2: "",
  company1: "",
  company2: "",
  job1: "",
  job2: "",
  resumeA: "",
  resumeB: "",
  versionA: "",
  versionB: "",
  applicationA: "",
  matchA: "",
  skillId: "",
};

beforeAll(async () => {
  client = await connect();

  ids.candidateA = await createUser(client, { email: "candidate-a@example.test" });
  ids.candidateB = await createUser(client, { email: "candidate-b@example.test" });
  ids.employer1 = await createUser(client, { email: "employer-1@example.test" });
  ids.employer2 = await createUser(client, { email: "employer-2@example.test" });

  // Built with the service-role connection (RLS bypassed) on purpose: the
  // fixture is scaffolding, and building it through policies would mean the
  // setup silently shaping the thing under test.
  const company1 = await client.query<{ id: string }>(
    `insert into public.companies (slug, name, is_demo, data_source)
     values ('rls-test-one', 'RLS Test One', true, 'seed_demo') returning id`,
  );
  ids.company1 = company1.rows[0].id;

  const company2 = await client.query<{ id: string }>(
    `insert into public.companies (slug, name, is_demo, data_source)
     values ('rls-test-two', 'RLS Test Two', true, 'seed_demo') returning id`,
  );
  ids.company2 = company2.rows[0].id;

  await client.query(
    `insert into public.employer_members (company_id, user_id, role) values ($1, $2, 'owner')`,
    [ids.company1, ids.employer1],
  );
  await client.query(
    `insert into public.employer_members (company_id, user_id, role) values ($1, $2, 'owner')`,
    [ids.company2, ids.employer2],
  );

  const job1 = await client.query<{ id: string }>(
    `insert into public.jobs (company_id, created_by, title, description, status, published_at)
     values ($1, $2, 'Backend Engineer',
             'We need someone comfortable with Postgres and distributed systems work.',
             'published', now())
     returning id`,
    [ids.company1, ids.employer1],
  );
  ids.job1 = job1.rows[0].id;

  const job2 = await client.query<{ id: string }>(
    `insert into public.jobs (company_id, created_by, title, description, status)
     values ($1, $2, 'Unpublished Draft Role',
             'This draft must not be visible to candidates or to the other company.',
             'draft')
     returning id`,
    [ids.company2, ids.employer2],
  );
  ids.job2 = job2.rows[0].id;

  for (const [candidate, resumeKey, versionKey] of [
    [ids.candidateA, "resumeA", "versionA"],
    [ids.candidateB, "resumeB", "versionB"],
  ] as const) {
    const resume = await client.query<{ id: string }>(
      `insert into public.resumes (user_id, title) values ($1, 'Test resume') returning id`,
      [candidate],
    );
    ids[resumeKey] = resume.rows[0].id;

    const version = await client.query<{ id: string }>(
      `insert into public.resume_versions (resume_id, version_no, origin, extracted_text)
       values ($1, 1, 'upload', 'Confidential resume text that only its owner may read.')
       returning id`,
      [resume.rows[0].id],
    );
    ids[versionKey] = version.rows[0].id;

    await client.query("update public.resumes set current_version_id = $1 where id = $2", [
      version.rows[0].id,
      resume.rows[0].id,
    ]);
  }

  const skill = await client.query<{ id: string }>(
    "select id from public.skills where slug = 'postgresql' limit 1",
  );
  ids.skillId = skill.rows[0]?.id ?? "";

  if (ids.skillId) {
    await client.query(
      `insert into public.resume_skills (resume_version_id, skill_id, evidence)
       values ($1, $2, 'Ran the primary Postgres cluster')`,
      [ids.versionA, ids.skillId],
    );
  }

  const match = await client.query<{ id: string }>(
    `insert into public.match_analyses
       (resume_version_id, job_id, overall_score, scoring_version, factors)
     values ($1, $2, 72, 'test-v1',
             '[{"key":"skill_coverage","label":"Skill coverage","weight":1,"raw_score":0.72,"weighted_points":72}]'::jsonb)
     returning id`,
    [ids.versionA, ids.job1],
  );
  ids.matchA = match.rows[0].id;

  const application = await client.query<{ id: string }>(
    `insert into public.applications (user_id, job_id, resume_version_id, match_analysis_id)
     values ($1, $2, $3, $4) returning id`,
    [ids.candidateA, ids.job1, ids.versionA, ids.matchA],
  );
  ids.applicationA = application.rows[0].id;
});

afterAll(async () => {
  if (!client) return;
  // Users cascade to everything they own; companies are removed explicitly.
  for (const id of [ids.candidateA, ids.candidateB, ids.employer1, ids.employer2]) {
    if (id) await deleteUser(client, id);
  }
  await client.query("delete from public.companies where slug in ('rls-test-one','rls-test-two')");
  await client.end();
});

describe("profile creation trigger", () => {
  it("creates a profile for every new auth user", async () => {
    // The previous generation of this product created the profile from the
    // browser after signUp(), which breaks under email confirmation.
    const result = await client.query<{ count: string }>(
      "select count(*)::text as count from public.profiles where id = any($1::uuid[])",
      [[ids.candidateA, ids.candidateB, ids.employer1, ids.employer2]],
    );
    expect(Number(result.rows[0].count)).toBe(4);
  });
});

describe("profiles are private", () => {
  it("lets a user read their own profile", async () => {
    expect(await visibleCount(client, ids.candidateA, "profiles", "id = $1", [ids.candidateA])).toBe(1);
  });

  it("hides contact details from every other user", async () => {
    // Every visitor holds an anonymous session, so "authenticated" is anyone.
    expect(await visibleCount(client, ids.candidateB, "profiles", "id = $1", [ids.candidateA])).toBe(0);
  });
});

describe("resumes are private to their owner", () => {
  it("lets the owner see their own resume", async () => {
    expect(await visibleCount(client, ids.candidateA, "resumes", "id = $1", [ids.resumeA])).toBe(1);
  });

  it("hides a resume from another candidate", async () => {
    expect(await visibleCount(client, ids.candidateB, "resumes", "id = $1", [ids.resumeA])).toBe(0);
  });

  it("hides resume text from another candidate", async () => {
    expect(
      await visibleCount(client, ids.candidateB, "resume_versions", "id = $1", [ids.versionA]),
    ).toBe(0);
  });

  it("puts resumes entirely out of a signed-out visitor's reach", async () => {
    // Not "RLS returns zero rows" but "anon holds no privilege on the table",
    // which is the stronger of the two and what 0010_grants.sql establishes: a
    // visitor with no identity has no row they could legitimately read, so the
    // refusal should happen before a policy is ever evaluated.
    for (const table of ["resumes", "resume_versions", "resume_analyses"]) {
      const outcome = await isTableUnreachable(client, null, table);
      expect(outcome.unreachable, `anon on ${table}: ${outcome.reason}`).toBe(true);
    }
  });

  it("refuses an attempt to create a resume owned by someone else", async () => {
    const outcome = await expectWriteRefused(
      client,
      ids.candidateB,
      "insert into public.resumes (user_id, title) values ($1, 'Planted')",
      [ids.candidateA],
    );
    expect(outcome.refused, outcome.reason).toBe(true);
  });

  it("refuses an attempt to edit another candidate's resume", async () => {
    const outcome = await expectWriteRefused(
      client,
      ids.candidateB,
      "update public.resumes set title = 'Hijacked' where id = $1",
      [ids.resumeA],
    );
    expect(outcome.refused, outcome.reason).toBe(true);
  });

  it("refuses an attempt to delete another candidate's resume", async () => {
    const outcome = await expectWriteRefused(
      client,
      ids.candidateB,
      "delete from public.resumes where id = $1",
      [ids.resumeA],
    );
    expect(outcome.refused, outcome.reason).toBe(true);
  });

  it("keeps resume versions immutable even for the owner", async () => {
    // Editing produces a new version; that is what makes version history and
    // the before/after comparison mean anything.
    const outcome = await expectWriteRefused(
      client,
      ids.candidateA,
      "update public.resume_versions set extracted_text = 'rewritten' where id = $1",
      [ids.versionA],
    );
    expect(outcome.refused, outcome.reason).toBe(true);
  });
});

describe("employer access to a candidate resume", () => {
  it("grants the version actually attached to an application for their own job", async () => {
    expect(
      await visibleCount(client, ids.employer1, "resume_versions", "id = $1", [ids.versionA]),
    ).toBe(1);
  });

  it("refuses a resume with no application to their company", async () => {
    // Candidate B never applied anywhere. There is no path from "I am an
    // employer" to "I can browse resumes".
    expect(
      await visibleCount(client, ids.employer1, "resume_versions", "id = $1", [ids.versionB]),
    ).toBe(0);
  });

  it("refuses a resume attached to another company's job", async () => {
    expect(
      await visibleCount(client, ids.employer2, "resume_versions", "id = $1", [ids.versionA]),
    ).toBe(0);
  });

  it("grants the structured skills that travel with an authorised version", async () => {
    if (!ids.skillId) return;
    expect(
      await visibleCount(client, ids.employer1, "resume_skills", "resume_version_id = $1", [
        ids.versionA,
      ]),
    ).toBe(1);
  });

  it("still refuses the candidate's general resume health score", async () => {
    // What the employer is entitled to is the match analysis for their own
    // role, not every analysis the candidate ever ran on themselves.
    await client.query(
      `insert into public.resume_analyses
         (resume_version_id, ats_score, scoring_version, factors)
       values ($1, 64, 'test-v1',
               '[{"key":"structure","label":"Structure","weight":1,"raw_score":0.64,"weighted_points":64}]'::jsonb)`,
      [ids.versionA],
    );
    expect(
      await visibleCount(client, ids.employer1, "resume_analyses", "resume_version_id = $1", [
        ids.versionA,
      ]),
    ).toBe(0);
  });
});

describe("applications", () => {
  it("is visible to the candidate who made it", async () => {
    expect(
      await visibleCount(client, ids.candidateA, "applications", "id = $1", [ids.applicationA]),
    ).toBe(1);
  });

  it("is visible to the employer who owns the job", async () => {
    expect(
      await visibleCount(client, ids.employer1, "applications", "id = $1", [ids.applicationA]),
    ).toBe(1);
  });

  it("is hidden from an unrelated employer", async () => {
    expect(
      await visibleCount(client, ids.employer2, "applications", "id = $1", [ids.applicationA]),
    ).toBe(0);
  });

  it("is hidden from another candidate", async () => {
    expect(
      await visibleCount(client, ids.candidateB, "applications", "id = $1", [ids.applicationA]),
    ).toBe(0);
  });

  it("refuses an application submitted with someone else's resume", async () => {
    const outcome = await expectWriteRefused(
      client,
      ids.candidateB,
      `insert into public.applications (user_id, job_id, resume_version_id)
       values ($1, $2, $3)`,
      [ids.candidateB, ids.job1, ids.versionA],
    );
    expect(outcome.refused, outcome.reason).toBe(true);
  });

  it("refuses an application to a job that is not published", async () => {
    const outcome = await expectWriteRefused(
      client,
      ids.candidateB,
      `insert into public.applications (user_id, job_id, resume_version_id)
       values ($1, $2, $3)`,
      [ids.candidateB, ids.job2, ids.versionB],
    );
    expect(outcome.refused, outcome.reason).toBe(true);
  });

  it("records a status change as an event, written by the database", async () => {
    // The trigger owns this, so an application's history cannot drift from its
    // status and no caller can forge a transition that did not happen.
    await client.query("update public.applications set status = 'reviewing' where id = $1", [
      ids.applicationA,
    ]);
    const events = await client.query<{ from_status: string | null; to_status: string }>(
      "select from_status, to_status from public.application_events where application_id = $1 order by created_at",
      [ids.applicationA],
    );
    expect(events.rows.map((r) => r.to_status)).toEqual(["applied", "reviewing"]);
    expect(events.rows[1].from_status).toBe("applied");

    await client.query("update public.applications set status = 'applied' where id = $1", [
      ids.applicationA,
    ]);
  });
});

describe("jobs", () => {
  it("shows published jobs to signed-out visitors", async () => {
    expect(await visibleCount(client, null, "jobs", "id = $1", [ids.job1])).toBe(1);
  });

  it("hides drafts from everyone outside the owning company", async () => {
    expect(await visibleCount(client, null, "jobs", "id = $1", [ids.job2])).toBe(0);
    expect(await visibleCount(client, ids.candidateA, "jobs", "id = $1", [ids.job2])).toBe(0);
    expect(await visibleCount(client, ids.employer1, "jobs", "id = $1", [ids.job2])).toBe(0);
  });

  it("shows a company its own drafts", async () => {
    expect(await visibleCount(client, ids.employer2, "jobs", "id = $1", [ids.job2])).toBe(1);
  });

  it("refuses a job posted into another company", async () => {
    const outcome = await expectWriteRefused(
      client,
      ids.employer2,
      `insert into public.jobs (company_id, created_by, title, description, status)
       values ($1, $2, 'Planted role', 'This should never be insertable by a stranger.', 'draft')`,
      [ids.company1, ids.employer2],
    );
    expect(outcome.refused, outcome.reason).toBe(true);
  });

  it("refuses edits to another company's job", async () => {
    const outcome = await expectWriteRefused(
      client,
      ids.employer2,
      "update public.jobs set title = 'Hijacked' where id = $1",
      [ids.job1],
    );
    expect(outcome.refused, outcome.reason).toBe(true);
  });

  it("refuses a candidate posting a job at all", async () => {
    const outcome = await expectWriteRefused(
      client,
      ids.candidateA,
      `insert into public.jobs (company_id, created_by, title, description, status)
       values ($1, $2, 'Candidate role', 'A candidate is not a member of any company.', 'draft')`,
      [ids.company1, ids.candidateA],
    );
    expect(outcome.refused, outcome.reason).toBe(true);
  });
});

describe("match analyses", () => {
  it("is visible to the resume owner", async () => {
    expect(
      await visibleCount(client, ids.candidateA, "match_analyses", "id = $1", [ids.matchA]),
    ).toBe(1);
  });

  it("is visible to the employer it was submitted to", async () => {
    expect(
      await visibleCount(client, ids.employer1, "match_analyses", "id = $1", [ids.matchA]),
    ).toBe(1);
  });

  it("is hidden from an unrelated employer and from other candidates", async () => {
    expect(
      await visibleCount(client, ids.employer2, "match_analyses", "id = $1", [ids.matchA]),
    ).toBe(0);
    expect(
      await visibleCount(client, ids.candidateB, "match_analyses", "id = $1", [ids.matchA]),
    ).toBe(0);
  });
});

describe("guest sessions", () => {
  it("are unreachable by anon and authenticated roles", async () => {
    // Service-role only, by design: a guest holds no JWT for a policy to
    // match. The guarantee is stronger than "RLS filtered the rows" -- the API
    // roles have no privilege on the table, so the refusal happens before any
    // policy is evaluated. Asserting a zero count would have quietly accepted
    // a future GRANT that opened the table up.
    await client.query(
      "insert into public.guest_sessions (token) values ('11111111-1111-1111-1111-111111111111') on conflict do nothing",
    );

    for (const identity of [null, ids.candidateA]) {
      const outcome = await isTableUnreachable(client, identity, "guest_sessions");
      expect(outcome.unreachable, `${identity ?? "anon"}: ${outcome.reason}`).toBe(true);
    }

    await client.query("delete from public.guest_sessions where token = '11111111-1111-1111-1111-111111111111'");
  });
});

describe("observability rows are readable but not forgeable", () => {
  it("lets a user read their own run and not another user's", async () => {
    const run = await client.query<{ id: string }>(
      `insert into public.ai_runs (user_id, request_type, selected_capabilities, status, finished_at)
       values ($1, 'resume_analysis', '{resume_analysis}'::ai_capability[], 'succeeded', now())
       returning id`,
      [ids.candidateA],
    );
    const runId = run.rows[0].id;

    expect(await visibleCount(client, ids.candidateA, "ai_runs", "id = $1", [runId])).toBe(1);
    expect(await visibleCount(client, ids.candidateB, "ai_runs", "id = $1", [runId])).toBe(0);
  });

  it("refuses a user writing their own run row", async () => {
    // If a user could author an ai_run, the trace would stop being evidence of
    // anything the system actually did.
    const outcome = await expectWriteRefused(
      client,
      ids.candidateA,
      `insert into public.ai_runs (user_id, request_type, status, finished_at)
       values ($1, 'forged', 'succeeded', now())`,
      [ids.candidateA],
    );
    expect(outcome.refused, outcome.reason).toBe(true);
  });
});

describe("knowledge documents", () => {
  it("are world-readable while user documents are not", async () => {
    const knowledge = await client.query<{ id: string }>(
      `insert into public.documents (kind, title, language)
       values ('knowledge', 'RLS test knowledge doc', 'en') returning id`,
    );
    const owned = await client.query<{ id: string }>(
      `insert into public.documents (kind, title, language, owner_user_id)
       values ('user_upload', 'RLS test private doc', 'en', $1) returning id`,
      [ids.candidateA],
    );

    expect(await visibleCount(client, null, "documents", "id = $1", [knowledge.rows[0].id])).toBe(1);
    expect(await visibleCount(client, ids.candidateB, "documents", "id = $1", [owned.rows[0].id])).toBe(0);
    expect(await visibleCount(client, ids.candidateA, "documents", "id = $1", [owned.rows[0].id])).toBe(1);

    await client.query("delete from public.documents where id = any($1::uuid[])", [
      [knowledge.rows[0].id, owned.rows[0].id],
    ]);
  });
});
