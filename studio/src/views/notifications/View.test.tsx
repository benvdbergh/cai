// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import {
  CaidError,
  CaidTimeoutError,
  CaidUnreachableError,
  installCaidBridge,
  resetCaidBridge,
  type CaidCall,
} from "../../caid/browser.ts";
import { buttonName } from "../../ui/a11y.ts";
import { OFFLINE_FIXTURE_LABEL, SAMPLE_LABEL } from "../../ui/kit/index.tsx";
import { retryLabel } from "../../ui/states.tsx";
import { FIXTURE_NOTIFICATIONS, type JumpTarget } from "./fixture.ts";
import {
  EMPTY_TITLE,
  ERROR_TITLE,
  formatWhen,
  jumpLabel,
  LIST_TITLE,
  LOADING_LABEL,
  SEPARATION_TEXT,
  View,
} from "./View.tsx";

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
  resetCaidBridge();
});

function targetOf(kind: JumpTarget["kind"]): JumpTarget {
  const target = FIXTURE_NOTIFICATIONS.flatMap((row) => row.targets).find((item) => item.kind === kind);
  if (!target) throw new Error(`missing ${kind} target`);
  return target;
}

describe("Notifications list", () => {
  it("shows the title and states the separation", () => {
    // covers: AC-039.1
    render(<View connection="offline" />);
    expect(screen.getByRole("heading", { name: LIST_TITLE })).toBeTruthy();
    expect(screen.getByText(SEPARATION_TEXT, { exact: false })).toBeTruthy();
    expect(screen.queryByRole("heading", { name: "Review queue" })).toBeNull();
  });

  it("omits review decisions", () => {
    // covers: AC-039.2
    render(<View connection="offline" />);
    for (const name of ["Confirm", "Reject", "Merge", "Reassign", "Accept"]) {
      expect(screen.queryByRole("button", { name })).toBeNull();
    }
  });

  it("shows id, title, kind, detail, and time on each fixture row", () => {
    // covers: AC-039.3
    render(<View connection="offline" />);
    const items = screen.getAllByRole("listitem");
    expect(items.length).toBe(FIXTURE_NOTIFICATIONS.length);
    for (const row of FIXTURE_NOTIFICATIONS) {
      const item = items.find((node) => node.textContent?.includes(row.id));
      if (!item) throw new Error(row.id);
      expect(item.textContent).toContain(row.id);
      expect(item.textContent).toContain(row.title);
      expect(item.textContent).toContain(row.kind);
      expect(item.textContent).toContain(row.detail);
      expect(item.textContent).toContain(row.when);
      expect(row.kind === "notify" || row.kind === "result").toBe(true);
    }
  });

  it("opens a node from a jump link", () => {
    // covers: AC-039.4
    const target = targetOf("node");
    const onJump = vi.fn();
    render(<View connection="offline" onJump={onJump} />);
    fireEvent.click(screen.getByRole("button", { name: jumpLabel(target) }));
    expect(onJump).toHaveBeenCalledWith(target);
    expect(target.kind).toBe("node");
  });

  it("opens a note from a jump link", () => {
    // covers: AC-039.5
    const target = targetOf("note");
    const onJump = vi.fn();
    render(<View connection="offline" onJump={onJump} />);
    fireEvent.click(screen.getByRole("button", { name: jumpLabel(target) }));
    expect(onJump).toHaveBeenCalledWith(target);
    expect(target.kind).toBe("note");
  });

  it("opens a file from a jump link", () => {
    // covers: AC-039.6
    const target = targetOf("file");
    const onJump = vi.fn();
    render(<View connection="offline" onJump={onJump} />);
    fireEvent.click(screen.getByRole("button", { name: jumpLabel(target) }));
    expect(onJump).toHaveBeenCalledWith(target);
    expect(target.kind).toBe("file");
  });

  it("asks the host to open each jump target when the mount passes no handler", () => {
    const postMessage = vi.fn();
    installCaidBridge({ postMessage });
    render(<View connection="offline" />);
    for (const kind of ["node", "note", "file"] as const) {
      fireEvent.click(screen.getAllByRole("button", { name: jumpLabel(targetOf(kind)) })[0]!);
    }
    expect(postMessage.mock.calls.map(([message]) => message)).toEqual([
      { type: "cai-open-note", node: "AP-0017a1b2-c3d4" },
      { type: "cai-open-note", node: "NOTE-9f0e1d2c-3b4a" },
      { type: "cai-open-note", path: "vault/TO BE SORTED/digital-channels-team-page.md" },
    ]);
  });

  it("shows the empty state when the list has no row", () => {
    // covers: AC-039.7
    render(<View model={{ status: "ready", items: [] }} />);
    expect(screen.getByText(EMPTY_TITLE)).toBeTruthy();
    expect(screen.queryByRole("list", { name: LIST_TITLE })).toBeNull();
    expect(screen.queryByText("Inbox classification reported")).toBeNull();
  });

  it("shows the error state and retries", () => {
    // covers: AC-039.8
    const onRetry = vi.fn();
    render(
      <View
        model={{ status: "error", items: [], detail: "The list could not be read." }}
        onRetry={onRetry}
      />,
    );
    expect(screen.getByText(ERROR_TITLE)).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: buttonName(retryLabel(), ERROR_TITLE) }));
    expect(onRetry).toHaveBeenCalledTimes(1);
  });

  it("shows the loading state while the load runs", () => {
    // covers: AC-039.9
    render(<View model={{ status: "loading", items: [] }} />);
    expect(screen.getByText(LOADING_LABEL)).toBeTruthy();
    expect(screen.queryByRole("list", { name: LIST_TITLE })).toBeNull();
  });

  it("loads live notifications from GET /notifications with no SampleNotice", async () => {
    const call: CaidCall = vi.fn(async (method, path) => {
      expect(method).toBe("GET");
      expect(path).toBe("/notifications");
      return {
        items: [
          {
            id: "NT-9001",
            title: "Live edge applied",
            detail: "Stored DEPENDS_ON between APP-1 and APP-2.",
            kind: "result",
            at: "2026-12-09T14:30:00Z",
            targets: [{ kind: "node", id: "APP-1" }],
          },
        ],
      };
    });
    render(<View connection="probe" call={call} />);
    expect(await screen.findByText("Live edge applied")).toBeTruthy();
    expect(screen.getByText("NT-9001")).toBeTruthy();
    expect(screen.getByRole("button", { name: "Open node APP-1" })).toBeTruthy();
    expect(screen.queryByText(new RegExp(SAMPLE_LABEL))).toBeNull();
    expect(screen.queryByText(OFFLINE_FIXTURE_LABEL)).toBeNull();
  });

  it("shows EmptyState when GET /notifications returns an empty items list", async () => {
    const call: CaidCall = vi.fn(async () => ({ items: [] }));
    render(<View connection="probe" call={call} />);
    expect(await screen.findByText(EMPTY_TITLE)).toBeTruthy();
    expect(screen.queryByText(OFFLINE_FIXTURE_LABEL)).toBeNull();
    expect(screen.queryByText(new RegExp(SAMPLE_LABEL))).toBeNull();
  });

  it("shows ErrorState on timeout or HTTP error and never falls back to fixtures", async () => {
    const call: CaidCall = vi.fn(async () => {
      throw new CaidTimeoutError("caid did not respond to GET /notifications within 15s.", 15_000);
    });
    render(<View connection="probe" call={call} />);
    expect(await screen.findByText(ERROR_TITLE)).toBeTruthy();
    expect(screen.getByText(/did not respond to GET \/notifications/)).toBeTruthy();
    expect(screen.queryByText("Inbox classification reported")).toBeNull();

    cleanup();
    const httpCall: CaidCall = vi.fn(async () => {
      throw new CaidError(500, "Notifications store failed.");
    });
    render(<View connection="probe" call={httpCall} />);
    expect(await screen.findByText("Notifications store failed.")).toBeTruthy();
    expect(screen.queryByText("Inbox classification reported")).toBeNull();
  });

  it("falls back to fixture rows with OfflineFixtureNotice only when unreachable in probe mode", async () => {
    const call: CaidCall = vi.fn(async () => {
      throw new CaidUnreachableError("caid is down");
    });
    render(<View connection="probe" call={call} />);
    expect(await screen.findByText(OFFLINE_FIXTURE_LABEL)).toBeTruthy();
    expect(screen.getByText("Inbox classification reported")).toBeTruthy();
    expect(screen.queryByText(new RegExp(SAMPLE_LABEL))).toBeNull();

    cleanup();
    render(<View connection="live" call={call} />);
    expect(await screen.findByText(ERROR_TITLE)).toBeTruthy();
    expect(screen.queryByText("Inbox classification reported")).toBeNull();
  });

  it("formats ISO timestamps into today, yesterday, or date labels", () => {
    const now = new Date(2026, 11, 9, 16, 0, 0);
    const today = new Date(2026, 11, 9, 9, 5, 0).toISOString();
    const yesterday = new Date(2026, 11, 8, 18, 2, 0).toISOString();
    const older = new Date(2026, 10, 9, 8, 6, 0).toISOString();
    expect(formatWhen(today, now)).toBe("today 09:05");
    expect(formatWhen(yesterday, now)).toBe("yesterday 18:02");
    expect(formatWhen(older, now)).toBe("9 Nov 08:06");
    expect(formatWhen("not-a-date", now)).toBe("not-a-date");
  });
});
