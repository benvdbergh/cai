import { describe, expect, it } from "vitest";
import { contrastForeground, escapeHtml, webviewDocument } from "./html.ts";

describe("webview html", () => {
  it("escapes the title and applies a hex accent with contrast foreground", () => {
    const html = webviewDocument({
      title: "Health <overview>",
      viewId: "health",
      body: '<section class="health">Workspace score</section>',
      cssHref: "vscode-webview://out/webview/webview.css",
      scriptHref: "vscode-webview://out/webview/webview.js",
      cspSource: "vscode-webview:",
      accent: "#336699",
    });
    expect(html).toContain("cai-shell");
    expect(html).toContain('<section class="health">Workspace score</section>');
    expect(html).not.toContain("opens in this tab");
    expect(html).toContain("Health &lt;overview&gt;");
    expect(html).toContain("--cai-highlight:#336699");
    expect(html).toContain("--cai-accent-bg:#336699");
    expect(html).toContain("--cai-accent-fg:#ffffff");
    expect(html).toContain('<script type="module" src="vscode-webview://out/webview/webview.js"></script>');
    expect(html).not.toContain("5190");
    expect(html).not.toContain("connect-src");
    expect(escapeHtml(`"&"`)).toBe("&quot;&amp;&quot;");
  });

  it("lets only the inline layout worker run: worker-src blob:, script-src unchanged", () => {
    const html = webviewDocument({
      title: "Viewpoints",
      viewId: "viewpoints",
      cssHref: "vscode-webview://out/webview/webview.css",
      scriptHref: "vscode-webview://out/webview/webview.js",
      cspSource: "vscode-webview:",
    });
    expect(html).toContain(
      `content="default-src 'none'; style-src vscode-webview: 'unsafe-inline'; script-src vscode-webview:; worker-src blob:;"`,
    );
  });

  it("omits inline accent variables when following the VS Code theme", () => {
    const html = webviewDocument({
      title: "Studio",
      viewId: "sidebar",
      cssHref: "vscode-webview://out/webview/sidebar.css",
      scriptHref: "vscode-webview://out/webview/sidebar.js",
      cspSource: "vscode-webview:",
      initialState: { workspace: { name: "a</script>b", path: "/p" } },
    });
    expect(html).toContain('class="cai-shell cai-shell--sidebar"');
    expect(html).not.toContain("--cai-highlight:");
    expect(html).not.toContain("--cai-accent-bg:");
    expect(html).toContain('id="cai-initial-state" type="application/json"');
    expect(html).toContain("a\\u003c/script>b");
  });

  it("computes readable contrast foreground for light and dark hex accents", () => {
    expect(contrastForeground("#336699")).toBe("#ffffff");
    expect(contrastForeground("#111")).toBe("#ffffff");
    expect(contrastForeground("#ffd166")).toBe("#000000");
    expect(contrastForeground("#fff")).toBe("#000000");
  });

  it("passes an escaped filter into the webview", () => {
    const base = {
      title: "Completeness",
      cssHref: "vscode-webview://out/webview/webview.css",
      scriptHref: "vscode-webview://out/webview/webview.js",
      cspSource: "vscode-webview:",
    };
    expect(webviewDocument({ ...base, viewId: "completeness", filter: 'a"b' })).toContain('data-filter="a&quot;b"');
    expect(webviewDocument({ ...base, viewId: "completeness" })).not.toContain("data-filter");
  });
});
