/**
 * Typed caid calls for the Studio views. The operation ids, arguments and answers are generated
 * from engine/api/operations.ts (operations.gen.ts), so a view names an operation instead of
 * writing its method and path by hand, and a changed contract fails the Studio typecheck.
 */
import type { CaidCall } from "./browser.ts";
import { OPERATION_ROUTES, type CaidOperations, type OperationId } from "./operations.gen.ts";

export type { CaidOperations, OperationId };
export type OperationArgs<K extends OperationId> = CaidOperations[K]["args"];
export type OperationResponse<K extends OperationId> = CaidOperations[K]["response"];

type ArgsParam<K extends OperationId> = Record<string, never> extends OperationArgs<K> ? [args?: OperationArgs<K>] : [args: OperationArgs<K>];

/** The method, path and body of one call, split the way caid's dispatcher reads them. */
export function operationRequest<K extends OperationId>(id: K, args: Record<string, unknown> = {}): { method: CaidMethodOf; path: string; body?: Record<string, unknown> } {
  const route = OPERATION_ROUTES[id];
  const rest: Record<string, unknown> = { ...args };
  const path = route.path.replace(/\{(\w+)\}/g, (_, name: string) => {
    const value = rest[name];
    delete rest[name];
    return encodeURIComponent(String(value ?? ""));
  });
  const query = new URLSearchParams();
  for (const name of route.query) {
    const value = rest[name];
    delete rest[name];
    if (value !== undefined) query.set(name, String(value));
  }
  const qs = query.toString();
  const body = route.body ? Object.fromEntries(Object.entries(rest).filter(([, v]) => v !== undefined)) : undefined;
  return { method: route.method, path: qs ? `${path}?${qs}` : path, ...(body ? { body } : {}) };
}

type CaidMethodOf = (typeof OPERATION_ROUTES)[OperationId]["method"];

/**
 * Call one operation through a view's caller. The answer is typed from the registry but not
 * checked at run time; views still read it defensively.
 */
export async function callOperation<K extends OperationId>(run: CaidCall, id: K, ...[args]: ArgsParam<K>): Promise<OperationResponse<K>> {
  const request = operationRequest(id, args as Record<string, unknown> | undefined);
  return (await run(request.method, request.path, request.body)) as OperationResponse<K>;
}
