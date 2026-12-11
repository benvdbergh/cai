import { MOUSE, TOUCH } from "three";
import { describe, expect, it } from "vitest";
import { planeHalfSize, setDragMode } from "./scene.ts";

describe("Drag", () => {
  // covers: AC-054.3
  it("AC-054.3 in 2D a drag pans and does not rotate", () => {
    const controls = {
      enableRotate: true,
      autoRotate: true,
      mouseButtons: { LEFT: MOUSE.ROTATE, MIDDLE: MOUSE.DOLLY, RIGHT: MOUSE.PAN },
      touches: { ONE: TOUCH.ROTATE, TWO: TOUCH.DOLLY_PAN },
    };
    setDragMode(controls, true);
    expect(controls).toMatchObject({ enableRotate: false, autoRotate: false });
    expect(controls.mouseButtons.LEFT).toBe(MOUSE.PAN);
    expect(controls.touches.ONE).toBe(TOUCH.PAN);
    setDragMode(controls, false);
    expect(controls.enableRotate).toBe(true);
    expect(controls.mouseButtons.LEFT).toBe(MOUSE.ROTATE);
    expect(controls.touches.ONE).toBe(TOUCH.ROTATE);
  });

  it("grows planes with the node count and the spread", () => {
    expect(planeHalfSize(400, 1)).toBeGreaterThan(planeHalfSize(10, 1));
    expect(planeHalfSize(100, 1.5)).toBeGreaterThan(planeHalfSize(100, 1));
  });
});
