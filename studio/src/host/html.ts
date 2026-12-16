export function escapeHtml(value: string): string {
  return value
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;");
}

/** Pick black or white text with higher contrast against a 3- or 6-digit hex color. */
export function contrastForeground(hex: string): "#000000" | "#ffffff" {
  const clean = hex.startsWith("#") ? hex.slice(1) : hex;
  const full =
    clean.length === 3
      ? `${clean[0]}${clean[0]}${clean[1]}${clean[1]}${clean[2]}${clean[2]}`
      : clean;
  if (!/^[0-9a-fA-F]{6}$/.test(full)) return "#ffffff";
  const r = Number.parseInt(full.slice(0, 2), 16) / 255;
  const g = Number.parseInt(full.slice(2, 4), 16) / 255;
  const b = Number.parseInt(full.slice(4, 6), 16) / 255;
  const linear = (c: number) => (c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4);
  const luminance = 0.2126 * linear(r) + 0.7152 * linear(g) + 0.0722 * linear(b);
  return luminance > 0.36 ? "#000000" : "#ffffff";
}

/** Apply or clear the custom accent CSS variables on a webview body without reloading. */
export function applyAccentStyle(target: CSSStyleDeclaration, accent: string | undefined): void {
  if (accent) {
    const fg = contrastForeground(accent);
    target.setProperty("--cai-highlight", accent);
    target.setProperty("--cai-highlight-strong", accent);
    target.setProperty("--cai-highlight-foreground", fg);
    target.setProperty("--cai-accent-bg", accent);
    target.setProperty("--cai-accent-fg", fg);
    return;
  }
  target.removeProperty("--cai-highlight");
  target.removeProperty("--cai-highlight-strong");
  target.removeProperty("--cai-highlight-foreground");
  target.removeProperty("--cai-accent-bg");
  target.removeProperty("--cai-accent-fg");
}

function safeJsonScript(data: unknown): string {
  return JSON.stringify(data).replaceAll("<", "\\u003c");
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
  initialState?: unknown;
}): string {
  const accent = input.accent ? escapeHtml(input.accent) : "";
  const fg = accent ? contrastForeground(accent) : "";
  const styleAttr = accent
    ? ` style="--cai-highlight:${accent};--cai-highlight-strong:${accent};--cai-highlight-foreground:${fg};--cai-accent-bg:${accent};--cai-accent-fg:${fg}"`
    : "";
  const csp = escapeHtml(input.cspSource);
  const domain = input.domainId ? ` data-domain-id="${escapeHtml(input.domainId)}"` : "";
  const filter = input.filter ? ` data-filter="${escapeHtml(input.filter)}"` : "";
  const bodyClass = input.viewId === "sidebar" ? "cai-shell cai-shell--sidebar" : "cai-shell";
  const stateTag =
    input.initialState !== undefined
      ? `\n<script id="cai-initial-state" type="application/json">${safeJsonScript(input.initialState)}</script>`
      : "";
  return `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="UTF-8">
<meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src ${csp} 'unsafe-inline'; script-src ${csp}; worker-src blob:;">
<link rel="stylesheet" href="${escapeHtml(input.cssHref)}">
<title>${escapeHtml(input.title)}</title>
</head>
<body class="${bodyClass}"${styleAttr}>
<div id="cai-view" data-view-id="${escapeHtml(input.viewId)}"${domain}${filter}>${input.body ?? ""}</div>${stateTag}
<script type="module" src="${escapeHtml(input.scriptHref)}"></script>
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
