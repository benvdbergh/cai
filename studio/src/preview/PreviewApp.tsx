import { useEffect, useMemo, useState, type ComponentType, type ReactNode } from "react";
import { CREATE_VIEWPOINT_FILTER, isViewId, type ViewId } from "../catalog.ts";
import { defaultSidebarState } from "../sidebar/model.ts";
import { Sidebar, type SidebarOpenOptions } from "../sidebar/Sidebar.tsx";
import { ErrorState, EmptyState, LoadingState } from "../ui/states.tsx";
import { loadView, viewComponent, type ViewModule } from "./load-view.ts";

type Phase =
  | { status: "idle" }
  | { status: "loading" }
  | { status: "ready"; View: NonNullable<ViewModule["default"]> }
  | { status: "missing"; title: string; detail: string }
  | { status: "unknown"; detail: string };

function previewHref(viewId: ViewId, options?: SidebarOpenOptions): string {
  if (viewId === "domains" && options?.domainId) {
    return `?view=domains&domain=${encodeURIComponent(options.domainId)}`;
  }
  if (options?.filter) {
    return `?view=${viewId}&filter=${encodeURIComponent(options.filter)}`;
  }
  return `?view=${viewId}`;
}

function previewActiveId(requested: string | null, domain?: string, filter?: string): string | undefined {
  if (!requested || !isViewId(requested)) return undefined;
  if (requested === "domains" && domain) return `domains:${domain}`;
  if (requested === "viewpoints" && filter && filter !== CREATE_VIEWPOINT_FILTER) {
    return `viewpoints:${filter}`;
  }
  return requested;
}

export function PreviewApp(props: {
  search?: string;
  loadView?: (viewId: string) => Promise<ViewModule>;
}): ReactNode {
  const search = props.search ?? window.location.search;
  const params = new URLSearchParams(search);
  const requested = params.get("view");
  const domain = params.get("domain") ?? undefined;
  const filter = params.get("filter") || undefined;
  const node = params.get("node") || undefined;
  const load = props.loadView ?? loadView;
  const [attempt, setAttempt] = useState(0);
  const [phase, setPhase] = useState<Phase>({ status: "idle" });

  const sidebarState = useMemo(
    () => ({
      ...defaultSidebarState(),
      activeId: previewActiveId(requested, domain, filter),
    }),
    [requested, domain, filter],
  );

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

  function navigateTo(href: string): void {
    window.location.search = href;
  }

  let body: ReactNode;
  if (phase.status === "loading") {
    body = <LoadingState label="Loading the view." />;
  } else if (phase.status === "ready") {
    const View = phase.View as ComponentType<{
      initialDomainId?: string;
      domainId?: string;
      initialId?: string;
      initialNodeId?: string;
    }>;
    // These props match `host/webview.tsx`, so the preview and the VS Code webview open a view the same way.
    body = (
      <View
        initialDomainId={requested === "domains" ? domain : undefined}
        domainId={requested === "completeness" ? filter : undefined}
        initialId={requested === "viewpoints" ? filter : undefined}
        initialNodeId={requested === "graph-explorer" ? (node ?? filter) : undefined}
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
      <div className="cai-preview-nav">
        <Sidebar
          state={sidebarState}
          hrefFor={previewHref}
          onOpenView={(viewId, options) => navigateTo(previewHref(viewId, options))}
          onSwitchWorkspace={() => navigateTo(previewHref("health"))}
          onCreateViewpoint={() => navigateTo(previewHref("viewpoints", { filter: CREATE_VIEWPOINT_FILTER }))}
        />
      </div>
      <main className="cai-preview-main">{body}</main>
    </div>
  );
}
