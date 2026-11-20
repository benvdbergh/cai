import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { BENCHMARK_DIR, Bm25Index, CATEGORIES, loadQuestionSet, MIX, questionFiles, runBaseline, tokenize } from "./keyword.ts";

const root = process.cwd();
const VERSION = "v1";

describe("BM25 keyword search", () => {
  it("stems and drops stop words", () => {
    expect(tokenize("Which sailings were cancelled?")).toEqual(["sail", "cancel"]);
  });

  it("ranks the document with the rarer matching term first and breaks ties by path", () => {
    const index = new Bm25Index([
      { path: "b.md", text: "ferry ferry route" },
      { path: "a.md", text: "ferry route" },
      { path: "c.md", text: "battery charger" },
    ]);
    expect(index.search("battery").map((r) => r.path)).toEqual(["c.md"]);
    expect(index.search("route").map((r) => r.path)).toEqual(["a.md", "b.md"]);
  });
});

describe(`synthetic benchmark question set ${VERSION} (D43)`, () => {
  for (const file of questionFiles(root, VERSION)) {
    const set = loadQuestionSet(file);
    describe(set.company, () => {
      it("has 30 questions in the fixed mix", () => {
        expect(set.questions).toHaveLength(30);
        for (const c of CATEGORIES) expect(set.questions.filter((q) => q.category === c)).toHaveLength(MIX[c]);
      });

      it("has at least a third written by another model or by hand", () => {
        expect(set.questions.filter((q) => q.written_by !== "vault-generator").length).toBeGreaterThanOrEqual(10);
      });

      it("names 1 to 3 existing, non-hub answer notes per question, with unique IDs", () => {
        expect(new Set(set.questions.map((q) => q.id)).size).toBe(set.questions.length);
        for (const q of set.questions) {
          expect(q.answers.length, q.id).toBeGreaterThanOrEqual(1);
          expect(q.answers.length, q.id).toBeLessThanOrEqual(3);
          for (const a of q.answers) {
            expect(a.split("/").pop()!.startsWith("_"), `${q.id} ${a}`).toBe(false);
            expect(existsSync(join(root, "tests/fixtures", set.company, "vault", a)), `${q.id} ${a}`).toBe(true);
          }
        }
      });
    });
  }

  const recorded = join(root, BENCHMARK_DIR, VERSION, "keyword-baseline.json");
  it.skipIf(!existsSync(recorded))("matches the recorded baseline, so a frozen question set cannot drift", () => {
    expect(runBaseline(root, VERSION)).toEqual(JSON.parse(readFileSync(recorded, "utf8")));
  });
});
