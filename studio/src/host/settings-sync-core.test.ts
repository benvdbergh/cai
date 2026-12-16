import { resolve } from "node:path";
import { describe, expect, it } from "vitest";
import { parse } from "yaml";
import pkg from "../../package.json" with { type: "json" };
import { applySettingChanges, configuredWorkspace, yamlPath } from "./settings-sync-core.ts";

const BASE = "# Sample workspace\nname: sample\nconnectors:\n  vault:\n    root: vault # the notes\n";

describe("settings sync to workspace.yaml (FEAT-041)", () => {
  it("AC-041.1: maps setting ids to the workspace.yaml keys caid reads", () => {
    expect(yamlPath("cai.classifier.ambiguityMargin")).toEqual(["classifier", "ambiguity_margin"]);
    expect(yamlPath("cai.minimumConfidence.searchFlag")).toEqual(["minimum_confidence", "search_flag"]);
    expect(yamlPath("cai.ranking.core.halfLifeDays")).toEqual(["ranking", "core", "half_life_days"]);
    expect(yamlPath("cai.excludedFolders")).toEqual(["excluded_folders"]);
    expect(yamlPath("cai.ingest.watchFolders")).toEqual(["ingest", "watch_folders"]);
    expect(yamlPath("cai.autonomy.notes.edit")).toEqual(["autonomy", "notes.edit"]);
    expect(yamlPath("cai.ports.caid")).toEqual(["ports", "caid"]);
  });

  it("AC-041.4: keeps Studio-only settings out of workspace.yaml", () => {
    expect(yamlPath("cai.autoStart")).toBeUndefined();
    expect(yamlPath("cai.workspace.path")).toBeUndefined();
    expect(yamlPath("studio.highlight_color")).toBeUndefined();
  });

  it("AC-041.1: maps every declared cai setting to one key", () => {
    const groups = pkg.contributes.configuration as { properties: Record<string, unknown> }[];
    const keys = groups.flatMap((g) => Object.keys(g.properties)).filter((k) => k.startsWith("cai."));
    const paths = keys.map(yamlPath).filter((p): p is string[] => p !== undefined).map((p) => p.join("/"));
    expect(new Set(paths).size).toBe(paths.length);
    expect(paths.length).toBe(keys.length - 2);
  });

  it("AC-041.2: sets a value and keeps comments", () => {
    const out = applySettingChanges(BASE, [
      { key: "cai.minimumConfidence.impact", value: 0.8 },
      { key: "cai.autonomy.ingest.apply", value: "auto" },
    ]);
    expect(out).toContain("# Sample workspace");
    expect(out).toContain("# the notes");
    expect(parse(out)).toMatchObject({ minimum_confidence: { impact: 0.8 }, autonomy: { "ingest.apply": "auto" } });
  });

  it("AC-041.3: removes a reset setting and its empty parent", () => {
    const set = applySettingChanges(BASE, [{ key: "cai.ports.caid", value: 7500 }]);
    const reset = applySettingChanges(set, [{ key: "cai.ports.caid", value: undefined }]);
    expect(parse(reset)).toEqual(parse(BASE));
  });

  it("resolves cai.workspace.path against the first folder", () => {
    expect(configuredWorkspace("", "/w")).toBeUndefined();
    // resolve() so the expectation holds on Windows too, where "/w" gains a drive letter.
    expect(configuredWorkspace("sub", "/w")).toBe(resolve("/w", "sub"));
    expect(configuredWorkspace("/abs", undefined)).toBe(resolve("/abs"));
  });
});
