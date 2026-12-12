// Error codes and status conventions of the HTTP API (FEAT-016; first set in FEAT-005).
// Every error body is {"error": {"code", "message", "details"?}}; the code decides the status.
import { EngineError, ERROR_STATUS, type ErrorCode } from "../errors.ts";
import type { SchemaIssue } from "./schema.ts";

export { ERROR_STATUS, type ErrorCode } from "../errors.ts";

/**
 * Codes that cai-mcp and the CLI report themselves when they cannot reach caid; caid never
 * answers with them.
 */
export const CLIENT_ERROR_CODES = ["caid-unavailable", "caid-start-failed", "version-mismatch"] as const;
export type ClientErrorCode = (typeof CLIENT_ERROR_CODES)[number];

export interface ErrorBody {
  error: { code: ErrorCode | ClientErrorCode; message: string; details?: SchemaIssue[] };
}

/** An error caid answers with. Throw it from an endpoint; caid turns it into the error body. */
export class ApiError extends EngineError<ErrorCode> {
  readonly status: number;
  readonly details?: SchemaIssue[];
  constructor(code: ErrorCode, message: string, details?: SchemaIssue[]) {
    super(code, message, code);
    this.name = "ApiError";
    this.status = ERROR_STATUS[code];
    if (details && details.length > 0) this.details = details;
  }

  body(): ErrorBody {
    return { error: { code: this.code, message: this.message, ...(this.details ? { details: this.details } : {}) } };
  }
}

/**
 * The API error an engine error answers with (B-8): an ApiError as it is, and another engine
 * error by its `apiCode`. Undefined for anything else, which caid reports as `internal`.
 */
export function toApiError(e: unknown): ApiError | undefined {
  if (e instanceof ApiError) return e;
  if (e instanceof EngineError && e.apiCode !== undefined) return new ApiError(e.apiCode, e.message);
  return undefined;
}
