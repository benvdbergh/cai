import { describe, expect, it } from "vitest";
import { VaultError } from "../connectors/vault/index.ts";
import { ApiError, toApiError } from "./api/errors.ts";
import { AutonomyConfigError } from "./autonomy/index.ts";
import { EngineError, ConfigError } from "./errors.ts";
import { EdgeError } from "./graph/index.ts";
import { QueryError } from "./query/index.ts";
import { StoreError } from "./store/index.ts";
import { WorkingError } from "./working/index.ts";

describe("one engine error base (B-8)", () => {
  it("every module error is an EngineError with its own code and name", () => {
    const e = new StoreError("duplicate-id", "taken");
    expect(e).toBeInstanceOf(EngineError);
    expect(e).toBeInstanceOf(Error);
    expect(e.code).toBe("duplicate-id");
    expect(e.name).toBe("StoreError");
    expect(new AutonomyConfigError("bad")).toBeInstanceOf(ConfigError);
  });

  it("each error names the API code caid answers with", () => {
    expect(toApiError(new StoreError("duplicate-id", "x"))?.code).toBe("conflict");
    expect(toApiError(new StoreError("closed", "x"))?.status).toBe(503);
    expect(toApiError(new EdgeError("bad-proposal", "x"))?.code).toBe("bad-param");
    expect(toApiError(new WorkingError("not-working", "x"))?.code).toBe("conflict");
    expect(toApiError(new QueryError("too-many-branches", "x"))?.code).toBe("bad-request");
    expect(toApiError(new VaultError("no root"))?.body()).toEqual({ error: { code: "vault-unreadable", message: "no root" } });
  });

  it("an error without an API code stays caid's own failure", () => {
    expect(toApiError(new QueryError("invalid-template", "x"))).toBeUndefined();
    expect(toApiError(new StoreError("locked", "x"))).toBeUndefined();
    expect(toApiError(new AutonomyConfigError("x"))).toBeUndefined();
    expect(toApiError(new Error("x"))).toBeUndefined();
    const api = new ApiError("blocked", "no");
    expect(toApiError(api)).toBe(api);
  });
});
