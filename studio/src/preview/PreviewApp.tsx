import { useEffect, useState, type ComponentType, type ReactNode } from "react";
import { entryHref, isViewId, SHELL_GROUPS } from "../catalog.ts";
import { ErrorState, EmptyState, LoadingState } from "../ui/states.tsx";
import { loadView, viewComponent, type ViewModule } from "./load-view.ts";

type Phase =
  | { status: "idle" }
  | { status: "loading" }
  | { status: "ready"; View: NonNullable<ViewModule["default"]> }
  | { status: "missing"; title: string; detail: string }
  | { status: "unknown"; detail: string };

export function PreviewApp(props: {
  search?: string;
  loadView?: (viewId: string) => Promise<ViewModule>;
}): ReactNode {
  const search = props.search ?? window.location.search;
  const params = new URLSearchParams(search);
  const requested = params.get("view");
  const domain = params.get("domain") ?? undefined;
  const filter = params.get("filter") || undefined;
  const load = props.loadView ?? loadView;
  const [attempt, setAttempt] = useState(0);
  const [phase, setPhase] = useState<Phase>({ status: "idle" });

  useEffect(() => {
    if (!requested) {
      setPhase({ status: "idle" });
      return;
    }
    if (!isViewId(requested)) {
      setPhase({ status: "unknown", detail: requested });
      return;
    }
    let alive = true;
    setPhase({ status: "loading" });
    load(requested).then(
      (mod) => {
        if (!alive) {
          return;
        }
        const View = viewComponent(mod);
        if (!View) {
          setPhase({ status: "missing", title: "This view has no view component.", detail: requested });
          return;
        }
        setPhase({ status: "ready", View });
      },
      () => {
        if (!alive) {
          return;
        }
        setPhase({ status: "missing", title: "This view is not available.", detail: requested });
      },
    );
    return () => {
      alive = false;
    };
  }, [attempt, load, requested]);

  let body: ReactNode;
  if (phase.status === "loading") {
    body = <LoadingState label="Loading the view." />;
  } else if (phase.status === "ready") {
    const View = phase.View as ComponentType<{ initialDomainId?: string; domainId?: string; initialId?: string }>;
    // These props match `host/webview.tsx`, so the preview and the VS Code webview open a view the same way.
    body = (
      <View
        initialDomainId={requested === "domains" ? domain : undefined}
        domainId={requested === "completeness" ? filter : undefined}
        initialId={requested === "viewpoints" ? filter : undefined}
      />
    );
  } else if (phase.status === "missing") {
    body = (
      <ErrorState
        title={phase.title}
        detail={phase.detail}
        onRetry={() => {
          setAttempt((value) => value + 1);
        }}
      />
    );
  } else if (phase.status === "unknown") {
    body = <ErrorState title="Unknown view." detail={phase.detail} />;
  } else {
    body = <EmptyState title="Select a view." detail="The view query selects the preview view." />;
  }

  return (
    <div className="cai-shell cai-preview">
      <nav className="cai-preview-nav" aria-label="Studio">
        {SHELL_GROUPS.map((group) => (
          <section key={group.id}>
            <h2>{group.label}</h2>
            <ul className="cai-list">
              {group.entries.map((entry) => (
                <li key={entry.id}>
                  {entry.enabled && entry.viewId ? (
                    <a className="cai-row" href={entryHref(entry)}>
                      {entry.label}
                    </a>
                  ) : (
                    <button type="button" className="cai-row cai-muted" disabled>
                      {entry.label}
                    </button>
                  )}
                </li>
              ))}
            </ul>
          </section>
        ))}
      </nav>
      <main className="cai-preview-main">{body}</main>
    </div>
  );
}
