// Source link integrity (01 · Health checks: broken source links). A source's locator is a
// well-formed web address, or a local file that exists. caid makes no network call to test a
// web address (00 · Local first; 05: no Confluence calls), so only its form is checked.
import { existsSync } from "node:fs";
import { isAbsolute, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { nodeTarget } from "../engine/health/context.ts";
import type { HealthCheckDef, Problem } from "../engine/health/types.ts";

function broken(locator: unknown, workspaceDir: string, vaultRoot: string | undefined): string | undefined {
  if (typeof locator !== "string" || locator.trim() === "") return "has no locator";
  const l = locator.trim();
  if (/^[a-z][a-z0-9+.-]*:\/\//i.test(l)) {
    let url: URL;
    try {
      url = new URL(l);
    } catch {
      return `has a locator that is not a valid address (${l})`;
    }
    if (url.protocol === "file:") {
      try {
        return existsSync(fileURLToPath(url)) ? undefined : `points at ${l}, which no longer exists`;
      } catch {
        return `has a locator that is not a valid file address (${l})`;
      }
    }
    return url.hostname === "" && url.protocol !== "file:" ? `has a locator with no host (${l})` : undefined;
  }
  // Not an address: a key such as a ticket key, or a path. A path-like locator must exist.
  if (!l.includes("/") && !l.includes("\\")) return undefined;
  const candidates = isAbsolute(l) ? [l] : [resolve(workspaceDir, l), ...(vaultRoot ? [resolve(vaultRoot, l)] : [])];
  return candidates.some((p) => existsSync(p)) ? undefined : `points at ${l}, which no longer exists`;
}

export const sourceLinkIntegrity: HealthCheckDef = {
  id: "source-link-integrity",
  title: "Source link integrity",
  detail: "Sources whose link is malformed or points at a file that disappeared.",
  group: "freshness",
  run(ctx) {
    const problems: Problem[] = [];
    for (const s of ctx.sources) {
      const why = broken(s.props.locator, ctx.workspaceDir, ctx.vaultRoot);
      if (why) problems.push({ key: s.id, text: `${s.id} ${why}.`, target: nodeTarget(s.id) });
    }
    return { subjects: ctx.sources.map((s) => ({ key: s.id, domain: s.domain })), problems };
  },
};
