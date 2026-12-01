/**
 * A `Field` around a button row must render as a GROUP, not a `<label>`.
 *
 * A `<label>` forwards every click on its text to its first labelable
 * descendant. Around a `SegmentedControl` that is the first button, so a click
 * on the label or hint pressed it. Since the gate's interval row became its
 * start control (2026-12-01), that meant a stray click on "Start, checking in
 * every" started a 30-minute session. `Field`'s `group` prop renders a
 * `<div role="group">` named by the label instead.
 */
import { describe, expect, it } from "vitest";
import { readFileSync, readdirSync, statSync } from "node:fs";
import path from "node:path";

const root = path.resolve(__dirname, "..");
const read = (rel: string) => readFileSync(path.join(root, rel), "utf8");

function tsxFiles(dir: string): string[] {
  return readdirSync(path.join(root, dir)).flatMap((name) => {
    const rel = path.join(dir, name);
    if (statSync(path.join(root, rel)).isDirectory()) return tsxFiles(rel);
    return rel.endsWith(".tsx") ? [rel] : [];
  });
}

describe("Field — a button row is a group, never a <label>", () => {
  it("renders a labelled div when `group` is set", () => {
    const ui = read("src/components/ui/index.tsx");
    expect(ui).toContain('<div role="group" aria-labelledby={labelId}');
  });

  it("every Field wrapping a SegmentedControl carries `group`", () => {
    let checked = 0;
    for (const rel of tsxFiles("src")) {
      const src = read(rel);
      for (const m of src.matchAll(/<Field\b([\s\S]*?)>([\s\S]*?)<\/Field>/g)) {
        if (!m[2].includes("<SegmentedControl")) continue;
        checked++;
        expect(m[1], `${rel}: Field around a SegmentedControl`).toMatch(/\n\s*group\b/);
      }
    }
    // GateForm's interval row, PromoteForm's interval and disposition rows.
    expect(checked).toBeGreaterThanOrEqual(3);
  });
});
