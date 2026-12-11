import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { generate, OUTPUT, tsType } from "./generate.ts";

describe("Studio typed client", () => {
  it("is up to date with the operation registry (run npm run gen:studio-client)", () => {
    expect(readFileSync(OUTPUT, "utf8").replaceAll("\r\n", "\n")).toBe(generate());
  });

  it("maps the schema subset to TypeScript", () => {
    expect(tsType({ type: ["string", "null"] })).toBe("string | null");
    expect(tsType({ enum: ["a", null] })).toBe('"a" | null');
    expect(tsType({ type: "array", items: { type: "integer" } })).toBe("number[]");
    expect(tsType({ type: "object" })).toBe("Record<string, unknown>");
    expect(tsType({ type: "object", properties: { id: { type: "string" }, n: { type: "number" } }, required: ["id"] })).toBe("{\n  id: string;\n  n?: number;\n}");
  });
});
