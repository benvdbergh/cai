import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import type { ModelLoadResult } from "../../model/load.ts";
import { classifyNote } from "../classify/index.ts";
import { parseNote } from "../parse.ts";
import { classifyNoteForPlan } from "./classify-adapter.ts";

const temps: string[] = [];
afterEach(() => {
  for (const dir of temps.splice(0)) rmSync(dir, { recursive: true, force: true });
});

describe("classifyNote plan adapter", () => {
  it("copies domain, confidence, method, ambiguous and evidence", () => {
    const root = mkdtempSync(join(tmpdir(), "cai-classify-plan-"));
    temps.push(root);
    const vault = join(root, "vault");
    mkdirSync(join(vault, "systems"), { recursive: true });
    const text = "---\ntitle: Desk\n---\n\nSells tickets.\n";
    writeFileSync(join(vault, "systems", "desk.md"), text);
    writeFileSync(join(root, "workspace.yaml"), "name: adapter\n");
    const model: ModelLoadResult = {
      valid: true,
      domains: [{ id: "systems", root: "vault/systems" }],
      types: [{ name: "App", prefix: "AP", domain: "systems", label: "Application" }],
      relations: [],
      unmapped: [],
      findings: [],
    };
    const parsed = parseNote("systems/desk.md", text);
    const direct = classifyNote(
      { path: "vault/systems/desk.md", text: parsed.sections.map((section) => section.text).join("\n"), frontMatter: parsed.front_matter ?? {} },
      model,
    );
    const adapted = classifyNoteForPlan(
      {
        path: "systems/desk.md",
        folder: "systems",
        title: "Desk",
        front_matter: parsed.front_matter,
        template_tags: [],
        entity_id: null,
        absolutePath: join(vault, "systems", "desk.md"),
        vaultRoot: vault,
        workspace: root,
      },
      model,
    );
    expect(adapted).toEqual({
      domain: direct.domain,
      confidence: direct.confidence,
      method: direct.method,
      ambiguous: direct.ambiguous,
      evidence: direct.evidence,
    });
  });
});
