/**
 * End-to-end verification of the resume upload chain, against everything real.
 *
 *   real auth session -> real HTTP route -> real Supabase Storage
 *   -> real FastAPI service -> real Gemini -> real Postgres rows
 *
 * Nothing is stubbed. The session is produced by `@supabase/ssr` itself (so the
 * cookies are exactly what a browser would carry rather than a guess at the
 * format), the PDF is a genuine file, and the assertions read the database
 * directly afterwards.
 *
 * Requires the AI service and `next dev` to be running. Costs a few Gemini
 * calls, so it is opt-in:
 *
 *     node scripts/e2e-resume-upload.mjs
 */

import { execFileSync } from "node:child_process";
import path from "node:path";
import process from "node:process";

import dotenv from "dotenv";
import pg from "pg";
import { createServerClient } from "@supabase/ssr";
import { createClient } from "@supabase/supabase-js";

const root = path.join(import.meta.dirname, "..");
dotenv.config({ path: path.join(root, ".env.local"), override: false });

const APP_URL = process.env.E2E_APP_URL ?? "http://127.0.0.1:3000";
const EMAIL = `e2e-resume-${Date.now()}@example.test`;
const PASSWORD = "e2e-test-password-long-enough";

/** Parses a Postgres array literal, e.g. "{a,b,c}" -> ["a","b","c"]. */
function parsePgArray(value) {
  if (Array.isArray(value)) return value;
  if (typeof value !== "string") return [];
  const inner = value.replace(/^\{|\}$/g, "").trim();
  if (!inner) return [];
  return inner.split(",").map((v) => v.replace(/^"|"$/g, ""));
}

const results = [];
function check(label, passed, detail = "") {
  results.push({ label, passed, detail });
  console.log(`  ${passed ? "PASS" : "FAIL"}  ${label}${detail ? `  — ${detail}` : ""}`);
}

/** Builds a real PDF using the Python fixture, so the bytes are a genuine file. */
function buildPdf() {
  const ragRoot = path.join(root, "..", "RAG");
  const python = path.join(ragRoot, ".venv", "Scripts", "python.exe");
  const code = [
    "import sys, base64",
    "sys.path.insert(0, r'" + ragRoot + "')",
    "from tests.fixtures.documents import RESUME_LINES, make_pdf",
    "sys.stdout.write(base64.b64encode(make_pdf([RESUME_LINES])).decode())",
  ].join("\n");

  return execFileSync(python, ["-c", code], { encoding: "utf8", maxBuffer: 16 * 1024 * 1024 });
}

async function main() {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const publishable = process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY;
  const secret = process.env.SUPABASE_SECRET_KEY;
  const dbUrl = process.env.SUPABASE_DB_URL;

  if (!url || !publishable || !secret || !dbUrl) {
    console.error("Missing Supabase configuration in .env.local");
    return 2;
  }

  const admin = createClient(url, secret, { auth: { persistSession: false } });
  const db = new pg.Client({ connectionString: dbUrl, ssl: { rejectUnauthorized: false } });
  await db.connect();

  let userId = null;

  try {
    // --- a real confirmed user -------------------------------------------
    const { data: created, error: createError } = await admin.auth.admin.createUser({
      email: EMAIL,
      password: PASSWORD,
      email_confirm: true,
    });
    if (createError || !created.user) {
      console.error("Could not create the test user:", createError?.message);
      return 1;
    }
    userId = created.user.id;
    console.log(`\ntest user       : ${EMAIL}`);

    // The profile row must already exist, created by the trigger.
    const profile = await db.query("select id from public.profiles where id = $1", [userId]);
    check("profile created by the database trigger", profile.rowCount === 1);

    // --- a real session, serialised by the library itself ----------------
    const jar = new Map();
    const authClient = createServerClient(url, publishable, {
      cookies: {
        getAll: () => [...jar.entries()].map(([name, value]) => ({ name, value })),
        setAll: (list) => list.forEach(({ name, value }) => jar.set(name, value)),
      },
    });

    const { error: signInError } = await authClient.auth.signInWithPassword({
      email: EMAIL,
      password: PASSWORD,
    });
    if (signInError) {
      console.error("Sign-in failed:", signInError.message);
      return 1;
    }

    const cookieHeader = [...jar.entries()].map(([n, v]) => `${n}=${encodeURIComponent(v)}`).join("; ");
    check("session cookies issued", jar.size > 0, `${jar.size} cookie(s)`);

    // --- the route refuses an anonymous caller ---------------------------
    const anonResponse = await fetch(`${APP_URL}/api/resume/upload`, { method: "POST" });
    check("upload refuses an unauthenticated request", anonResponse.status === 401,
      `HTTP ${anonResponse.status}`);

    // --- the real upload --------------------------------------------------
    const pdfBytes = Buffer.from(buildPdf(), "base64");
    console.log(`document        : ${pdfBytes.byteLength} bytes of real PDF`);

    const form = new FormData();
    form.append("file", new Blob([pdfBytes], { type: "application/pdf" }), "deniz-kaya-cv.pdf");

    console.log("\nuploading (real extraction + real Gemini, this takes ~30s)…");
    const started = Date.now();

    const response = await fetch(`${APP_URL}/api/resume/upload`, {
      method: "POST",
      headers: { cookie: cookieHeader },
      body: form,
    });

    const payload = await response.json().catch(() => null);
    const elapsed = ((Date.now() - started) / 1000).toFixed(1);

    if (!response.ok || !payload?.ok) {
      console.error(`\nupload failed (HTTP ${response.status}) after ${elapsed}s:`);
      console.error(JSON.stringify(payload, null, 2));
      return 1;
    }

    console.log(`\nuploaded in ${elapsed}s — score ${payload.score}/100\n`);
    check("upload returned a resume id", Boolean(payload.resumeId));
    check("skills resolved to the taxonomy", payload.resolvedSkillCount > 0,
      `${payload.resolvedSkillCount} resolved, ${payload.unresolvedSkills?.length ?? 0} unresolved`);

    // --- what actually landed in the database ----------------------------
    const resume = await db.query(
      "select id, title, source_file_name, storage_path, current_version_id from public.resumes where id = $1",
      [payload.resumeId],
    );
    check("resumes row persisted", resume.rowCount === 1);
    check("storage path is scoped to the owner",
      resume.rows[0]?.storage_path?.startsWith(`${userId}/`) === true,
      resume.rows[0]?.storage_path?.slice(0, 40));

    const version = await db.query(
      "select id, version_no, origin, extracted_text, structured, word_count from public.resume_versions where resume_id = $1",
      [payload.resumeId],
    );
    check("resume_versions row persisted", version.rowCount === 1);
    check("version is numbered 1 and marked as an upload",
      version.rows[0]?.version_no === 1 && version.rows[0]?.origin === "upload");
    check("extracted text was stored", (version.rows[0]?.extracted_text?.length ?? 0) > 200,
      `${version.rows[0]?.extracted_text?.length ?? 0} chars`);
    check("current_version_id points at it",
      resume.rows[0]?.current_version_id === version.rows[0]?.id);

    const structured = version.rows[0]?.structured ?? {};
    check("structured resume has a parsed name", Boolean(structured?.contact?.full_name),
      structured?.contact?.full_name ?? "(none)");
    check("structured resume has parsed roles", (structured?.experience?.length ?? 0) > 0,
      `${structured?.experience?.length ?? 0} role(s)`);

    const skills = await db.query(
      `select s.name, rs.evidence from public.resume_skills rs
         join public.skills s on s.id = rs.skill_id
        where rs.resume_version_id = $1 order by s.name`,
      [version.rows[0].id],
    );
    check("resume_skills rows persisted", skills.rowCount > 0, `${skills.rowCount} skill(s)`);
    check("skills are real taxonomy rows", skills.rows.every((r) => Boolean(r.name)),
      skills.rows.slice(0, 5).map((r) => r.name).join(", "));

    const analysis = await db.query(
      "select id, ats_score, scoring_version, factors, ai_run_id from public.resume_analyses where resume_version_id = $1",
      [version.rows[0].id],
    );
    check("resume_analyses row persisted", analysis.rowCount === 1);

    // The invariant the whole product rests on, checked against what is
    // actually stored rather than against what was returned.
    const factors = analysis.rows[0]?.factors ?? [];
    const sum = factors.reduce((t, f) => t + Number(f.weighted_points), 0);
    check("stored score reconstructs from stored factors",
      Math.round(sum) === analysis.rows[0]?.ats_score,
      `${analysis.rows[0]?.ats_score} === round(${sum.toFixed(2)})`);
    check("seven factors stored", factors.length === 7);
    check("every factor carries its measurement",
      factors.every((f) => typeof f.detail === "string" && f.detail.length > 0));

    const run = await db.query(
      "select id, request_type, selected_capabilities, rejected_capabilities, status, llm_call_count, model from public.ai_runs where id = $1",
      [analysis.rows[0].ai_run_id],
    );
    check("ai_runs row persisted and linked", run.rowCount === 1);
    // node-postgres hands back an enum array as the raw Postgres literal
    // ("{a,b,c}"), so it has to be parsed -- measuring `.length` on the string
    // counted characters and reported 147 "rejected capabilities".
    const selected = parsePgArray(run.rows[0]?.selected_capabilities);
    const rejected = parsePgArray(run.rows[0]?.rejected_capabilities);

    check("run records the capability it used",
      selected.includes("resume_analysis"), selected.join(", "));
    check("run records the capabilities it did NOT use",
      rejected.length === 9, `${rejected.length} rejected`);
    check("selected and rejected are disjoint and cover all ten",
      selected.length + rejected.length === 10 &&
        selected.every((c) => !rejected.includes(c)));
    check("run recorded real model calls", (run.rows[0]?.llm_call_count ?? 0) >= 3,
      `${run.rows[0]?.llm_call_count} calls to ${run.rows[0]?.model}`);

    const steps = await db.query(
      "select seq, agent, action, status, duration_ms from public.agent_steps where ai_run_id = $1 order by seq",
      [analysis.rows[0].ai_run_id],
    );
    check("agent_steps persisted", steps.rowCount >= 4, `${steps.rowCount} step(s)`);
    check("steps have measured durations",
      steps.rows.every((r) => Number(r.duration_ms) >= 0));
    console.log("\n  recorded trace:");
    for (const step of steps.rows) {
      console.log(`    ${step.seq}. ${String(step.action).padEnd(20)} ${String(step.status).padEnd(7)} ${String(step.duration_ms).padStart(6)}ms`);
    }

    // --- the file really is in storage -----------------------------------
    const object = await db.query(
      "select name from storage.objects where bucket_id = 'resumes' and name = $1",
      [resume.rows[0].storage_path],
    );
    check("file present in the private resumes bucket", object.rowCount === 1);

    // --- the detail page renders it --------------------------------------
    const page = await fetch(`${APP_URL}/studio/${payload.resumeId}`, {
      headers: { cookie: cookieHeader },
    });
    const html = await page.text();
    check("studio detail page renders", page.status === 200, `HTTP ${page.status}`);
    // Anchored to the breakdown heading, not a bare number: searching for "85"
    // alone matched the 404 page and reported a pass while the page was broken.
    check("page shows the ATS breakdown", html.includes("ATS-oriented score"));
    check("page shows the real score",
      page.status === 200 && html.includes(`>${analysis.rows[0].ats_score}<`),
      String(analysis.rows[0].ats_score));
    check("page shows the recorded trace", html.includes("What ran"));
    check("page shows a parsed skill", html.includes(skills.rows[0]?.name ?? " "));

    // --- and another user cannot reach it --------------------------------
    const otherJar = new Map();
    const otherEmail = `e2e-other-${Date.now()}@example.test`;
    const { data: other } = await admin.auth.admin.createUser({
      email: otherEmail,
      password: PASSWORD,
      email_confirm: true,
    });

    const otherClient = createServerClient(url, publishable, {
      cookies: {
        getAll: () => [...otherJar.entries()].map(([name, value]) => ({ name, value })),
        setAll: (list) => list.forEach(({ name, value }) => otherJar.set(name, value)),
      },
    });
    await otherClient.auth.signInWithPassword({ email: otherEmail, password: PASSWORD });
    const otherCookie = [...otherJar.entries()].map(([n, v]) => `${n}=${encodeURIComponent(v)}`).join("; ");

    const forbidden = await fetch(`${APP_URL}/studio/${payload.resumeId}`, {
      headers: { cookie: otherCookie },
    });
    // RLS returns no row, and the page turns that into a 404 rather than
    // confirming that a resume exists at this id.
    check("another signed-in user gets 404, not the resume", forbidden.status === 404,
      `HTTP ${forbidden.status}`);

    if (other?.user) await admin.auth.admin.deleteUser(other.user.id);
  } finally {
    if (userId) {
      await admin.auth.admin.deleteUser(userId).catch(() => {});
    }
    await db.end();
  }

  const failed = results.filter((r) => !r.passed);
  console.log(`\n${results.length - failed.length}/${results.length} checks passed`);
  return failed.length === 0 ? 0 : 1;
}

process.exit(await main());
