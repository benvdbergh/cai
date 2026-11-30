export function escapeHtml(value: string): string {
  return value
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;");
}

export function webviewDocument(input: {
  title: string;
  viewId: string;
  body?: string;
  domainId?: string;
  /** A domain id for Completeness, or a viewpoint id for Viewpoints. Domains uses `domainId`. */
  filter?: string;
  cssHref: string;
  scriptHref: string;
  cspSource: string;
  accent?: string;
  live?: { name: string; path: string };
}): string {
  const style = input.accent ? `--cai-highlight:${escapeHtml(input.accent)}` : "";
  const csp = escapeHtml(input.cspSource);
  const domain = input.domainId ? ` data-domain-id="${escapeHtml(input.domainId)}"` : "";
  const filter = input.filter ? ` data-filter="${escapeHtml(input.filter)}"` : "";
  const live = input.live
    ? ` data-workspace-name="${escapeHtml(input.live.name)}" data-workspace-path="${escapeHtml(input.live.path)}"`
    : "";
  return `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="UTF-8">
<meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src ${csp} 'unsafe-inline'; script-src ${csp};">
<link rel="stylesheet" href="${escapeHtml(input.cssHref)}">
<title>${escapeHtml(input.title)}</title>
</head>
<body class="cai-shell" style="${style}">
<div id="cai-view" data-view-id="${escapeHtml(input.viewId)}"${domain}${filter}${live}>${input.body ?? ""}</div>
<script src="${escapeHtml(input.scriptHref)}"></script>
</body>
</html>`;
}

/** Error state for one view. The page stays in the extension package. */
export function viewErrorDocument(input: { title: string; message: string; cspSource: string }): string {
  const message = input.message.trim() === "" ? "The view could not open." : input.message;
  return `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="UTF-8">
<meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src ${escapeHtml(input.cspSource)} 'unsafe-inline';">
<title>${escapeHtml(input.title)}</title>
</head>
<body class="cai-shell">
<section class="cai-state" aria-live="polite">
<h1>${escapeHtml(input.title)}</h1>
<p class="cai-muted">${escapeHtml(message)}</p>
</section>
</body>
</html>`;
}
