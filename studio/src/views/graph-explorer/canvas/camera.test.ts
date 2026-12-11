import { describe, expect, it } from "vitest";
import { MIN_DISTANCE, orbit, pan, zoom } from "./camera.ts";

const target = { x: 10, y: 0, z: 0 };
const camera = { x: 10, y: 50, z: 200 };
const distance = (a: { x: number; y: number; z: number }, b: { x: number; y: number; z: number }) =>
  Math.hypot(a.x - b.x, a.y - b.y, a.z - b.z);

describe("Camera steps", () => {
  // covers: AC-045.13, AC-045.14
  it("AC-045.14 rotates around the target at the same distance", () => {
    const next = orbit(camera, target, Math.PI / 2);
    expect(distance(next, target)).toBeCloseTo(distance(camera, target));
    expect(next.y).toBe(camera.y);
    expect(next.x).not.toBeCloseTo(camera.x);
  });

  // covers: AC-045.14
  it("AC-045.14 zooms toward and away from the target, never through it", () => {
    expect(distance(zoom(camera, target, 0.5), target)).toBeCloseTo(distance(camera, target) / 2);
    expect(distance(zoom(camera, target, 2), target)).toBeCloseTo(distance(camera, target) * 2);
    expect(distance(zoom(camera, target, 0.0001), target)).toBeCloseTo(MIN_DISTANCE);
  });

  // covers: AC-045.13
  it("AC-045.13 pans camera and target together", () => {
    const moved = pan(camera, target, 0.1, 0);
    expect(distance(moved.camera, moved.target)).toBeCloseTo(distance(camera, target));
    expect(moved.target.x).not.toBeCloseTo(target.x);
    const lifted = pan(camera, target, 0, 0.1);
    expect(lifted.target.y).toBeGreaterThan(target.y);
  });
});
