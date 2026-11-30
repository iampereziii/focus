/**
 * `lib/store/` — THE SINGLE WRITE PATH.
 *
 * ─────────────────────────────────────────────────────────────────────────────
 * WHY THIS FOLDER EXISTS
 *
 * ADR-0002 defers offline sync out of v1 and calls the deferral REVERSIBLE. The
 * entire basis for that claim is this seam: every read and write funnels through
 * here, so a local write queue can be added later without touching a single
 * component. A Supabase call anywhere else voids the argument.
 *
 * The ESLint guardrail in eslint.config.mjs makes that a build failure rather
 * than a convention. Never `eslint-disable` it to unblock a task.
 * ─────────────────────────────────────────────────────────────────────────────
 *
 * WHAT GOES HERE (as the build proceeds — one module per aggregate):
 *
 *   tasks.ts     listTasks, createTask, updateTask
 *                A task is only its `what`. There is no Topic (ADR-0008).
 *                `createTask` has had no UI caller since ADR-0004 and is kept.
 *
 *   sessions.ts  startSession, closeSession, suspendAndStartInterrupt,
 *                resumeSession, rearmFiller, promoteFiller
 *
 *                ⚠️ THE TRANSACTIONAL PATHS LIVE HERE AND ARE THE HIGHEST-RISK
 *                CODE IN THE APP. `suspendAndStartInterrupt` moves the parent to
 *                `suspended` AND starts the child `active` in ONE transaction
 *                (Rule 16) — a partial failure leaving zero or two `active` rows
 *                violates Rule 1 and must roll back. `promoteFiller` has four
 *                effects in one transaction (Rule 18 / Gap 17b) and NEVER
 *                mutates a `kind` (Gap 26) — it closes the filler `switched`
 *                and INSERTS a new `focus` row parented to it. Both need
 *                explicit integration tests, not unit tests.
 *
 *                Rule 26f: the child COPIES `checkInIntervalMinutes` from the
 *                parent inside that same transaction — copied, not read through,
 *                so correcting the parent later never rewrites the child. A
 *                parentless `pulled` gets null.
 *
 *   checkins.ts  recordPrompt, recordAnswer  → Rule 26e, one row per prompt,
 *                answered or not.
 *
 *   push.ts      upsertSubscription, listSubscriptions, dropStale
 *                ONE implementation serves Rule 18 AND Rule 26. If you are
 *                writing a second push code path, stop (Rule 26c).
 *
 * WHAT NEVER GOES HERE: judgment. Derived quantities — focused time, the day
 * split, counts, date math — are computed in `lib/facts/`, which is pure and has
 * no I/O. `store` fetches rows; `facts` derives numbers from them.
 *
 * WHAT NEVER GOES HERE, PART 2: a delete path for sessions. Rule 14 — the log is
 * append-only, there is no delete endpoint, and the migration deliberately grants
 * no delete policy. A mistaken session is closed `abandoned` with a note.
 *
 * AND: nothing that closes a session the architect did not close. No timeout, no
 * cron, no cleanup job, no "stale session" sweep (Rule 7, Convention #9).
 */

export * from "./mappers";
