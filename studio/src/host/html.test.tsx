import { describe, expect, it } from "vitest";
import { escapeHtml, webviewDocument } from "./html.ts";

describe("webview html", () => {
  it("escapes the title and applies a hex accent", () => {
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
    expect(html).toContain("vscode-webview://out/webview/webview.js");
    expect(html).not.toContain("5190");
    expect(html).not.toContain("connect-src");
    expect(escapeHtml(`"&"`)).toBe("&quot;&amp;&quot;");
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

  it("passes the live workspace name and path into the webview", () => {
    const html = webviewDocument({
      title: "Workspace",
      viewId: "workspace",
      body: "<p>cai-vault</p>",
      cssHref: "vscode-webview://out/webview/webview.css",
      scriptHref: "vscode-webview://out/webview/webview.js",
      cspSource: "vscode-webview:",
      live: { name: "cai-vault", path: "C:\\Users\\vandenbb\\cai-vault" },
    });
    expect(html).toContain('data-workspace-name="cai-vault"');
    expect(html).toContain('data-workspace-path="C:\\Users\\vandenbb\\cai-vault"');
    expect(html).not.toContain("payments-platform");
  });
});
