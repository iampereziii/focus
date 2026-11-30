/**
 * SCAFFOLD GUARDRAILS.
 *
 * These are not unit tests of behaviour — they are the standing checks that the
 * v1 cuts and the two ADR-0002 constraints stay cut and stay enforced. Every one
 * of them corresponds to a line in the spec's Acceptance Criteria that says
 * "grep the codebase".
 *
 * They are cheap, they run on every `npm test`, and the failure mode they catch
 * is the documented one: an obviously-trivial one-liner added under time
 * pressure by an AI-paired session.
 */

import { describe, expect, it } from "vitest";
import { readFileSync, existsSync, readdirSync } from "node:fs";
import path from "node:path";

const root = path.resolve(__dirname, "..");
const read = (rel: string) => readFileSync(path.join(root, rel), "utf8");

describe("ADR-0002 — the service worker is push-only", () => {
  const sw = read("public/sw.js");

  it("registers push and notificationclick", () => {
    expect(sw).toContain('addEventListener("push"');
    expect(sw).toContain('addEventListener("notificationclick"');
  });

  it("has NO fetch handler — a fetch handler reverses ADR-0002", () => {
    expect(sw).not.toMatch(/addEventListener\(\s*["']fetch["']/);
    expect(sw).not.toMatch(/\bonfetch\s*=/);
  });

  it("has no cache API usage — no precache, no offline shell, no read cache", () => {
    expect(sw).not.toMatch(/\bcaches\s*\./);
  });

  it("is the ONLY service worker in the repo (Rule 26c: one prompt implementation)", () => {
    const swFiles = readdirSync(path.join(root, "public")).filter((f) =>
      /^(sw|service-worker)\b.*\.js$/.test(f),
    );
    expect(swFiles).toEqual(["sw.js"]);
  });
});

describe("v1 cuts — things that must not exist", () => {
  it("has no lib/ai/ folder (spec Gaps 3 & 4)", () => {
    expect(existsSync(path.join(root, "src/lib/ai"))).toBe(false);
  });

  it("has no /api/plan/today route", () => {
    expect(existsSync(path.join(root, "src/app/api/plan"))).toBe(false);
  });

  it("has no /topics pages or components — the board is cut (Gap 1)", () => {
    expect(existsSync(path.join(root, "src/app/(app)/topics"))).toBe(false);
    expect(existsSync(path.join(root, "src/components/topics"))).toBe(false);
  });

  it("has no Topic left anywhere — no route, no store, no picker (ADR-0008)", () => {
    // Inverted 2026-11-30: Gap 14 kept `/api/topics` alive after the board was
    // cut; ADR-0008 removed Topic from the domain model entirely.
    for (const p of [
      "src/app/api/topics",
      "src/lib/store/topics.ts",
      "src/components/capture/TopicPicker.tsx",
    ]) {
      expect(existsSync(path.join(root, p)), p).toBe(false);
    }
  });

  it("declares no OPENAI_* variables (.env.example, Convention #2)", () => {
    // A *declaration*, commented out or not — the prose at the top of the file
    // deliberately names them to say they are cut.
    expect(read(".env.example")).not.toMatch(/^\s*#?\s*OPENAI_\w+\s*=/m);
  });

  it("declares no AI SDK dependency", () => {
    const pkg = read("package.json");
    expect(pkg).not.toMatch(/"(openai|@anthropic-ai\/sdk|ai)"\s*:/);
  });
});

describe("schema — the contract lives in the database", () => {
  const migration = read("supabase/migrations/0001_init.sql");

  it("creates exactly the five v1 tables", () => {
    const tables = [...migration.matchAll(/create table (\w+)/g)].map((m) => m[1]);
    expect(tables.sort()).toEqual([
      "check_ins",
      "push_subscriptions",
      "sessions",
      "tasks",
      "topics",
    ]);
  });

  it("has no Pomodoro or DailyPlan table — both deferred to v1.1", () => {
    expect(migration).not.toMatch(/create table (pomodoros?|daily_plans?)/i);
  });

  it("ends at five tables: the day plan (0008/0009) is dropped by 0010 and has no code left", () => {
    // FOCUS-14 was built 2026-11-15 and removed 2026-11-17 (ais: day-plan-keep-simplify-drop.md).
    // 0008/0009 stay because they may be applied; 0010 must keep undoing them.
    const drop = read("supabase/migrations/0010_drop_plan_lines.sql");
    expect(drop).toMatch(/drop table if exists plan_lines;/);
    expect(drop).toMatch(/drop function if exists add_plan_lines\(date, text\[\]\);/);
    const later = readdirSync(path.join(root, "supabase/migrations"))
      .filter((f) => f > "0010")
      .map((f) => read(`supabase/migrations/${f}`))
      .join("\n");
    expect(later).not.toMatch(/create table/i);
    for (const p of ["src/app/api/plan-lines", "src/components/plan", "src/lib/store/plan-lines.ts"]) {
      expect(existsSync(path.join(root, p)), p).toBe(false);
    }
  });

  it("gives `kind` exactly three members and never a fourth (Rule 16)", () => {
    expect(migration).toContain(
      "create type session_kind as enum ('focus', 'pulled', 'filler')",
    );
    // `drift` is a status, a correction target, and a day-split bucket — never a kind.
    expect(migration).not.toMatch(/session_kind as enum[^;]*'drift'/);
  });

  it("enforces Rule 1 with a partial unique index on the active session", () => {
    expect(migration).toMatch(
      /create unique index \w+ on sessions \(status\) where status = 'active'/,
    );
  });

  it("enforces the gate at the DB, kind-scoped (Rules 2, 3)", () => {
    expect(migration).toContain("sessions_focus_is_gated");
    expect(migration).toMatch(/btrim\(why\)\s*<>\s*''/);
    expect(migration).toMatch(/btrim\(finish_line\)\s*<>\s*''/);
  });

  it("requires a parent and an expected wait for `filler` (Rule 18)", () => {
    expect(migration).toContain("sessions_filler_needs_parent_and_wait");
  });

  it("requires an interruptTag for `pulled` and forbids it otherwise (Gap 17a)", () => {
    expect(migration).toContain("sessions_pulled_needs_tag");
  });

  it("enables RLS on all five tables (Gap 22)", () => {
    for (const t of [
      "topics",
      "tasks",
      "sessions",
      "check_ins",
      "push_subscriptions",
    ]) {
      expect(migration).toMatch(
        new RegExp(`alter table\\s+${t}\\s+enable row level security`),
      );
    }
  });

  it("uses the signed-in predicate and adds NO owner column (Gap 22)", () => {
    expect(migration).toContain("auth.uid() is not null");
    expect(migration).not.toMatch(/\buser_id\b/);
    expect(migration).not.toMatch(/\bowner_id\b/);
  });

  it("makes `kind` immutable with NO exception (Gap 26)", () => {
    // Promotion inserts a new row rather than relabelling one, so the trigger
    // needs no carve-out. If someone adds one back to make `promote` easier,
    // this fails — that is the point.
    expect(migration).toMatch(/if new\.kind is distinct from old\.kind then/);
    expect(migration).not.toMatch(/old\.kind\s*=\s*'filler'\s+and\s+new\.kind\s*=\s*'focus'/);
  });

  it("grants no delete policy on sessions — the log is append-only (Rule 14)", () => {
    expect(migration).not.toMatch(/create policy[^;]*on sessions[^;]*for delete/i);
  });

  it("ends at FOUR tables: 0011 drops `topics` and `tasks.topic_id` (ADR-0008)", () => {
    const drop = read("supabase/migrations/0011_drop_topics.sql").replace(/^\s*--.*$/gm, "");
    expect(drop).toMatch(/alter table tasks drop column if exists topic_id;/);
    expect(drop).toMatch(/drop table if exists topics;/);
    expect(drop).toMatch(/drop type if exists topic_status;/);
    // The column goes before the table: its FK would otherwise block the drop.
    expect(drop.indexOf("drop column if exists topic_id")).toBeLessThan(
      drop.indexOf("drop table if exists topics"),
    );
  });

  it("seeds nothing — the app starts empty (Gap 5), and since ADR-0008 there is no Inbox", () => {
    const seed = read("supabase/seed.sql").replace(/^\s*--.*$/gm, "");
    expect(seed).not.toMatch(/insert into/i);
  });
});

describe("Rule 7 — no session is ever auto-closed", () => {
  /**
   * SHARPENED 2026-08-17, and deliberately not loosened.
   *
   * This test used to ban `setInterval` anywhere under `src/`. That is broader
   * than Rule 7 and it forbids two things the SAME SPEC requires:
   *
   *   - Rule 26's probe. "While a session is active, if `checkInIntervalMinutes`
   *     elapses with no interaction, the app ASKS." That is a client-side timer by
   *     definition; the rule cannot be built without one.
   *   - The running elapsed display ("gate submit → running timer", under 1 s).
   *
   * The distinction Rule 7 actually protects is the one Rule 26d rests on:
   * A TIMER THAT ASKS IS FINE. A TIMER THAT ENDS A SESSION IS NOT. The old grep
   * could not tell them apart — and, being scoped to `.ts`/`.tsx` under `src/`,
   * it would happily have passed a real server-side sweep written in plain JS.
   *
   * So it now checks two sharper things instead of one blunt one.
   */

  const sourceFiles = (): string[] => {
    const files: string[] = [];
    const walk = (dir: string) => {
      for (const entry of readdirSync(dir, { withFileTypes: true })) {
        const full = path.join(dir, entry.name);
        if (entry.isDirectory()) walk(full);
        else if (/\.(ts|tsx)$/.test(entry.name)) files.push(full);
      }
    };
    walk(path.join(root, "src"));
    return files;
  };

  const stripComments = (body: string): string =>
    body.replace(/\/\*[\s\S]*?\*\//g, "").replace(/^\s*\/\/.*$/gm, "");

  const TIMER = /\bsetInterval\b|\bnode-cron\b|\bcron\b|\bsetTimeout\b/;
  /**
   * Anything that actually ends a session.
   *
   * WIDENED 2026-08-17. `close_session` is no longer the only way a row gets an
   * `ended_at`: `resume_session` settles the live child on its way to reactivating
   * the parent, and `promote_filler` closes both the filler and the grandparent. A
   * timer next to either would be an auto-close just as surely as one next to a
   * `PATCH` — and before the widening, this guardrail could not see them.
   */
  const ENDS_A_SESSION =
    /closeSession\s*\(|resumeSession\s*\(|promoteFiller\s*\(|api\.patch<Session>\(\s*`\/api\/sessions\/|\/(resume|promote)`/;

  it("has NO timer at all on the server — that is where a sweep would live", () => {
    // `lib/store/` and the route handlers are the only places a background job
    // could run unattended. Nothing there may schedule anything, ever.
    for (const file of sourceFiles()) {
      const rel = path.relative(root, file).replace(/\\/g, "/");
      if (!rel.startsWith("src/lib/store/") && !rel.startsWith("src/app/api/")) continue;

      expect(stripComments(readFileSync(file, "utf8")), `${rel} schedules work server-side`).not.toMatch(
        TIMER,
      );
    }
  });

  it("never puts a timer in the same file as a session-ending call", () => {
    // A file may own a clock, or it may close a session. Never both — that
    // adjacency is what an auto-close would be built from.
    for (const file of sourceFiles()) {
      const code = stripComments(readFileSync(file, "utf8"));
      const rel = path.relative(root, file).replace(/\\/g, "/");

      if (!TIMER.test(code)) continue;
      expect(code, `${rel} owns a timer AND ends a session — Rule 7 has no exceptions`).not.toMatch(
        ENDS_A_SESSION,
      );
    }
  });

  it("keeps the check-in probe purely interrogative (Rule 26b)", () => {
    // The probe is the one client timer the design asks for. It must ask and
    // nothing else: an ignored prompt leaves the session exactly as it was.
    const probe = read("src/components/session/CheckInPrompt.tsx");
    expect(probe).not.toMatch(ENDS_A_SESSION);
    expect(probe).toContain("/api/checkins/");
  });
});
