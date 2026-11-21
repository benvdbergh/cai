// Error codes and status conventions of the HTTP API (FEAT-016; first set in FEAT-005).
// Every error body is {"error": {"code", "message", "details"?}}; the code decides the status.
import type { SchemaIssue } from "./schema.ts";

/** Each code caid answers with, and its HTTP status. Codes are stable: a client branches on them, never on the message. */
export const ERROR_STATUS = {
  "bad-request": 400, // the body is not JSON, or not the JSON object the endpoint takes
  "bad-param": 400, // a parameter is missing, unknown or of the wrong kind; details list each issue
  "unknown-query": 400, // POST /graph/query names no query in the catalog
  "no-hierarchy": 400, // a named query needs a hierarchy the domain does not declare
  "unsupported-version": 400, // the CAI-API-Version header asks for a version caid does not serve
  "bad-cursor": 400, // a pagination cursor caid did not issue, or one that expired
  unauthorized: 401, // no session token, or the wrong one
  forbidden: 403, // a non-local origin or host
  blocked: 403, // the action class is at autonomy level blocked for this caller
  "not-found": 404, // no such endpoint, or no such node, note or item
  "method-not-allowed": 405,
  conflict: 409, // the write clashes with what is stored (an ID in use, a changed item)
  "vault-unreadable": 409, // the vault root (connectors.vault.root) is missing or its settings are invalid (FEAT-013)
  "too-large": 413, // the body is over 1 MB
  internal: 500, // anything else; the message never carries a stack trace
  unavailable: 503, // caid is stopping or its store is closed
} as const;

export type ErrorCode = keyof typeof ERROR_STATUS;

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
export class ApiError extends Error {
  readonly code: ErrorCode;
  readonly status: number;
  readonly details?: SchemaIssue[];
  constructor(code: ErrorCode, message: string, details?: SchemaIssue[]) {
    super(message);
    this.name = "ApiError";
    this.code = code;
    this.status = ERROR_STATUS[code];
    if (details && details.length > 0) this.details = details;
  }

  body(): ErrorBody {
    return { error: { code: this.code, message: this.message, ...(this.details ? { details: this.details } : {}) } };
  }
}
