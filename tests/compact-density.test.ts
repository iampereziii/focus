/**
 * THE COMPACT DENSITY PASS — standing guards
 * (feature-brief-design-system-pass.md, 2026-09-07).
 *
 * Same shape and job as `guardrails.test.ts` and `backlog-plainness.test.ts`:
 * not unit tests of behaviour, but standing checks that a decision stays
 * decided. Vitest has no layout engine, so no height or width can be asserted
 * here — the measurements live in the brief and in the mockups. What CAN be
 * pinned is the small set of classes and structures those measurements rest on,
 * and those are what break first.
 *
 * The load-bearing claim of the whole pass is that it is a RENDERING pass:
 * density changes what the same facts feel like, never which facts are present.
 * The `compact:hidden` census below is the assertion that keeps it honest — the
 * one place anything is hidden is the WHY on the session screen, and it ships
 * with the control that reveals it.
 *
 * `short-viewport-gate.test.ts` owns the threshold itself and the gate's own
 * reachability guarantee. This file owns everything else the pass touched.
 */

import { describe, expect, it } from "vitest";
import { readFileSync, readdirSync } from "node:fs";
import path from "node:path";

const root = path.resolve(__dirname, "..");
const read = (rel: string) => readFileSync(path.join(root, rel), "utf8");

const css = read("src/app/globals.css");
const ui = read("src/components/ui/index.tsx");
const shell = read("src/components/AppShell.tsx");
const capture = read("src/components/capture/QuickCapture.tsx");
const grid = read("src/components/interrupt/InterruptGrid.tsx");
const session = read("src/components/session/SessionView.tsx");
const gate = read("src/components/session/GateForm.tsx");
const checkIn = read("src/components/session/CheckInPrompt.tsx");

/**
 * Comments stripped, so a census counts what SHIPS rather than what is
 * described. Every file in this pass documents the class it replaced — a count
 * that included prose would be counting the explanation.
 */
const codeOnly = (source: string) =>
  source.replace(/\/\*[\s\S]*?\*\//g, "").replace(/^\s*\/\/.*$/gm, "");

/** Every `.tsx` under `src/`, so a census can cover files not named above. */
function allComponentSources(): { rel: string; source: string }[] {
  const out: { rel: string; source: string }[] = [];
  const walk = (dir: string) => {
    for (const entry of readdirSync(path.join(root, dir), { withFileTypes: true })) {
      const rel = `${dir}/${entry.name}`;
      if (entry.isDirectory()) walk(rel);
      else if (entry.name.endsWith(".tsx")) out.push({ rel, source: read(rel) });
    }
  };
  walk("src");
  return out;
}

describe("density never removes information", () => {
  it("hides exactly one thing under `compact`, and it is the WHY", () => {
    // `compact:hidden` is the only way this pass could quietly drop something,
    // so it is counted rather than trusted. One occurrence, in SessionView, on
    // the WHY paragraph — and the FINISH LINE is never a candidate: it is the
    // bound the check-in asks you to judge against.
    const uses = allComponentSources().filter((f) => codeOnly(f.source).includes("compact:hidden"));
    expect(uses.map((f) => f.rel)).toEqual(["src/components/session/SessionView.tsx"]);
    expect(codeOnly(session).match(/compact:hidden/g)).toHaveLength(1);
  });

  it("ships the reveal alongside the thing it hides", () => {
    // A collapse with no control is a deletion. The toggle is `/log`'s
    // affordance verbatim, and it exists ONLY where something is collapsed —
    // `hidden compact:inline`, so a comfortable viewport never renders it.
    expect(session).toContain("hidden shrink-0 text-label underline decoration-dotted");
    expect(session).toContain("compact:inline");
    expect(session).toContain("aria-expanded={showWhy}");
  });

  it("keeps the sub-line on `/`, which is content and not decoration", () => {
    // It is the sentence that stopped "Unfinished" reading like an inbox after
    // ADR-0004. It shrinks; it does not go.
    expect(read("src/components/session/BacklogList.tsx")).toContain("Picked up, not finished.");
  });
});

describe("the touch floor — density may not shrink a tap target", () => {
  it("declares a 40 px floor on coarse pointers only", () => {
    expect(css).toMatch(/@media \(pointer: coarse\)/);
    expect(css).toMatch(/min-height: 40px/);
  });

  it("puts the floor on every pressable primitive", () => {
    // ADR-0003 budgets an interrupt at ONE TAP. A target too small to hit is
    // that budget failing, not a cosmetic regression.
    expect(ui).toMatch(/className=\{`tap inline-flex items-center justify-center gap-2 rounded-lg/);
    expect(ui).toMatch(/className=\{`tap grid overflow-hidden rounded-lg/);
    expect(capture).toContain("tap inline-flex");
  });
});

describe("the start affordance is laid out, not floating", () => {
  it("has no fixed floating button anywhere", () => {
    // The FAB was the app's only `position: fixed` control outside the gate
    // overlay, and in a small window it landed on `Close out` and on
    // `Load older weeks`. Nothing may float over the primary control again.
    for (const { source } of allComponentSources()) {
      expect(codeOnly(source)).not.toMatch(/fixed bottom-\d/);
    }
  });

  it("renders the trigger in the nav, and hides it where it is a no-op", () => {
    expect(shell).toContain("showTrigger={!onSessionScreen}");
    expect(capture).toContain("{showTrigger && (");
  });

  it("leaves ⌘K bound from every page, including the session screen", () => {
    // The chord is what the 150 ms budget is measured from, and on the session
    // screen it NAVIGATES rather than opening the gate — so the component stays
    // mounted even when its button is not rendered.
    expect(capture).toMatch(/e\.key\.toLowerCase\(\) === "k"/);
    expect(capture).toContain("router.push(`/session/${active.id}`)");
    expect(shell).toContain("<QuickCapture");
  });
});

describe("SegmentedControl — the row that cannot overflow", () => {
  it("lays out equal columns rather than intrinsic flex children", () => {
    // `flex gap-2` with `px-4` children is what wrapped "30 min" onto two lines
    // in a 360 px window. `1fr` columns are as wide as the container, never
    // as wide as the labels.
    expect(ui).toContain("repeat(${options.length}, minmax(0, 1fr))");
    expect(ui).toContain('<span className="truncate">{opt.label}</span>');
  });

  it("names WHICH segment is in flight, like every other write control", () => {
    // By value, or by position where `null` is a real value (the gate's Off).
    expect(ui).toContain("pending !== null && pending === opt.value");
    expect(ui).toContain("pendingIndex !== null ? i === pendingIndex");
    expect(ui).toContain("animate-spin");
  });

  it("replaced all four hand-rolled button rows", () => {
    for (const source of [gate, grid, session, checkIn]) {
      expect(source).toContain("SegmentedControl");
    }
    // And none of them kept the shape that broke.
    expect(gate).not.toMatch(/<div className="flex gap-2">\s*\{INTERVALS/);
    expect(grid).not.toContain('grid grid-cols-4 gap-2');
    expect(session).not.toMatch(/<div className="flex gap-2">\s*\{CLOSE_STATUSES/);
  });
});

describe("ADR-0003's interrupt budget survives the compaction", () => {
  it("still offers all seven targets", () => {
    for (const tag of ['tag: "pr"', 'tag: "alert"', 'tag: "dm"', 'tag: "meeting"', 'tag: "other"']) {
      expect(grid).toContain(tag);
    }
    expect(grid).toContain(">\n        Filler\n      </Button>");
    expect(grid).toContain(">\n        I drifted\n      </Button>");
  });

  it("keeps `Filler` and `I drifted` full-width on their own rows (Gap 24c)", () => {
    // Filler beside `Meeting` and `Other` read as though all three produced a
    // filler session; that draft was rejected and is not re-proposed here. And
    // `I drifted` closes the session irreversibly (Rule 5) — it never
    // neighbours a routine control.
    expect(grid.match(/className="w-full"/g)).toHaveLength(2);
  });

  it("dropped the decorative non-target cell rather than shrinking it", () => {
    // It existed only to fill the hole a 3-column grid left under five cells.
    // Five equal columns have no hole.
    expect(grid).not.toContain("Keeps the grid square");
    expect(grid).not.toContain("border-dashed");
  });

  it("still writes `kind` and `interruptTag` in one gesture", () => {
    expect(grid).toContain('kind: "pulled"');
    expect(grid).toContain("interruptTag: tag");
  });
});

describe("the landscape pass — the window is filled, not just fitted", () => {
  /**
   * Measured at 500 px wide (the real window is 500 × 375–485), by rendering the
   * components to static markup and reading `getBoundingClientRect` in headless
   * Chromium — not by arithmetic, which was wrong by 46 px the first time:
   *
   *   gate form      393.1 px → 282.6 px
   *   backlog main   320.7 px → 230.3 px
   *   session main   324.4 px → 327.4 px  (its problem was dead space, not height)
   *
   * None of that is assertable here — Vitest has no layout engine — so what is
   * pinned instead is the small set of classes those numbers depend on.
   */
  it("pairs fields UNCONDITIONALLY — 500 px is a floor, not a guess", () => {
    // This assertion INVERTED on 2026-09-07, and the reason is that the window
    // stopped being a guess. It used to REQUIRE `compact:min-w-[11rem]` on every
    // paired field so a pair would wrap rather than squash below ~362 px.
    //
    // The width is now MEASURED: a hard floor of 500 px, never narrower. A wrap
    // that can never fire is not robustness — it is a row whose HEIGHT nobody
    // can predict, and height (337 px at the shortest) is the axis that actually
    // runs out. Fixing the row count is what makes the height budget spendable.
    for (const rel of [
      "src/components/session/GateForm.tsx",
      "src/components/session/PromoteForm.tsx",
    ]) {
      const src = codeOnly(read(rel));
      expect(src, rel).not.toContain("compact:min-w-[11rem]");
      expect(src, rel).not.toContain("compact:flex-wrap");
    }
    // Still a pair in the promote form: two fields sharing the row via
    // `min-w-0 flex-1`. The gate's WHAT/Topic pair is gone since ADR-0008
    // removed Topic, so WHAT stands alone and only the footer pairs there.
    const promote = codeOnly(read("src/components/session/PromoteForm.tsx"));
    expect((promote.match(/min-w-0 flex-1/g) ?? []).length).toBeGreaterThanOrEqual(2);
  });

  it("gives the interval row the footer's spare width, Cancel only its word", () => {
    // The interval carries four labels that must stay legible; under the fluid
    // ramp an even split truncated "30 min" to "30 …" at tall viewports. Since
    // 2026-12-01 the interval row is also the start control, so Start is gone
    // and the row takes all the spare width beside a fixed-width Cancel.
    expect(codeOnly(gate)).toContain('className="min-w-0 flex-1"');
    expect(codeOnly(gate)).toContain('className="flex-none"');
  });

  it("spends `/`'s row width on the title, not on the word `Drop`", () => {
    // `Drop` as text cost every row ~40px in a 500px window split across two
    // topic columns, which is what squeezed titles to ~15 characters. Demoted
    // by WEIGHT, never by presence (brief Risk 2): still always rendered, still
    // a `tap` target, still named for screen readers.
    const backlog = codeOnly(read("src/components/session/BacklogList.tsx"));
    expect(backlog).not.toMatch(/>\s*Drop\s*</);
    expect(backlog).toContain("aria-label={`Drop: ${task.what}`}");
    expect(backlog).toContain("tap mr-1 flex h-7 w-7 shrink-0");
    // And the truncated title recovers on hover at no layout cost.
    expect(backlog).toContain("title={task.what}");
  });

  it("renders `/` as ONE flat list, with no wrapping row left (ADR-0008)", () => {
    // Inverted 2026-11-30. `/` kept the one deliberate wrap in the app — topic
    // groups laid into the width, because their count was data. ADR-0008
    // removed Topic, so there are no groups to wrap and no row whose height
    // depends on data.
    const backlog = codeOnly(read("src/components/session/BacklogList.tsx"));
    expect(backlog).not.toContain("flex-wrap");
    expect(backlog).not.toContain("min-w-[13rem]");
    expect(backlog.match(/<ul\b/g)?.length).toBe(2); // the pinned list + the one task list
  });

  it("makes the session screen as tall as the window, without a second copy of the nav height", () => {
    // `body` is already `min-h-full flex flex-col` with the nav and this as its
    // only two children, so `flex-1` needs no `calc()` — and there is no nav
    // height written down twice to drift apart.
    // Asserted as separate classes, not as one contiguous run: `compact:max-w-none`
    // now sits between them in the same string.
    for (const cls of ["compact:flex", "compact:flex-1", "compact:flex-col"]) {
      expect(session).toContain(cls);
    }
    expect(session).not.toMatch(/calc\(100dvh/);
  });

  it("distributes the slack with a spacer, not with `mt-auto`", () => {
    // `space-y-*` sets `margin-top` on every sibling at a higher specificity than
    // `mt-auto`, so the auto margin loses silently and the controls stay wherever
    // the content ended. `flex-grow` is not a margin.
    expect(session).toContain('aria-hidden className="hidden compact:block compact:flex-1"');
    expect(session).not.toContain("compact:mt-auto");
  });

  it("does NOT pair `Filler` with `I drifted` to save a row", () => {
    // It was drawn that way and rejected on measurement: the screen already fits
    // 375 px, so the 30 px was buying nothing — and `I drifted` closes the
    // session irreversibly (Rule 5), so a 50/50 mis-tap target beside it is the
    // one trade this pass will not make.
    expect(grid.match(/className="w-full"/g)).toHaveLength(2);
  });

  it("keeps all three check-in answers when the prompt becomes one row", () => {
    expect(checkIn).toContain("flex items-center gap-rhythm");
    for (const label of ['label: "Yes"', 'label: "Done"', 'label: "I drifted"']) {
      expect(checkIn).toContain(label);
    }
  });
});

describe("the fluid ramp — four roles, floors raised 2026-09-09, keyed to height", () => {
  /**
   * The compact pass bought height by shaving type, which is the cheapest lever
   * and the wrong one. It left SEVEN sizes — 10 px used twelve times, 11 px
   * sixteen — where `feature-brief-backlog-ui-redesign.md` says in as many words
   * "Three type sizes on the screen, no more". Everything from 10 to 13 px read
   * as one grey texture, so nothing led. Raising the floor collapsed the ramp on
   * its own: 10 and 11 both became 12.
   *
   * ── WHAT CHANGED, 2026-09-07 ───────────────────────────────────────────────
   *
   * The four sizes are now four ROLE TOKENS whose values are `clamp()`s on `vh`,
   * because the window's height is a RANGE (337–815 px) rather than a number and
   * one fixed size cannot serve both ends of it.
   *
   * This makes the floor STRONGER, not weaker. It used to be a census of four
   * class names — which a fifth class evades by simply not being on the list.
   * The floor is now the `min` argument of a `clamp()`, so it is asserted
   * directly and nothing can render under it.
   */
  const ROLES = ["label", "body", "title", "clock"];

  /** `--text-<role>: clamp(<min>, …)` → the min, in rem. */
  function floorRem(role: string): number {
    const m = new RegExp(`--text-${role}:\\s*clamp\\(\\s*([0-9.]+)rem`).exec(css);
    if (m === null) throw new Error(`no clamped --text-${role} in globals.css`);
    return Number(m[1]);
  }

  it("declares exactly four type roles, and no fifth", () => {
    const declared = [...css.matchAll(/--text-([a-z]+):/g)].map((m) => m[1]);
    expect([...new Set(declared)].sort()).toEqual([...ROLES].sort());
  });

  it("puts every role's floor at or above the WCAG 12 px absolute minimum", () => {
    // 0.75rem = 12 px. This is no longer each role's OWN floor (see the next
    // test) — it is the absolute minimum nothing may ever render under,
    // structurally rather than by a census that a fifth class could evade.
    for (const role of ROLES) {
      expect(floorRem(role), `--text-${role}`).toBeGreaterThanOrEqual(0.75);
    }
  });

  it("holds the raised floors from feature-brief-larger-type-floors.md (2026-09-09, raised again same day)", () => {
    // THE SAFETY ARGUMENT NOW: the architect calibrated this second raise
    // against 105% browser zoom on the first raise's shipped floors — a
    // literal, uniform re-scale of the whole ramp — and it lands within
    // rounding of a flat +1 px step on every role. The 337 px hand check from
    // the first raise (Risk 1) has NOT been re-run against these numbers; it
    // is now more important, not less, since there is less headroom to spend.
    expect(floorRem("label")).toBe(0.875); // 14 px
    expect(floorRem("body")).toBe(0.9375); // 15 px
    expect(floorRem("title")).toBe(1.125); // 18 px
    expect(floorRem("clock")).toBe(1.4375); // 23 px
  });

  it("scales every role with viewport height, and caps it", () => {
    // A `clamp()` whose middle term has no `vh` is a fixed size wearing a
    // clamp's clothes — it would not respond to the resize this pass exists for.
    for (const role of ROLES) {
      const decl = new RegExp(`--text-${role}:\\s*(clamp\\([^;]+\\));`).exec(css);
      expect(decl, `--text-${role}`).not.toBeNull();
      expect(decl![1], `--text-${role}`).toContain("vh");
      expect(decl![1].split(",").length, `--text-${role} needs a max`).toBe(3);
    }
  });

  it("leaves the growth formula untouched on every role — only the floor moved", () => {
    // feature-brief-larger-type-floors.md Risk 4: recomputing the middle term so
    // the ramp keeps growing across the whole 337–815 range was considered and
    // rejected, on both raises. The `vh` coefficient is pinned here so a future
    // edit can't silently "fix" the now-later growth onset back in — that is a
    // deliberate re-open of Risk 4, not a bug.
    const MID: Record<string, string> = {
      label: "0.6rem + 0.55vh",
      body: "0.65rem + 0.6vh",
      title: "0.7rem + 0.95vh",
      clock: "0.9rem + 1.6vh",
    };
    for (const role of ROLES) {
      const decl = new RegExp(`--text-${role}:\\s*(clamp\\([^;]+\\));`).exec(css);
      expect(decl, `--text-${role}`).not.toBeNull();
      expect(decl![1], `--text-${role}`).toContain(MID[role]);
    }
  });

  it("moves `label`'s cap only because its floor caught up to it — the other three didn't need to", () => {
    // The second raise pushed `label`'s floor (0.875rem) to exactly where its
    // cap used to sit, which would have collapsed it to a fixed value with zero
    // headroom at any height. Its cap moved to 0.9375rem for that reason alone.
    // `body` / `title` / `clock` keep their original caps: each role's
    // preferred value at 815 px still clears its new floor, so there is real
    // (if smaller) growth left in the top of the range without moving anything.
    const CAP: Record<string, string> = {
      label: "0.9375rem", // moved: floor caught the old 0.875rem cap
      body: "1rem", // unchanged
      title: "1.375rem", // unchanged
      clock: "2.25rem", // unchanged
    };
    for (const role of ROLES) {
      const decl = new RegExp(`--text-${role}:\\s*(clamp\\([^;]+\\));`).exec(css);
      expect(decl, `--text-${role}`).not.toBeNull();
      expect(decl![1], `--text-${role}`).toContain(`, ${CAP[role]})`);
    }
  });

  it("leaves no fixed type size anywhere in the tree", () => {
    // Every call site names a ROLE. A raw `text-sm` is a fifth size by another
    // name, and an arbitrary `text-[0.8125rem]` is the old ramp growing back.
    for (const { rel, source } of allComponentSources()) {
      expect(codeOnly(source), rel).not.toMatch(/\btext-\[[0-9.]+rem\]/);
      expect(codeOnly(source), rel).not.toMatch(/\btext-(xs|sm|base|lg|xl|2xl|3xl|4xl)\b/);
    }
  });
});

describe("`compact:` carries layout; the fluid ramp carries size", () => {
  /**
   * The division of labour that lets ONE threshold coexist with a continuous
   * height response. `compact:` may move things — flex direction, wrapping, a
   * rule, the single WHY reveal — but it may never SIZE them, because a size
   * behind a threshold is a second ramp, and two ramps is exactly what this pass
   * replaced.
   *
   * Keyword values are layout, not scale: `p-0` is the sheet going full-bleed,
   * `max-w-none` is un-centring, `min-h-full` and `min-w-0` are flex resets. A
   * numeric step or a rem length is scale, and that is what this forbids.
   */
  it("has no sized `compact:` utility left in the tree", () => {
    const SCALE =
      /compact:(?:text-|space-[xy]-|gap-(?:[xy]-)?|[pm][trblxy]?-|min-[hw]-|max-[hw]-)([^\s"`}]+)/g;
    const KEYWORD = new Set(["0", "none", "full", "auto", "px", "screen", "fit", "min", "max"]);
    const offenders: string[] = [];
    for (const { rel, source } of allComponentSources()) {
      for (const m of codeOnly(source).matchAll(SCALE)) {
        if (!KEYWORD.has(m[1])) offenders.push(`${rel}: ${m[0]}`);
      }
    }
    expect(offenders).toEqual([]);
  });

  it("still moves things around — the layout arm is load-bearing", () => {
    // The rule above must not be satisfiable by deleting `compact:` outright.
    expect(codeOnly(session)).toContain("compact:flex-row");
    expect(codeOnly(ui)).toContain("compact:min-h-full");
    expect(codeOnly(read("src/components/session/BacklogList.tsx"))).toContain("compact:flex-1");
  });
});

describe("the window is filled, and nothing exceeds it", () => {
  const mains = [
    ["src/components/session/SessionView.tsx", session],
    ["src/components/session/BacklogList.tsx", read("src/components/session/BacklogList.tsx")],
    ["src/app/(app)/log/page.tsx", read("src/app/(app)/log/page.tsx")],
  ] as const;

  it("gives every screen the full height, not just the session one", () => {
    // The first cut of this applied `flex-1` to SessionView alone, which is why
    // `/` sat in 185 px of nothing in a 430 px window.
    for (const [rel, source] of mains) {
      expect(codeOnly(source), rel).toContain("compact:flex-1");
    }
  });

  it("drops the mx-auto centring under compact on every screen", () => {
    // A centred container splits overflow EVENLY, so half goes off the left —
    // where every label sits. This is what rendered "Unfinished" as "nfinished".
    for (const [rel, source] of mains) {
      expect(codeOnly(source), rel).toContain("compact:max-w-none");
    }
  });

  it("uses no fixed pixel width under compact", () => {
    // A fixed width cannot shrink, so it pushes the row instead of yielding.
    for (const { rel, source } of allComponentSources()) {
      expect(codeOnly(source), rel).not.toMatch(/compact:w-\[[0-9.]+rem\]/);
    }
  });

  it("centres the empty state instead of pinning it to the top", () => {
    expect(read("src/components/session/BacklogList.tsx")).toContain(
      "compact:flex compact:flex-1 compact:items-center",
    );
  });

  it("puts the gate's action row on the floor, behind a rule", () => {
    expect(gate).toContain("border-t border-border pt-rhythm");
    expect(gate).toContain('aria-hidden className="flex-1"');
  });
});

describe("the app is monochrome by design — no colour anywhere (ADR-0008)", () => {
  /**
   * Rewritten 2026-11-30. `globals.css` used to reserve colour for `Topic.color`,
   * and the scratch pad was tinted with it because that hue meant "which topic
   * this belongs to". ADR-0008 removed Topic, so colour has nothing left to
   * mean, and none is used. "Add some colour" is now a reversal of ADR-0008 that
   * needs its own ADR — these checks are what make that visible.
   */
  it("declares no new colour custom property", () => {
    // The eight neutrals, and nothing else. A ninth is the accent token this
    // repo decided not to have.
    const declared = [...css.matchAll(/^\s*--([a-z-]+):\s*#/gm)].map((m) => m[1]);
    expect([...new Set(declared)].sort()).toEqual([
      "background",
      "border",
      "border-strong",
      "foreground",
      "muted",
      "surface",
      "surface-hover",
      "surface-raised",
    ]);
  });

  it("gives the pad the neutral spine on EVERY session, with no colour as data", () => {
    // Was "takes the pad's colour from `topic.color`" plus a neutral fallback
    // for interrupts. The fallback is now the only branch.
    expect(session).toContain("border-l-2 border-border-strong");
    expect(codeOnly(session)).not.toMatch(/\.color\b/);
    expect(codeOnly(session)).not.toContain("color-mix");
    expect(codeOnly(session)).not.toMatch(/#[0-9a-fA-F]{3,8}\b/);
  });

  it("renders no data-driven colour on `/` either", () => {
    const backlog = codeOnly(read("src/components/session/BacklogList.tsx"));
    expect(backlog).not.toMatch(/\.color\b/);
    expect(backlog).not.toContain("color-mix");
  });

  it("keeps the pad ephemeral — colour is presentation, not persistence", () => {
    expect(session).toContain("useAutoGrow(scratch)");
    expect(session).toContain("writeScratchDraft");
    expect(session).not.toMatch(/topic[^\n]*writeScratchDraft/);
  });
});

describe("the session screen keeps its one-task shape", () => {
  it("puts the clock beside the title only under `compact`", () => {
    // Comfortable is `flex-col`, which renders identically to the block layout
    // it replaced. Nothing above the threshold moved.
    expect(session).toContain("flex flex-col gap-rhythm-tight compact:flex-row");
    expect(session).toContain("text-clock");
  });

  it("separates `Close out` from `I drifted` with a rule, not just space", () => {
    expect(session).toContain("border-t border-border pt-rhythm");
  });

  it("still derives the clock rather than storing one (ADR-0002)", () => {
    expect(session).toContain("<ElapsedClock");
    expect(session).not.toMatch(/setInterval\(/);
  });
});
