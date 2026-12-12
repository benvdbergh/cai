import { cleanup, render, screen, within } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { PreviewApp } from "./PreviewApp.tsx";

afterEach(() => {
  cleanup();
});

describe("preview", () => {
  it("shows the groups and disabled entries", () => {
    render(<PreviewApp search="" loadView={vi.fn()} />);
    const nav = screen.getByRole("navigation", { name: "Studio" });
    expect(within(nav).getAllByRole("heading", { level: 2 }).map((heading) => heading.textContent)).toEqual([
      "Workflow",
      "Domains",
      "Explore",
      "Viewpoints",
      "Operate",
    ]);
    expect(within(nav).getByRole("link", { name: "Organization" }).getAttribute("href")).toBe(
      "?view=domains&domain=organization",
    );
    expect(within(nav).getByRole("link", { name: "Strategy" }).getAttribute("href")).toBe(
      "?view=domains&domain=strategy",
    );
    expect(within(nav).getByRole("link", { name: "Relation vocabulary" }).getAttribute("href")).toBe(
      "?view=relation-vocabulary",
    );
    expect(screen.getByRole("button", { name: "Connectors" }).hasAttribute("disabled")).toBe(true);
    expect(screen.getByRole("button", { name: "Automations" }).hasAttribute("disabled")).toBe(true);
    expect(screen.getByText("Select a view.")).toBeTruthy();
  });

  it("opens the domain named by the query", async () => {
    function Domains(props: { initialDomainId?: string }) {
      return <p>Domain {props.initialDomainId}</p>;
    }
    render(<PreviewApp search="?view=domains&domain=strategy" loadView={async () => ({ default: Domains })} />);
    expect(await screen.findByText("Domain strategy")).toBeTruthy();
  });

  it("passes the filter like the webview does", async () => {
    function Filtered(props: { domainId?: string; initialId?: string }) {
      return (
        <p>
          domain {props.domainId ?? "none"} viewpoint {props.initialId ?? "none"}
        </p>
      );
    }
    const load = async () => ({ default: Filtered });
    const first = render(<PreviewApp search="?view=completeness&filter=strategy" loadView={load} />);
    expect(await screen.findByText("domain strategy viewpoint none")).toBeTruthy();
    first.unmount();
    render(<PreviewApp search="?view=viewpoints&filter=vp-1" loadView={load} />);
    expect(await screen.findByText("domain none viewpoint vp-1")).toBeTruthy();
  });

  it("loads the view named by the query", async () => {
    function Review() {
      return <p>Review body</p>;
    }
    const load = vi.fn(async () => ({ default: Review }));
    render(<PreviewApp search="?view=review" loadView={load} />);
    expect(await screen.findByText("Review body")).toBeTruthy();
    expect(load).toHaveBeenCalledWith("review");
  });

  it("does not import a disabled entry", async () => {
    const load = vi.fn();
    render(<PreviewApp search="?view=connectors" loadView={load} />);
    expect(await screen.findByText("Unknown view.")).toBeTruthy();
    expect(load).not.toHaveBeenCalled();
  });

  it("shows an error when the view module is missing", async () => {
    const load = vi.fn(async () => Promise.reject(new Error("missing")));
    render(<PreviewApp search="?view=ingest" loadView={load} />);
    expect(await screen.findByText("This view is not available.")).toBeTruthy();
  });
});
