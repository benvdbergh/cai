/** Camera steps for the camera buttons and keys (AC-045.14). Pure, so they test without WebGL. */

export interface Vec3 {
  x: number;
  y: number;
  z: number;
}

const sub = (a: Vec3, b: Vec3): Vec3 => ({ x: a.x - b.x, y: a.y - b.y, z: a.z - b.z });
const add = (a: Vec3, b: Vec3): Vec3 => ({ x: a.x + b.x, y: a.y + b.y, z: a.z + b.z });
const scale = (a: Vec3, k: number): Vec3 => ({ x: a.x * k, y: a.y * k, z: a.z * k });
const length = (a: Vec3): number => Math.hypot(a.x, a.y, a.z);
const cross = (a: Vec3, b: Vec3): Vec3 => ({
  x: a.y * b.z - a.z * b.y,
  y: a.z * b.x - a.x * b.z,
  z: a.x * b.y - a.y * b.x,
});
function unit(a: Vec3): Vec3 {
  const l = length(a);
  return l === 0 ? { x: 0, y: 0, z: 0 } : scale(a, 1 / l);
}

export const ROTATE_STEP = Math.PI / 12;
export const ZOOM_STEP = 0.8;
export const PAN_STEP = 0.15;
export const MIN_DISTANCE = 20;

/** Orbit the camera around the vertical axis through the target. */
export function orbit(camera: Vec3, target: Vec3, angle: number): Vec3 {
  const d = sub(camera, target);
  const c = Math.cos(angle);
  const s = Math.sin(angle);
  return add(target, { x: d.x * c + d.z * s, y: d.y, z: -d.x * s + d.z * c });
}

/** Move the camera toward (factor below 1) or away from the target. */
export function zoom(camera: Vec3, target: Vec3, factor: number): Vec3 {
  const d = sub(camera, target);
  const distance = length(d);
  const next = Math.max(MIN_DISTANCE, distance * factor);
  return distance === 0 ? camera : add(target, scale(d, next / distance));
}

/** Slide camera and target together across the screen, by a share of the viewing distance. */
export function pan(camera: Vec3, target: Vec3, right: number, up: number): { camera: Vec3; target: Vec3 } {
  const forward = sub(target, camera);
  const distance = length(forward);
  const side = unit(cross(forward, { x: 0, y: 1, z: 0 }));
  const lift = unit(cross(side, forward));
  const shift = add(scale(side, right * distance), scale(lift, up * distance));
  return { camera: add(camera, shift), target: add(target, shift) };
}
