import { afterAll, beforeAll, vi } from "vitest";

class NoResizeObserver {
  observe() {}
  unobserve() {}
  disconnect() {}
}
class IdentityMatrix {
  m22 = 1;
  constructor(_transform?: string) {}
}

/** jsdom has no layout: React Flow needs these to mount. Call once at the top of a test file. */
export function useFlowGlobals(): void {
  beforeAll(() => {
    vi.stubGlobal("ResizeObserver", NoResizeObserver);
    vi.stubGlobal("DOMMatrixReadOnly", IdentityMatrix);
  });
  afterAll(() => {
    vi.unstubAllGlobals();
  });
}
