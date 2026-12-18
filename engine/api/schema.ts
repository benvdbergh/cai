// The JSON Schema subset the API contract is written in (FEAT-016). The same objects are the
// MCP tools' input and output schemas, so they stay plain JSON Schema (draft 2020-12 keywords).
// The validator covers only the keywords listed in `JsonSchema`; anything else is not allowed.

export type JsonType = "object" | "array" | "string" | "number" | "integer" | "boolean" | "null";

export interface JsonSchema {
  type?: JsonType | JsonType[];
  description?: string;
  properties?: Record<string, JsonSchema>;
  required?: string[];
  /** false refuses unknown properties; a schema checks each of them. Unset allows any. */
  additionalProperties?: boolean | JsonSchema;
  items?: JsonSchema;
  minItems?: number;
  maxItems?: number;
  enum?: readonly (string | number | boolean | null)[];
  minimum?: number;
  maximum?: number;
  minLength?: number;
  maxLength?: number;
  default?: unknown;
}

/** One way a value fails its schema: where (a JSON Pointer), which keyword, and why. */
export interface SchemaIssue {
  path: string;
  rule: string;
  message: string;
}

// ---- Builders the operation files share --------------------------------------------------

export const str: JsonSchema = { type: "string" };
export const nullableStr: JsonSchema = { type: ["string", "null"] };
export const nullableNum: JsonSchema = { type: ["number", "null"] };
export const bool: JsonSchema = { type: "boolean" };
export const int: JsonSchema = { type: "integer" };
export const anyObject: JsonSchema = { type: "object" };
export const list = (items: JsonSchema): JsonSchema => ({ type: "array", items });
/** A closed object schema. Every property is required unless `required` says otherwise. */
export const object = (properties: Record<string, JsonSchema>, required: string[] = Object.keys(properties), extra: Partial<JsonSchema> = {}): JsonSchema => ({
  type: "object",
  properties,
  required,
  additionalProperties: false,
  ...extra,
});

function typeOf(v: unknown): JsonType {
  if (v === null) return "null";
  if (Array.isArray(v)) return "array";
  if (typeof v === "number") return Number.isInteger(v) ? "integer" : "number";
  return typeof v as JsonType;
}

function matchesType(v: unknown, t: JsonType): boolean {
  const actual = typeOf(v);
  return actual === t || (t === "number" && actual === "integer");
}

const pointer = (base: string, key: string | number) => `${base}/${String(key).replaceAll("~", "~0").replaceAll("/", "~1")}`;
const label = (path: string) => (path === "" ? "The value" : `"${path.slice(1).replaceAll("/", ".")}"`);

/** Check `value` against `schema`; an empty list means it is valid. */
export function validate(schema: JsonSchema, value: unknown, path = ""): SchemaIssue[] {
  const issues: SchemaIssue[] = [];
  const at = label(path);
  if (schema.type !== undefined) {
    const types = Array.isArray(schema.type) ? schema.type : [schema.type];
    if (!types.some((t) => matchesType(value, t))) {
      return [{ path, rule: "type", message: `${at} must be ${types.map((t) => (t === "integer" ? "a whole number" : t === "object" || t === "array" ? `an ${t}` : `a ${t}`)).join(" or ")}.` }];
    }
  }
  if (schema.enum !== undefined && !schema.enum.includes(value as never)) {
    issues.push({ path, rule: "enum", message: `${at} must be one of ${schema.enum.map((e) => JSON.stringify(e)).join(", ")}.` });
  }
  if (typeof value === "number") {
    if (schema.minimum !== undefined && value < schema.minimum) issues.push({ path, rule: "minimum", message: `${at} must be at least ${schema.minimum}.` });
    if (schema.maximum !== undefined && value > schema.maximum) issues.push({ path, rule: "maximum", message: `${at} must be at most ${schema.maximum}.` });
  }
  if (typeof value === "string") {
    if (schema.minLength !== undefined && value.length < schema.minLength) {
      issues.push({ path, rule: "minLength", message: schema.minLength === 1 ? `${at} must not be empty.` : `${at} must have at least ${schema.minLength} characters.` });
    }
    if (schema.maxLength !== undefined && value.length > schema.maxLength) issues.push({ path, rule: "maxLength", message: `${at} must have at most ${schema.maxLength} characters.` });
  }
  if (Array.isArray(value)) {
    if (schema.minItems !== undefined && value.length < schema.minItems) {
      issues.push({ path, rule: "minItems", message: schema.minItems === 1 ? `${at} must not be empty.` : `${at} must have at least ${schema.minItems} items.` });
    }
    if (schema.maxItems !== undefined && value.length > schema.maxItems) issues.push({ path, rule: "maxItems", message: `${at} must have at most ${schema.maxItems} items.` });
    if (schema.items) value.forEach((item, i) => issues.push(...validate(schema.items!, item, pointer(path, i))));
  }
  if (typeOf(value) === "object") {
    const obj = value as Record<string, unknown>;
    for (const key of schema.required ?? []) {
      if (obj[key] === undefined) issues.push({ path: pointer(path, key), rule: "required", message: `${label(pointer(path, key))} is required.` });
    }
    for (const [key, v] of Object.entries(obj)) {
      const prop = schema.properties?.[key];
      if (prop) issues.push(...validate(prop, v, pointer(path, key)));
      else if (schema.additionalProperties === false) issues.push({ path: pointer(path, key), rule: "additionalProperties", message: `${label(pointer(path, key))} is not a known property.` });
      else if (typeof schema.additionalProperties === "object") issues.push(...validate(schema.additionalProperties, v, pointer(path, key)));
    }
  }
  return issues;
}
