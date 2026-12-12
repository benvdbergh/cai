// One base class for the engine's own errors (codebase optimization review, B-8).
// Each module keeps its own error class and codes. The class also says which API error code
// (05 · Errors) caid answers with, so caid maps every engine error in one place instead of
// one lookup table per module.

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

/** An API error code (05 · Errors). */
export type ErrorCode = keyof typeof ERROR_STATUS;

/**
 * The base of every engine error. `code` is the module's own stable code; `apiCode` is the API
 * error caid answers with when the error reaches a request, or undefined for a failure caid
 * reports as `internal`.
 */
export class EngineError<C extends string = string> extends Error {
  readonly code: C;
  readonly apiCode: ErrorCode | undefined;
  constructor(code: C, message: string, apiCode?: ErrorCode, options?: ErrorOptions) {
    super(message, options);
    this.name = "EngineError";
    this.code = code;
    this.apiCode = apiCode;
  }
}

/**
 * A setting in `workspace.yaml` is invalid. Each module that reads settings throws its own
 * subclass; caid refuses to start on one, and keeps its last good settings when a later edit has one.
 */
export class ConfigError extends EngineError<"bad-config"> {
  constructor(message: string) {
    super("bad-config", message);
    this.name = "ConfigError";
  }
}
