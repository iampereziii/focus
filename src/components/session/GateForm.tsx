"use client";

/**
 * THE GATE. ADR-0001's behavioural contract, as a form.
 *
 * "If you can't write the WHY in one sentence, don't start that task."
 *
 * FOUR fields — WHAT / WHY / FINISH LINE / check-in interval. The fourth is
 * pre-selected so the common path costs ZERO extra taps (Rule 26a); `off` is a
 * first-class choice, not a degraded one.
 *
 * THERE IS NO PLANNED DURATION. Sessions have no timebox — the 90-minute box was
 * removed because the number was never justified, and the written FINISH LINE is
 * the bound (Rule 13, retired). Do not add a duration picker back.
 *
 * Budget: gate submit → running timer in UNDER 1 SECOND, and the whole start in
 * under 20 seconds. That 20 seconds is the BUILD GATE — it blocks ship.
 *
 * ── TWO TARGETS, ONE GATE (ADR-0004, 2026-08-20) ─────────────────────────────
 *
 * `<GateForm task={…} />`   — start a task that already exists. WHAT is read-only
 *                             (it was written at capture); this is `/`'s path.
 * `<GateForm />`            — start a task that does not exist yet. WHAT is
 *                             editable. This is the ⌘K path, and after ADR-0004
 *                             it is the ONLY way a task enters the system at all.
 *                             It had a Topic picker until ADR-0008 removed Topic.
 *
 * ── PREFILLED ON RESTART, NOT SKIPPED (2026-08-26) ──────────────────────────
 *
 * In existing-task mode all three carried values — WHY, FINISH LINE and the
 * interval — open pre-filled from the last start of that task (migration 0006
 * writes them; feature-brief-gate-prefill-on-restart.md). Continuing work is a
 * read-and-confirm rather than a re-type of a sentence you already wrote.
 *
 * THIS DOES NOT RELAX ADR-0001, AND THE SHAPE IS WHAT KEEPS IT HONEST. The sheet
 * opens, both fields are visible, both stay editable, both are still REJECTED
 * when empty — clearing a pre-filled field and tapping an interval fails exactly as a
 * blank one always did. Starting remains a deliberate second act.
 *
 * A one-tap Resume that skips this sheet was proposed and withdrawn the same
 * session (brief Risk 1): it is faster, and it removes the gate from every start
 * after the first, which is a superseding-ADR conversation rather than a commit.
 *
 * A pre-filled value is styled IDENTICALLY to typed text — no marker, no
 * dimming, no "from last time" hint. Dimmed text is the universal placeholder
 * convention and would signal "this will not submit", which is the opposite of
 * what happens. The accepted consequence, knowingly retained: nothing on screen
 * marks a three-day-old WHY as old, so a stale one can be read past.
 *
 * The two modes share every gate field, deliberately. ADR-0004 moves WHEN the
 * gate is asked; it must not become a place where a second, laxer gate grows.
 * If you find yourself adding a field to one branch and not the other, stop —
 * that is the gate forking, which is the failure mode this shape exists to
 * prevent. The same reasoning as the push path: one implementation serves both.
 *
 * The FIELD COUNT is load-bearing. New-task mode renders FOUR fields (what,
 * why, finish line, interval) — one below ADR-0004's ceiling of five, since
 * ADR-0008 removed the Topic field. Completion rates hold from three to six
 * fields and fall off past five to seven. The freed slot is headroom, not a
 * vacancy: spending it is the 20-second build gate being spent. ADR-0004's
 * named fallback if this proves heavy is to CHUNK these into two steps in one
 * sheet, never to re-add a separate un-gated capture.
 */

import { useState } from "react";
import { useRouter } from "next/navigation";
import { api, ApiError } from "@/lib/api";
import { Button, Field, Input, SegmentedControl, Textarea } from "@/components/ui";
import { useAutoGrow } from "@/components/ui/useAutoGrow";
import type { CheckInInterval, Session, Task } from "@/types/db";

const INTERVALS: { value: CheckInInterval; label: string }[] = [
  { value: 30, label: "30 min" },
  { value: 60, label: "60 min" },
  { value: 90, label: "90 min" },
  { value: null, label: "Off" },
];

/** `task` present → restart that task. Absent → the ⌘K path, a new task. */
type GateFormProps = { task?: Task; onCancel?: () => void; onStarted?: () => void };

export function GateForm({ task, onCancel, onStarted }: GateFormProps) {
  const router = useRouter();
  const newTaskMode = task === undefined;

  const [what, setWhat] = useState(task?.what ?? "");
  // Prefill on restart (0006). These two lines are unchanged — they always read
  // the task's values; what changed is that the task now HAS them.
  const [why, setWhy] = useState(task?.why ?? "");
  const [finishLine, setFinishLine] = useState(task?.finishLine ?? "");
  // Both fields open at their CSS floor (two rows comfortable, one compact) and
  // grow with what is typed — see `useAutoGrow`. The floor is what preserves the
  // short-viewport brief's "space to write a sentence in"; the growth is what
  // stops a one-line WHY costing two rows in a 500 px window.
  const whyRef = useAutoGrow(why);
  const finishLineRef = useAutoGrow(finishLine);
  // Pre-selected. The architect states the bound; the app invents nothing.
  //
  // BRANCHED ON THE MODE, NOT COALESCED. `task?.checkInIntervalMinutes ?? 60` is
  // the obvious one-liner and it is wrong: `null` here means the architect chose
  // `off`, which Rule 26a makes a first-class answer, so a coalesce would
  // silently re-arm a probe they switched off. New-task mode has nothing to
  // carry and gets the default; existing-task mode gets whatever was chosen last
  // time, `off` included.
  const [interval, setInterval] = useState<CheckInInterval>(
    newTaskMode ? 60 : task.checkInIntervalMinutes,
  );
  const [errors, setErrors] = useState<{
    what?: string;
    why?: string;
    finishLine?: string;
    form?: string;
  }>({});
  const [blocking, setBlocking] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  /**
   * `chosen` is the interval segment that was tapped. THE INTERVAL ROW IS THE
   * START BUTTON (2026-12-01): picking the check-in interval and pressing Start
   * were two taps for one decision, so the tap that chooses the interval now
   * also submits. Enter in WHAT submits with the pre-selected interval.
   *
   * This does NOT relax the gate: the tap still runs the same WHY / FINISH LINE
   * checks below, and an empty field still refuses the start. It removes a tap,
   * not a field — the interval is still chosen, never invented (Rule 26a).
   */
  async function start(chosen: CheckInInterval = interval) {
    // Guarded in the handler, not only by the button: this form submits from the
    // keyboard too, and ADR-0001's whole budget is measured from this tap.
    if (busy) return;
    setInterval(chosen);
    const next: typeof errors = {};
    if (newTaskMode && what.trim() === "") next.what = "What are you doing?";
    if (why.trim() === "") next.why = "One sentence. If you can't write it, don't start.";
    if (finishLine.trim() === "") next.finishLine = "How will you know you're done?";
    setErrors(next);
    if (Object.keys(next).length > 0) return;

    setBusy(true);
    try {
      // ADR-0001's budget is gate submit → running timer in under 1 second. It is
      // checked by hand in DevTools (Network), not by an in-app stopwatch: the old
      // one only printed to the console and stopped before the next page loaded.
      //
      // ADR-0004: in new-task mode the Task is NOT created here — omitting
      // `taskId` makes the server create the task and the session together, in
      // ONE transaction. Creating the task from the client would put a task
      // insert in front of Rule 1's conflict check, and a blocked start would
      // leave behind precisely the never-started row ADR-0004 exists to prevent.
      // ONE request between the tap and the timer (ADR-0008 removed the topic
      // resolve that used to sit in front of it).
      const session = await api.post<Session>("/api/sessions", {
        kind: "focus",
        ...(newTaskMode ? {} : { taskId: task.id }),
        what: newTaskMode ? what.trim() : task.what,
        why: why.trim(),
        finishLine: finishLine.trim(),
        checkInIntervalMinutes: chosen,
      });
      // Tell the caller the start landed. The caller must NOT close its Sheet
      // here: doing so uncovers the page underneath (`/`) until the session
      // page has rendered. The Sheet stays up, spinner running, and closes when
      // the route changes — QuickCapture's lives in the persistent (app)
      // layout, so it watches the pathname; BacklogList's unmounts with `/`.
      onStarted?.();
      router.push(`/session/${session.id}`);
    } catch (err) {
      if (err instanceof ApiError && err.isActiveConflict) {
        // Rule 1 — say WHICH session is blocking, with a way to close it. Never
        // close it silently: the switch has to be recorded as a deliberate act.
        setBlocking(err.message);
      } else {
        setErrors({ form: err instanceof ApiError ? err.message : "Could not start." });
      }
      setBusy(false);
    }
  }

  if (blocking !== null) {
    return (
      <div className="space-y-rhythm rounded-lg border border-amber-400 p-gutter">
        <p className="text-body font-medium">Another session is already running.</p>
        <p className="text-body opacity-80">{blocking}</p>
        <p className="text-label opacity-60">
          Close it first — the switch gets recorded as <code>switched</code> rather
          than hidden (Rule 6).
        </p>
        <Button variant="ghost" onClick={() => router.push("/")}>
          Go to the running session
        </Button>
      </div>
    );
  }

  return (
    // RHYTHM IS FLUID (2026-09-07), replacing the `compact:space-y-2` step that
    // replaced the raw `[@media(max-height:800px)]` before it.
    //
    // 16 px between five fields is 96 px of rhythm; 6 px is 36 px, and what that
    // returns is most of what keeps `Start` above the fold once the gate raises
    // its inline errors. The step version bought that at ONE height and spent it
    // at every other: the same 6 px rhythm rendered into a 337 px window and an
    // 815 px one, so the tall case sat in a dead band. `space-y-rhythm` is a
    // `clamp()` on `vh` — 6 px at 337, ~24 px by 815 — so the gate is as tight as
    // it has to be and as open as it can be, at every height in between.
    //
    // NOTHING IS REMOVED. Same fields, same wording, same rejections. WHY and
    // FINISH LINE open at `min-h-writing`, which is one row at 337 and two by
    // ~800, growing on the first wrapped line either way — the space to write a
    // sentence in is preserved, it is just no longer reserved before there is a
    // sentence. The field count is ADR-0004's ceiling and a rendering pass is not
    // a licence to spend it.
    <div className="flex flex-1 flex-col space-y-rhythm">
      {/*
        WHAT stands alone since ADR-0008 removed the Topic field it was paired
        with. Its row height is unchanged: one single-line field either way.
      */}
      <Field label="What" error={errors.what}>
        {newTaskMode ? (
          <Input
            autoFocus
            value={what}
            maxLength={200}
            placeholder="Rename the sync job"
            onChange={(e) => setWhat(e.target.value)}
            // THE GATE'S KEYBOARD SUBMIT. It lived on the Topic field until
            // ADR-0008; without it, a ⌘K start would need the mouse, which the
            // 20-second build gate is measured against. Not a fast path to a
            // half-filled start: `start()` still rejects an empty WHY or FINISH
            // LINE. WHAT is the only single-line field — Enter in WHY or FINISH
            // LINE stays a newline.
            onKeyDown={(e) => {
              if (e.key === "Enter") {
                e.preventDefault();
                void start();
              }
            }}
          />
        ) : (
          <Input value={task.what} readOnly className="opacity-70" />
        )}
      </Field>

      <Field label="Why" hint="one sentence" error={errors.why}>
        <Textarea
          ref={whyRef}
          rows={1}
          value={why}
          onChange={(e) => setWhy(e.target.value)}
          className="min-h-writing resize-none overflow-hidden"
        />
      </Field>

      <Field label="Finish line" hint="reachable in one sitting" error={errors.finishLine}>
        <Textarea
          ref={finishLineRef}
          rows={1}
          value={finishLine}
          onChange={(e) => setFinishLine(e.target.value)}
          className="min-h-writing resize-none overflow-hidden"
        />
      </Field>

      {/*
        A SEGMENTED CONTROL, not four buttons in a flex row (2026-09-07). The old
        shape needed ~352 px of `px-4` buttons inside a ~288 px sheet at a 360 px
        window, so "30 min" wrapped onto two lines and the row grew instead of
        fitting. Equal `1fr` columns cannot overflow. Four options, same labels,
        same pre-selection, `Off` still a first-class answer — the only thing that
        changed is that the row is now as wide as the sheet rather than as wide as
        its contents.
      */}
      {/*
        THE SLACK. Same growing spacer as the session screen, and for the same
        reason: `space-y-*` sets `margin-top` at a higher specificity than
        `mt-auto`, so an auto margin would lose silently and the action row would
        sit wherever the fields happened to end — which in a 430 px window left
        180 px of nothing beneath it.
      */}
      <div aria-hidden className="flex-1" />

      {/*
        The panel's FOOTER: the interval row — which is now also the start
        control — sits on the floor behind a rule, with Cancel beside it. It
        lands in the same place every time instead of moving with the length of
        the form. `items-end` aligns Cancel with the bottom of the segmented
        control rather than with its label.

        The interval takes ALL the spare width (`flex-1`); Cancel is one short
        word. The four labels must stay legible — "30 min" truncating to "30 …"
        is the control losing the only information it has.

        `errors.form` sits between them in source order with `w-full`, so a
        form-level error takes its own line and pushes Cancel below it.
      */}
      <div className="flex flex-wrap items-end gap-rhythm border-t border-border pt-rhythm">
        <Field
          label="Start, checking in every"
          hint="tap one to start"
          className="min-w-0 flex-1"
          group
        >
          {/*
            Each segment STARTS the session with that interval — there is no
            separate Start button any more. The highlighted segment is the
            pre-selection (last time's choice, or 60 for a new task), which is
            what Enter in WHAT submits with.
          */}
          <SegmentedControl
            options={INTERVALS}
            value={interval}
            onChange={(value) => void start(value)}
            // By position, so `Off` (whose value is null) spins like the rest.
            pendingIndex={busy ? INTERVALS.findIndex((o) => o.value === interval) : null}
            disabled={busy}
          />
        </Field>

        {/*
          The one row that KEEPS `flex-wrap` above, and the only reason it is
          there: a form-level error takes its own line and pushes the buttons
          below it. That costs the pairing on the rare path where the server
          refused the start — which is the path where the message should be the
          widest thing on screen anyway.
        */}
        {errors.form !== undefined && (
          <p className="w-full text-label text-red-600">{errors.form}</p>
        )}

        {onCancel !== undefined && (
          <Button variant="ghost" onClick={onCancel} disabled={busy} className="flex-none">
            Cancel
          </Button>
        )}
      </div>
    </div>
  );
}
