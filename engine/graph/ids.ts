// ID minting (03 · IDs): prefix, 8 hex, 4 hex, for example `EDG-a1b2c3d4-e5f6`.
import { randomBytes } from "node:crypto";

export function mintId(prefix: string): string {
  const hex = randomBytes(6).toString("hex");
  return `${prefix}-${hex.slice(0, 8)}-${hex.slice(8)}`;
}

/** Distinct values in first-seen order. */
export function union(...lists: (readonly string[] | undefined)[]): string[] {
  return [...new Set(lists.flatMap((l) => l ?? []))];
}
