// @vitest-environment jsdom
/**
 * The gate's interval row IS its start control (2026-12-01, PR #32).
 *
 * The source-pinning tests elsewhere check the wiring by reading the file. This
 * one renders `GateForm` and taps it, and checks the one thing that matters:
 * what goes over the wire. The gate must still refuse an incomplete start
 * (Rules 2, 3), the interval sent must be the one chosen (Rule 26a, `Off` as
 * `null`), and a click on the row's label must start nothing (brief Risk 11).
 *
 * Written with `createElement` rather than JSX so it stays a `.test.ts` file
 * under the existing Vitest `include`.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createElement } from "react";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";

const push = vi.fn();
vi.mock("next/navigation", () => ({
  useRouter: () => ({ push, replace: vi.fn(), refresh: vi.fn(), back: vi.fn() }),
}));

import { GateForm } from "@/components/session/GateForm";
import type { Task } from "@/types/db";

type Posted = { url: string; body: Record<string, unknown> };
let posted: Posted[] = [];

beforeEach(() => {
  posted = [];
  push.mockReset();
  vi.stubGlobal(
    "fetch",
    vi.fn(async (url: string, init?: RequestInit) => {
      posted.push({ url, body: JSON.parse(String(init?.body ?? "null")) as Record<string, unknown> });
      return new Response(JSON.stringify({ data: { id: "s-1" } }), {
        status: 201,
        headers: { "content-type": "application/json" },
      });
    }),
  );
});

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

function fill(label: RegExp, value: string) {
  fireEvent.change(screen.getByRole("textbox", { name: label }), { target: { value } });
}

function fillNewTask() {
  fill(/what/i, "Rename the sync job");
  fill(/why/i, "It blocks the deploy.");
  fill(/finish line/i, "Job renamed and green.");
}

describe("GateForm — tapping an interval starts the session", () => {
  it("sends the tapped interval in one POST, then opens the session", async () => {
    render(createElement(GateForm));
    fillNewTask();
    fireEvent.click(screen.getByRole("button", { name: "30 min" }));

    await waitFor(() => expect(push).toHaveBeenCalledWith("/session/s-1"));
    expect(posted).toHaveLength(1);
    expect(posted[0].url).toBe("/api/sessions");
    expect(posted[0].body).toMatchObject({
      kind: "focus",
      what: "Rename the sync job",
      why: "It blocks the deploy.",
      finishLine: "Job renamed and green.",
      checkInIntervalMinutes: 30,
    });
    expect(posted[0].body).not.toHaveProperty("taskId");
  });

  it("sends null for Off — `off` is a first-class answer", async () => {
    render(createElement(GateForm));
    fillNewTask();
    fireEvent.click(screen.getByRole("button", { name: "Off" }));

    await waitFor(() => expect(posted).toHaveLength(1));
    expect(posted[0].body.checkInIntervalMinutes).toBeNull();
  });

  it("refuses an empty WHY or FINISH LINE — the tap sends nothing", async () => {
    render(createElement(GateForm));
    fill(/what/i, "Rename the sync job");
    fireEvent.click(screen.getByRole("button", { name: "60 min" }));

    expect(await screen.findByText(/If you can't write it, don't start/)).toBeTruthy();
    expect(screen.getByText("How will you know you're done?")).toBeTruthy();
    expect(posted).toHaveLength(0);
  });

  it("Enter in WHAT sends the pre-selected interval (60 for a new task)", async () => {
    render(createElement(GateForm));
    fillNewTask();
    fireEvent.keyDown(screen.getByRole("textbox", { name: /what/i }), { key: "Enter" });

    await waitFor(() => expect(posted).toHaveLength(1));
    expect(posted[0].body.checkInIntervalMinutes).toBe(60);
  });

  it("a restart sends the task id and the tapped interval", async () => {
    const task = {
      id: "t-1",
      what: "Rename the sync job",
      why: "It blocks the deploy.",
      finishLine: "Job renamed and green.",
      checkInIntervalMinutes: null,
      status: "backlog",
    } as unknown as Task;
    render(createElement(GateForm, { task }));
    fireEvent.click(screen.getByRole("button", { name: "90 min" }));

    await waitFor(() => expect(posted).toHaveLength(1));
    expect(posted[0].body).toMatchObject({ taskId: "t-1", checkInIntervalMinutes: 90 });
  });

  it("clicking the row's label or hint starts nothing (Risk 11)", async () => {
    render(createElement(GateForm));
    fillNewTask();
    fireEvent.click(screen.getByText("Start, checking in every"));
    fireEvent.click(screen.getByText("tap one to start"));

    // Give any forwarded click a chance to reach `fetch` before asserting.
    await new Promise((r) => setTimeout(r, 20));
    expect(posted).toHaveLength(0);
    expect(screen.getByRole("group", { name: "Start, checking in every" })).toBeTruthy();
  });
});

describe("GateForm — the tapped segment shows it is starting", () => {
  it("marks Off busy too, not only the numbered intervals", async () => {
    // Hold the request open so the busy state can be observed.
    let release: (r: Response) => void = () => {};
    vi.stubGlobal(
      "fetch",
      vi.fn(() => new Promise<Response>((res) => (release = res))),
    );
    render(createElement(GateForm));
    fillNewTask();
    fireEvent.click(screen.getByRole("button", { name: "Off" }));

    await waitFor(() =>
      expect(screen.getByRole("button", { name: "Off" }).getAttribute("aria-busy")).toBe("true"),
    );
    expect(screen.getByRole("button", { name: "30 min" }).getAttribute("aria-busy")).toBeNull();
    release(
      new Response(JSON.stringify({ data: { id: "s-2" } }), {
        status: 201,
        headers: { "content-type": "application/json" },
      }),
    );
    await waitFor(() => expect(push).toHaveBeenCalledWith("/session/s-2"));
  });
});
