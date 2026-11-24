import { describe, expect, it } from "vitest";
import { parseNote } from "../parse.ts";
import { extractCandidates } from "./index.ts";

const meeting = [
  "# Route review",
  "",
  "See [[Ada North]] for the map.",
  "",
  "## Decisions",
  "",
  "- Keep the Tuesday route.",
  "",
  "## Follow-ups",
  "",
  "Send the route note to Ben South.",
  "",
  "- [ ] Bring the printed map.",
].join("\n");

const email = [
  "Sender: Old Name",
  "From: Ada North <ada@example.test>",
  "Sent: 2026-01-01",
  "Date: 2026-03-04",
  "Subject: See [[Ada North]]",
  "",
  "Action: File the route note.",
].join("\n");

function passage(text: string, path: string, heading: string): string {
  const section = parseNote(path, text).sections.find((item) => item.heading_path.at(-1) === heading);
  if (!section) throw new Error(`missing section ${heading}`);
  return section.text;
}

describe("FEAT-025 extraction", () => {
  it("AC-025.1: a meeting note returns a decision, an entity, and follow-ups", () => {
    // covers: AC-025.1
    const path = "inbox/route-review.md";
    const result = extractCandidates({ text: meeting, path });
    expect(result.excluded).toBe(false);
    expect(result.source).toBeNull();
    expect(result.items.map((item) => [item.kind, item.text, item.confidence, item.destination])).toEqual([
      ["entity", "Ada North", 0.55, "core-review"],
      ["decision", "Keep the Tuesday route.", 0.6, "working"],
      ["action", "Send the route note to Ben South.", 0.6, "working"],
      ["action", "Bring the printed map.", 0.8, "working"],
    ]);
    const entity = result.items[0]!;
    const decision = result.items[1]!;
    const followUp = result.items[2]!;
    expect(entity.passage).toBe(passage(meeting, path, "Route review"));
    expect(decision.passage).toBe(passage(meeting, path, "Decisions"));
    expect(followUp.passage).toBe(passage(meeting, path, "Follow-ups"));
    expect(result.items[3]!.passage).toBe(followUp.passage);
    expect(decision.passage).not.toContain("Ada North");
    expect(decision.passage).not.toContain("Ben South");
    expect(entity.headingPath).toEqual(["Route review"]);
    expect(decision.headingPath).toEqual(["Route review", "Decisions"]);
  });

  it("AC-025.2: a header block keeps sender, date, and subject", () => {
    // covers: AC-025.2
    const result = extractCandidates({ text: email, path: "inbox/saved-note.md" });
    expect(result.source).toEqual({
      sender: "Ada North <ada@example.test>",
      date: "2026-03-04",
      subject: "See [[Ada North]]",
    });
    expect(result.items.map((item) => [item.kind, item.text])).toEqual([["action", "File the route note."]]);
  });

  it("AC-025.2: bold header labels and front matter strings set the same source", () => {
    // covers: AC-025.2
    const bold = ["**From:** Ada North", "**Date:** 2026-03-04", "**Subject:** Route review", "", "Action: File the route note."].join("\n");
    expect(extractCandidates({ text: bold, path: "inbox/bold-note.md" }).source).toEqual({
      sender: "Ada North",
      date: "2026-03-04",
      subject: "Route review",
    });

    const frontMatter = ["---", 'from: "Old Name"', 'date: "2026-01-01"', 'subject: "Old subject"', "---", "", "From: Ada North", "Date: 2026-03-04", "Subject: Route review", "", "Action: File the route note."].join("\n");
    expect(extractCandidates({ text: frontMatter, path: "inbox/front-matter.md" }).source).toEqual({
      sender: "Ada North",
      date: "2026-03-04",
      subject: "Route review",
    });

    const yamlOnly = ["---", 'sender: "Ada North"', 'sent: "2026-03-04"', 'subject: "Route review"', "---", "", "Action: File the route note."].join("\n");
    expect(extractCandidates({ text: yamlOnly, path: "inbox/yaml-only.md" }).source).toEqual({
      sender: "Ada North",
      date: "2026-03-04",
      subject: "Route review",
    });
  });

  it("AC-025.3: an excluded folder is not read", () => {
    // covers: AC-025.3
    const folders = ["hold/", "./hold"];
    for (const path of ["hold/saved-note.md", "hold/deep/saved-note.md", "hold\\deep\\saved-note.md", "./hold/saved-note.md"]) {
      const result = extractCandidates({ text: email, path, excludedFolders: folders });
      expect(result).toEqual({ items: [], source: null, excluded: true });
    }
  });

  it("AC-025.4: the extract list keeps only the named kinds", () => {
    // covers: AC-025.4
    const path = "inbox/route-review.md";
    const onlyDecisions = extractCandidates({ text: meeting, path, extract: ["decisions", "notes"] });
    expect(onlyDecisions.items.map((item) => item.kind)).toEqual(["decision"]);
    expect(onlyDecisions.source).toBeNull();

    const none = extractCandidates({ text: meeting, path, extract: [] });
    expect(none.items).toEqual([]);
    expect(none.excluded).toBe(false);

    const defaults = extractCandidates({ text: meeting, path });
    expect(defaults.items.map((item) => item.kind)).toEqual(["entity", "decision", "action", "action"]);
  });

  it("AC-025.5: each passage is one full heading section", () => {
    // covers: AC-025.5
    const tail = `ENDMARK ${"n".repeat(8000)}`;
    const text = ["# Route review", "", "Decision: Keep the Tuesday route.", "", tail, "", "# Follow-ups", "", "- [ ] Send the route note.", ""].join("\n");
    const path = "inbox/long-note.md";
    const result = extractCandidates({ text, path });
    expect(result.items).toHaveLength(2);
    const sections = parseNote(path, text).sections;
    const decision = result.items.find((item) => item.kind === "decision");
    const action = result.items.find((item) => item.kind === "action");
    expect(decision?.passage).toBe(sections[0]?.text);
    expect(action?.passage).toBe(sections[1]?.text);
    expect(decision?.passage.length).toBeGreaterThan(8000);
    expect(decision?.passage).toContain("ENDMARK");
    expect(decision?.passage.endsWith("n")).toBe(true);
    expect(decision?.passage).not.toContain("Send the route note.");
    expect(action?.passage).not.toContain("ENDMARK");
    expect(action?.text).toBe("Send the route note.");
  });

  it("AC-025.6: any sender is kept and a path outside the folder is read", () => {
    // covers: AC-025.6
    const text = ["From: Pat Example <pat@example.test>", "Date: 2026-04-01", "Subject: Route review", "", "Action: File the route note."].join("\n");
    for (const path of ["inbox/saved-note.md", "hold-notes/saved-note.md", "notes/hold/saved-note.md"]) {
      const result = extractCandidates({ text, path, excludedFolders: ["hold", "."] });
      expect(result.excluded).toBe(false);
      expect(result.source).toEqual({
        sender: "Pat Example <pat@example.test>",
        date: "2026-04-01",
        subject: "Route review",
      });
      expect(result.items.map((item) => item.text)).toEqual(["File the route note."]);
    }
  });

  it("AC-025.7: destinations follow the three routes in 01 §7.7", () => {
    // covers: AC-025.7
    const text = ["# Named entities", "", "Entity: Ada North", "", "# Decisions", "", "Decision: The new shed is desired.", "", "# Planned", "", "Action: Send the route note."].join("\n");
    const result = extractCandidates({ text, path: "inbox/plan-note.md" });
    expect(result.items.map((item) => [item.kind, item.text, item.confidence, item.destination])).toEqual([
      ["entity", "Ada North", 0.8, "core-review"],
      ["decision", "The new shed is desired.", 0.8, "target"],
      ["action", "Send the route note.", 0.8, "working"],
    ]);
  });

  it("AC-025.8: a cue inside a fence is not an item", () => {
    // covers: AC-025.8
    const text = ["# Decisions", "```", "Decision: Keep the hidden route.", "```", "Decision: Keep the Tuesday route."].join("\n");
    const path = "inbox/fenced-note.md";
    const result = extractCandidates({ text, path });
    expect(result.items.map((item) => item.text)).toEqual(["Keep the Tuesday route."]);
    expect(result.items[0]!.passage).toBe(parseNote(path, text).sections[0]!.text);
    expect(result.items[0]!.passage).toContain("Keep the hidden route.");
    expect(result.items[0]!.passage).toContain("Keep the Tuesday route.");
  });
});
