import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { act, cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { CaidTimeoutError, CaidUnreachableError, installCaidBridge, resetCaidBridge } from "../../caid/browser.ts";
import { useFlowGlobals } from "../../graph/change/test-env.ts";
import { OFFLINE_FIXTURE_LABEL } from "../../ui/kit/index.tsx";
import { BULK_WHY, CaidDown, CaidHttpError, View, type ReviewCaller, type ReviewItem } from "./View.tsx";

useFlowGlobals();
afterEach(() => {
  cleanup();
  resetCaidBridge();
});

function item(overrides: Partial<ReviewItem> & Pick<ReviewItem, "id" | "kind">): ReviewItem {
  return {
    target_id: "XYZ-a1b2c3d4-e5f6",
    confidence: null,
    evidence: ["Evidence record"],
    cross_domain: false,
    title: overrides.id,
    path: null,
    proposal: null,
    ...overrides,
  };
}

function caller(options: {
  items?: ReviewItem[];
  list?: ReviewCaller["list"];
  decide?: ReviewCaller["decide"];
  domains?: string[];
  applyModel?: ReviewCaller["applyModel"];
}): ReviewCaller {
  return {
    list: options.list ?? (async () => options.items ?? []),
    decide: options.decide ?? (async () => ({ applied: true })),
    domains: async () => options.domains ?? ["organization", "portfolio", "processes", "systems"],
    applyModel: options.applyModel,
  };
}

function button(label: string) {
  return screen.getByRole("button", { name: (value) => value === label });
}

describe("Review queue view", () => {
  it("lists every queue kind from fixtures when caid is down", async () => {
    // covers: AC-038.1
    render(<View caller={caller({ list: async () => { throw new CaidDown(); } })} />);
    expect(await screen.findByText(/EDG-a1b2c3d4-e5f6/)).toBeTruthy();
    for (const label of ["New edge", "Edge confidence", "Unlinked note", "Unclassified", "Classification", "New node", "Merge", "Model proposal", "Realization", "Supersede"]) {
      expect(screen.getAllByText(label).length).toBeGreaterThan(0);
    }
    expect(screen.getByRole("button", { name: "All 10" }).textContent).toBe("All 10");
    expect(screen.getByText("10 open · sorted by confidence")).toBeTruthy();
    expect(screen.getByRole("button", { name: "Accept all above confidence 0.85 (2)" })).toBeTruthy();
    expect(screen.getAllByText("Cross-domain").length).toBeGreaterThan(0);
    await waitFor(() => expect(screen.getByRole("status").textContent).toContain(OFFLINE_FIXTURE_LABEL));
  });

  it("shows a model-file diff and the Apply label", async () => {
    // covers: AC-038.2
    render(
      <View
        caller={caller({
          items: [
            item({
              id: "model:MEM-e1f2a3b4-c5d6",
              kind: "model_proposal",
              title: "New type Partner",
              confidence: 0.72,
              proposal: {
                id: "proposal-partner",
                types: [{ action: "add", name: "Partner" }],
              },
            }),
          ],
        })}
      />,
    );
    expect(await screen.findByText(/\+ model\/types\.yaml: Partner/)).toBeTruthy();
    expect(screen.getByText(/The model version increases by one/)).toBeTruthy();
    expect(button("Apply")).toBeTruthy();
  });

  it("labels an edge Accept edge", async () => {
    // covers: AC-038.3
    render(
      <View
        caller={caller({
          items: [
            item({
              id: "edge:EDG-a1b2c3d4-e5f6",
              kind: "edge",
              title: "Gateway edge",
              confidence: 0.58,
              cross_domain: true,
              proposal: { type: "DEPENDS_ON", from: "XYZ-a1b2c3d4-e5f6", to: "SRV-b2c3d4e5-f6a7" },
            }),
          ],
        })}
      />,
    );
    expect(await screen.findByRole("button", { name: (value) => value === "Accept edge" })).toBeTruthy();
    expect(screen.getByText("Cross-domain")).toBeTruthy();
  });

  it("says an edge write goes to the graph", async () => {
    // covers: AC-038.4
    render(
      <View
        caller={caller({
          items: [
            item({
              id: "edge:EDG-a1b2c3d4-e5f6",
              kind: "edge",
              confidence: 0.58,
              proposal: { type: "DEPENDS_ON", from: "XYZ-a1b2c3d4-e5f6", to: "SRV-b2c3d4e5-f6a7" },
            }),
          ],
        })}
      />,
    );
    expect(await screen.findByText(/The write goes to the graph/)).toBeTruthy();
  });

  it("says front matter stays unchanged for an edge", async () => {
    // covers: AC-038.5
    render(
      <View
        caller={caller({
          items: [item({ id: "edge:EDG-a1b2c3d4-e5f6", kind: "edge", confidence: 0.5, proposal: { type: "OWNED_BY" } })],
        })}
      />,
    );
    expect(await screen.findByText("Front matter stays unchanged")).toBeTruthy();
  });

  it("labels a successor edge Accept and retire the old edge", async () => {
    // covers: AC-038.6
    render(
      <View
        caller={caller({
          items: [
            item({
              id: "edge:EDG-c3d4e5f6-a7b8",
              kind: "edge",
              title: "Successor edge",
              confidence: 0.66,
              proposal: { type: "HOSTED_ON", supersedes: "EDG-d4e5f6a7-b8c9" },
            }),
          ],
        })}
      />,
    );
    expect(await screen.findByRole("button", { name: (value) => value === "Accept and retire old edge" })).toBeTruthy();
  });

  it("uses the accept label for a promotion, a merge, and a realization", async () => {
    // covers: AC-038.7
    render(
      <View
        caller={caller({
          items: [
            item({ id: "promotion:MEM-b8c9d0e1-f2a3", kind: "promotion", title: "Nightly settlement", confidence: 0.71 }),
            item({ id: "merge:MEM-c9d0e1f2-a3b4", kind: "merge", title: "Portal merge", confidence: 0.93, proposal: { into: "APP-d0e1f2a3-b4c5" } }),
            item({ id: "realization:APP-f2a3b4c5-d6e7", kind: "realization", title: "Live scoring", confidence: 0.9 }),
          ],
        })}
      />,
    );
    fireEvent.click(await screen.findByRole("button", { name: /Nightly settlement/ }));
    expect(button("Promote to core")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: /Portal merge/ }));
    expect(button("Merge nodes")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: /Live scoring/ }));
    expect(button("Confirm realization")).toBeTruthy();
  });

  it("offers Open the note and hides confirm and reject for an unlinked note", async () => {
    // covers: AC-038.8
    const onOpenNote = vi.fn();
    render(
      <View
        caller={caller({
          items: [
            item({
              id: "note:NOTE-e5f6a7b8-c9d0",
              kind: "unlinked_note",
              target_id: "NOTE-e5f6a7b8-c9d0",
              title: "Loose note",
              path: "inbox/loose-note.md",
            }),
          ],
        })}
        onOpenNote={onOpenNote}
      />,
    );
    fireEvent.click(await screen.findByRole("button", { name: "Open the note" }));
    expect(onOpenNote).toHaveBeenCalledWith({ id: "NOTE-e5f6a7b8-c9d0", path: "inbox/loose-note.md" });
    expect(screen.queryByRole("button", { name: "Reject" })).toBeNull();
    expect(screen.queryByRole("button", { name: "Accept edge" })).toBeNull();
    expect(button("Reassign")).toBeTruthy();
  });

  it("asks the host to open the note when the mount passes no handler", async () => {
    // covers: AC-038.8
    const postMessage = vi.fn();
    installCaidBridge({ postMessage });
    const note = item({ id: "note:NOTE-e5f6a7b8-c9d0", kind: "unlinked_note", target_id: "NOTE-e5f6a7b8-c9d0", path: "inbox/loose-note.md" });
    render(<View caller={caller({ items: [note] })} />);
    fireEvent.click(await screen.findByRole("button", { name: "Open the note" }));
    expect(postMessage).toHaveBeenCalledWith({ type: "cai-open-note", path: "inbox/loose-note.md" });
  });

  it("reports a reassign of an unlinked note that stays in the queue", async () => {
    const note = item({ id: "note:NOTE-e5f6a7b8-c9d0", kind: "unlinked_note", target_id: "NOTE-e5f6a7b8-c9d0", path: "inbox/loose-note.md" });
    const decide = vi.fn(async () => ({ applied: true }));
    render(<View caller={caller({ items: [note], decide, domains: ["markets", "systems"] })} />);
    fireEvent.change(await screen.findByRole("combobox", { name: "Domain" }), { target: { value: "systems" } });
    fireEvent.click(button("Reassign"));
    expect(
      await screen.findByText("The domain of NOTE-e5f6a7b8-c9d0 is now systems. The note stays in the queue until a link exists."),
    ).toBeTruthy();
    expect(decide).toHaveBeenCalledWith("note:NOTE-e5f6a7b8-c9d0", { decision: "reassign", domain: "systems" });
  });

  it("preselects no domain and keeps Reassign inactive when the item has no proposal", async () => {
    // covers: AC-038.9
    const note = item({ id: "note:NOTE-e5f6a7b8-c9d0", kind: "unlinked_note", target_id: "NOTE-e5f6a7b8-c9d0", path: "inbox/loose-note.md" });
    const decide = vi.fn(async () => ({ applied: true }));
    render(<View caller={caller({ items: [note], decide, domains: ["strategy", "markets"] })} />);
    const select = (await screen.findByRole("combobox", { name: "Domain" })) as HTMLSelectElement;
    expect(select.value).toBe("");
    expect((button("Reassign") as HTMLButtonElement).disabled).toBe(true);
    fireEvent.click(button("Reassign"));
    expect(decide).not.toHaveBeenCalled();
    fireEvent.change(select, { target: { value: "markets" } });
    expect((button("Reassign") as HTMLButtonElement).disabled).toBe(false);
    fireEvent.click(button("Reassign"));
    await waitFor(() => {
      expect(decide).toHaveBeenCalledWith("note:NOTE-e5f6a7b8-c9d0", { decision: "reassign", domain: "markets" });
    });
  });

  it("preselects the proposed domain when the item has a proposal", async () => {
    const note = item({ id: "note:NOTE-e5f6a7b8-c9d0", kind: "unlinked_note", path: "inbox/loose-note.md", proposal: { domain: "markets" } });
    render(<View caller={caller({ items: [note], domains: ["strategy", "markets"] })} />);
    expect(((await screen.findByRole("combobox", { name: "Domain" })) as HTMLSelectElement).value).toBe("markets");
    expect((button("Reassign") as HTMLButtonElement).disabled).toBe(false);
  });

  it("leaves out Edit and says why bulk accept is inactive", async () => {
    // covers: AC-059.14
    const note = item({ id: "note:NOTE-e5f6a7b8-c9d0", kind: "unlinked_note", confidence: 1, path: "inbox/loose-note.md" });
    render(<View caller={caller({ items: [note] })} />);
    expect(await screen.findByRole("button", { name: "Reassign" })).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Edit" })).toBeNull();
    expect((button("Accept all above confidence 0.85 (0)") as HTMLButtonElement).disabled).toBe(true);
    expect(screen.getByText(BULK_WHY)).toBeTruthy();
  });

  it("sends reassign with the chosen domain", async () => {
    // covers: AC-038.9
    const decide = vi.fn(async () => ({ applied: true }));
    render(
      <View
        caller={caller({
          decide,
          domains: ["organization", "portfolio", "processes"],
          items: [
            item({
              id: "ambiguous:NOTE-a7b8c9d0-e1f2",
              kind: "ambiguous",
              title: "Chargeback workflow",
              path: "inbox/chargeback.md",
              confidence: 0.62,
              proposal: {
                domain: "processes",
                type: "Process",
                candidates: [
                  { domain: "processes", confidence: 0.62 },
                  { domain: "portfolio", confidence: 0.38 },
                ],
              },
            }),
          ],
        })}
      />,
    );
    fireEvent.change(await screen.findByRole("combobox", { name: "Domain" }), { target: { value: "portfolio" } });
    fireEvent.click(button("Assign domain"));
    await waitFor(() => {
      expect(decide).toHaveBeenCalledWith("ambiguous:NOTE-a7b8c9d0-e1f2", { decision: "reassign", domain: "portfolio" });
    });
  });

  it("sends bulk confirm at confidence.trusted and keeps the lower item", async () => {
    // covers: AC-038.10
    const open = {
      items: [
        item({ id: "edge:EDG-11111111-2222", kind: "edge", title: "Trusted gateway edge", confidence: 0.8 }),
        item({ id: "edge:EDG-33333333-4444", kind: "edge", title: "Low gateway edge", confidence: 0.5 }),
        item({ id: "note:NOTE-55555555-6666", kind: "unlinked_note", title: "High note stays", confidence: 0.99, path: "inbox/high.md" }),
        item({
          id: "model:MEM-77777777-8888",
          kind: "model_proposal",
          title: "High model stays",
          confidence: 0.99,
          proposal: { id: "proposal-high" },
        }),
      ] as ReviewItem[],
    };
    const decide = vi.fn(async (id: string, body: { decision: string; min_confidence?: number }) => {
      if (id === "bulk") {
        open.items = open.items.filter(
          (row) =>
            !(
              typeof row.confidence === "number" &&
              row.confidence >= (body.min_confidence ?? 1) &&
              (row.kind === "edge" || row.kind === "promotion" || row.kind === "merge" || row.kind === "realization")
            ),
        );
      }
      return { applied: true };
    });
    render(<View caller={caller({ list: async () => open.items, decide })} />);
    expect(await screen.findByRole("button", { name: "Accept all above confidence 0.85 (0)" })).toBeTruthy();
    fireEvent.click(button("0.80"));
    expect(button("Accept all above confidence 0.80 (1)")).toBeTruthy();
    fireEvent.click(button("0.90"));
    expect(button("Accept all above confidence 0.90 (0)")).toBeTruthy();
    fireEvent.click(button("0.80"));
    fireEvent.click(button("Accept all above confidence 0.80 (1)"));
    await waitFor(() => {
      expect(decide).toHaveBeenCalledWith("bulk", { decision: "confirm", min_confidence: 0.8 });
    });
    expect(await screen.findByText("Low gateway edge")).toBeTruthy();
    expect(screen.getAllByText(/High note stays/).length).toBeGreaterThan(0);
    expect(screen.getAllByText(/High model stays/).length).toBeGreaterThan(0);
    expect(screen.queryByText("Trusted gateway edge")).toBeNull();
  });

  it("calls model apply and then confirm", async () => {
    // covers: AC-038.11
    const applyModel = vi.fn(async () => ({ status: "applied", version: 15 }));
    const decide = vi.fn(async () => ({ applied: true }));
    render(
      <View
        caller={caller({
          decide,
          applyModel,
          items: [
            item({
              id: "model:MEM-e1f2a3b4-c5d6",
              kind: "model_proposal",
              title: "New type Partner",
              confidence: 0.72,
              proposal: { id: "proposal-partner", types: [{ action: "add", name: "Partner" }] },
            }),
          ],
        })}
      />,
    );
    fireEvent.click(await screen.findByRole("button", { name: (value) => value === "Apply" }));
    await waitFor(() => expect(decide).toHaveBeenCalledWith("model:MEM-e1f2a3b4-c5d6", { decision: "confirm" }));
    expect(applyModel).toHaveBeenCalledWith("proposal-partner");
    expect(applyModel.mock.invocationCallOrder[0]).toBeLessThan(decide.mock.invocationCallOrder[0] ?? 0);
  });

  it("keeps a held model proposal and does not confirm it", async () => {
    // covers: AC-038.12
    const decide = vi.fn(async () => ({ applied: true }));
    render(
      <View
        caller={caller({
          decide,
          applyModel: async () => ({ status: "held" }),
          items: [
            item({
              id: "model:MEM-e1f2a3b4-c5d6",
              kind: "model_proposal",
              title: "New type Partner",
              confidence: 0.72,
              proposal: { id: "proposal-partner" },
            }),
          ],
        })}
      />,
    );
    fireEvent.click(await screen.findByRole("button", { name: (value) => value === "Apply" }));
    expect(await screen.findByText(/The proposal stays held/)).toBeTruthy();
    expect(decide).not.toHaveBeenCalled();
    expect(screen.getByRole("heading", { name: "New type Partner" })).toBeTruthy();
  });

  it("shows the empty state when the queue has no items", async () => {
    // covers: AC-038.13
    render(<View caller={caller({ items: [] })} />);
    expect(await screen.findByText("The queue is clear.")).toBeTruthy();
    expect(screen.queryByText(/XYZ-a1b2c3d4-e5f6/)).toBeNull();
  });

  it("shows the error state and hides the fixture list", async () => {
    // covers: AC-038.14
    render(<View caller={caller({ list: async () => { throw new CaidHttpError("The list was refused."); } })} />);
    expect(await screen.findByText("The review queue did not load.")).toBeTruthy();
    expect(screen.getByText("The list was refused.")).toBeTruthy();
    expect(screen.queryByText(/XYZ-a1b2c3d4-e5f6/)).toBeNull();
    expect(screen.queryByText(/fixture data/)).toBeNull();
  });

  it("shows the error state on CaidTimeoutError and never falls back to fixtures", async () => {
    render(
      <View
        connection="probe"
        call={async () => {
          throw new CaidTimeoutError("caid did not respond to GET /review within 15s.", 15_000);
        }}
      />,
    );
    expect(await screen.findByText("The review queue did not load.")).toBeTruthy();
    expect(screen.getByText(/did not respond to GET \/review/)).toBeTruthy();
    expect(screen.queryByText(/fixture data/)).toBeNull();
  });

  it("shows the error state on CaidUnreachableError when connection is live", async () => {
    render(
      <View
        connection="live"
        call={async () => {
          throw new CaidUnreachableError("caid is down");
        }}
      />,
    );
    expect(await screen.findByText("The review queue did not load.")).toBeTruthy();
    expect(screen.queryByText(/fixture data/)).toBeNull();
  });

  it("surfaces a /model error notice while keeping live review items visible", async () => {
    render(
      <View
        connection="live"
        call={async (_method, path) => {
          if (path === "/review") {
            return {
              items: [item({ id: "edge:EDG-1", kind: "edge", title: "Live edge", confidence: 0.8 })],
            };
          }
          throw new Error("model unavailable");
        }}
      />,
    );
    expect(await screen.findByRole("heading", { name: "Live edge" })).toBeTruthy();
    expect(screen.getByText(/Could not load domains: model unavailable/)).toBeTruthy();
  });

  it("shows the loading state before the list returns", async () => {
    // covers: AC-038.15
    let resolveList: (items: ReviewItem[]) => void = () => {};
    const pending = new Promise<ReviewItem[]>((resolve) => {
      resolveList = resolve;
    });
    render(<View caller={caller({ list: () => pending })} />);
    expect(screen.getByText("Loading the review queue.")).toBeTruthy();
    await act(async () => {
      resolveList([]);
    });
    expect(await screen.findByText("The queue is clear.")).toBeTruthy();
  });

  it("filters the list and keeps a realization label distinct from an edge", async () => {
    const longTitle = "Fraud scoring service that now runs in production after the epic merged and the manifest lists the cluster";
    render(
      <View
        caller={caller({
          items: [
            item({
              id: "edge:EDG-a1b2c3d4-e5f6",
              kind: "edge",
              title: "Gateway edge",
              confidence: 0.82,
              proposal: { type: "DEPENDS_ON" },
            }),
            item({
              id: "realization:APP-f2a3b4c5-d6e7",
              kind: "realization",
              title: longTitle,
              confidence: 0.9,
              proposal: { domain: "systems", type: "Application" },
            }),
          ],
        })}
      />,
    );
    expect(await screen.findByRole("button", { name: "Confirm realization" })).toBeTruthy();
    expect(screen.getByText("target → baseline")).toBeTruthy();
    expect(screen.getAllByText(`Mark ${longTitle} as live`).some((node) => node.className.includes("review-title"))).toBe(true);
    fireEvent.click(screen.getByRole("button", { name: /Gateway edge/ }));
    expect(button("Accept edge")).toBeTruthy();
    fireEvent.click(button("Edge 1"));
    expect(screen.queryByText(`Mark ${longTitle} as live`)).toBeNull();
    expect(screen.getAllByText("Gateway edge").length).toBeGreaterThan(0);
    expect(document.querySelector(".review-split")).toBeTruthy();
  });

  it("keeps the list and the detail side by side in the layout rules", () => {
    const css = readFileSync(resolve("src/views/review/review.css"), "utf8");
    expect(css).toContain("grid-template-columns: minmax(320px, min(46%, 720px)) minmax(360px, 1fr)");
    expect(css).toContain("min-width: 680px");
    expect(css).toContain("max-width: 760px");
    expect(css).not.toMatch(/#[0-9a-fA-F]{3,8}/);
  });

  it("follows the highlight accent and keeps evidence text functional", async () => {
    const css = readFileSync(resolve("src/views/review/review.css"), "utf8");
    expect(css).not.toContain("charts-orange");
    expect(css).toContain("color: var(--cai-highlight, var(--vscode-focusBorder))");
    expect(css).toContain("border-left: 2px solid var(--vscode-textLink-foreground, var(--vscode-panel-border, transparent))");
    const evidenceRef = css.slice(css.indexOf(".review-evidence-ref"), css.indexOf(".review-evidence-text"));
    expect(evidenceRef).not.toContain("cai-highlight");
    const why = css.slice(css.indexOf(".review-why {"), css.indexOf(".review-why {") + 160);
    expect(why).toContain("color: var(--vscode-foreground)");
    expect(why).not.toContain("cai-highlight");
    render(
      <View
        caller={caller({
          items: [
            item({
              id: "edge:EDG-a1b2c3d4-e5f6",
              kind: "edge",
              title: "Gateway edge",
              confidence: 0.82,
              evidence: ["jira/PAY-2210: Epic merged."],
              proposal: { type: "DEPENDS_ON" },
            }),
          ],
        })}
      />,
    );
    const ref = await screen.findByText("jira/PAY-2210");
    expect(ref.className).toContain("cai-ref");
    expect(screen.getByText("Epic merged.").className).toContain("review-evidence-text");
    expect(screen.getByText("Epic merged.").className).not.toContain("cai-ref");
    const outcome = screen.getAllByText(/Front matter stays unchanged/).find((node) => node.closest(".rq-outcome-accept"));
    expect(outcome).toBeTruthy();
  });
});
