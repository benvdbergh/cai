/**
 * The Three.js side of layouts and display (FEAT-054): node labels, domain planes and how a drag
 * behaves. The canvas calls these; everything they decide comes from `display.ts`.
 */
import * as THREE from "three";
import type { DomainPlane } from "./display.ts";

/** Label height in graph units. */
const LABEL_HEIGHT = 4.5;
const LABEL_FONT_PX = 32;

/** A text label that always faces the camera. */
export function labelSprite(text: string, color: string, font: string): THREE.Sprite {
  const canvas = document.createElement("canvas");
  const context = canvas.getContext("2d");
  const fontSpec = `${LABEL_FONT_PX}px ${font}`;
  let width = text.length * LABEL_FONT_PX * 0.6;
  if (context) {
    context.font = fontSpec;
    width = context.measureText(text).width;
  }
  canvas.width = Math.max(2, Math.ceil(width + 8));
  canvas.height = Math.ceil(LABEL_FONT_PX * 1.3);
  if (context) {
    context.font = fontSpec;
    context.fillStyle = color;
    context.textBaseline = "middle";
    context.fillText(text, 4, canvas.height / 2);
  }
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  const material = new THREE.SpriteMaterial({ map: texture, transparent: true, depthWrite: false });
  const sprite = new THREE.Sprite(material);
  sprite.scale.set((canvas.width / canvas.height) * LABEL_HEIGHT, LABEL_HEIGHT, 1);
  sprite.renderOrder = 10;
  return sprite;
}

/** Half the side of a domain plane: grows with the number of nodes and the spread. */
export function planeHalfSize(nodeCount: number, spread: number): number {
  return Math.max(80, Math.sqrt(Math.max(1, nodeCount)) * 16) * spread;
}

/** One translucent, outlined, labeled square per domain plane (AC-054.1). */
export function planeGroup(
  planes: readonly DomainPlane[],
  input: { half: number; color: (plane: DomainPlane) => string; font: string },
): THREE.Group {
  const group = new THREE.Group();
  group.name = "domain-planes";
  const { half } = input;
  for (const plane of planes) {
    const color = input.color(plane);
    const surface = new THREE.Mesh(
      new THREE.PlaneGeometry(half * 2, half * 2),
      new THREE.MeshBasicMaterial({ color, transparent: true, opacity: 0.05, side: THREE.DoubleSide, depthWrite: false }),
    );
    surface.rotation.x = -Math.PI / 2;
    surface.position.y = plane.y;
    group.add(surface);
    const corners = [
      new THREE.Vector3(-half, plane.y, -half),
      new THREE.Vector3(half, plane.y, -half),
      new THREE.Vector3(half, plane.y, half),
      new THREE.Vector3(-half, plane.y, half),
    ];
    const border = new THREE.LineLoop(
      new THREE.BufferGeometry().setFromPoints(corners),
      new THREE.LineBasicMaterial({ color, transparent: true, opacity: 0.35 }),
    );
    group.add(border);
    const label = labelSprite(plane.label, color, input.font);
    label.scale.multiplyScalar(2);
    label.center.set(0, 0);
    label.position.set(-half, plane.y + 2, half);
    group.add(label);
  }
  return group;
}

export function disposeGroup(group: THREE.Object3D): void {
  group.traverse((object) => {
    const withGeometry = object as THREE.Object3D & { geometry?: THREE.BufferGeometry; material?: THREE.Material };
    withGeometry.geometry?.dispose();
    const material = withGeometry.material as (THREE.Material & { map?: THREE.Texture | null }) | undefined;
    material?.map?.dispose();
    material?.dispose();
  });
}

interface OrbitLike {
  enableRotate?: boolean;
  autoRotate?: boolean;
  mouseButtons?: { LEFT?: number; MIDDLE?: number; RIGHT?: number };
  touches?: { ONE?: number; TWO?: number };
}

/** In 2D a drag pans and never rotates (AC-054.3); the other layouts orbit. */
export function setDragMode(controls: object | undefined, flat: boolean): void {
  const orbit = controls as OrbitLike | undefined;
  if (!orbit) return;
  orbit.enableRotate = !flat;
  if (flat) orbit.autoRotate = false;
  if (orbit.mouseButtons) orbit.mouseButtons.LEFT = flat ? THREE.MOUSE.PAN : THREE.MOUSE.ROTATE;
  if (orbit.touches) orbit.touches.ONE = flat ? THREE.TOUCH.PAN : THREE.TOUCH.ROTATE;
}
