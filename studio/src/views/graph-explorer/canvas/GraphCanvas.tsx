/**
 * The thin wrapper around `3d-force-graph` (07 · Q15 default). Everything else in the explorer is
 * plain React and pure functions; tests replace this module because jsdom has no WebGL.
 */
import type { ForceGraph3DInstance } from "3d-force-graph";
import { forwardRef, useEffect, useImperativeHandle, useRef, useState, type ReactElement } from "react";
import * as THREE from "three";
import { readGraphTokens, useThemeVersion } from "../../../graph/index.ts";
import { degrees, type ExplorerEdge, type ExplorerGraph, type ExplorerNode } from "../graph.ts";
import type { Emphasis } from "../highlight/emphasis.ts";
import { tokenColor, type ColorToken, type Display } from "../layouts/display.ts";
import { disposeGroup, labelSprite, planeGroup, planeHalfSize, setDragMode } from "../layouts/scene.ts";
import {
  CHART_COLOR_VARS,
  cssColor,
  DIMMED_NODE_OPACITY,
  edgeAppearance,
  nodeAppearance,
  NODE_OPACITY,
  type NodeAppearance,
} from "./appearance.ts";
import { orbit, pan, PAN_STEP, ROTATE_STEP, zoom, ZOOM_STEP, type Vec3 } from "./camera.ts";

export interface CanvasHandle {
  rotate(direction: 1 | -1): void;
  zoom(direction: 1 | -1): void;
  pan(right: number, up: number): void;
  fit(): void;
  /** Fit now, and again once the layout settles after a graph change, such as a new scope (AC-055.1). */
  fitWhenSettled(): void;
  setAutoOrbit(on: boolean): void;
}

export interface GraphCanvasProps {
  /** The visible graph. */
  graph: ExplorerGraph;
  emphasis: Emphasis | null;
  selectedId: string | null;
  /** Layout, colors and labels (FEAT-054). */
  display: Display;
  onSelect(id: string | null): void;
  onHover(id: string | null, point: { x: number; y: number } | null): void;
  /** Called when WebGL cannot start. */
  onUnavailable(reason: string): void;
}

type SimNode = { id: string; data: ExplorerNode; x?: number; y?: number; z?: number; fy?: number };
type SimLink = { id: string; source: string | SimNode; target: string | SimNode; data: ExplorerEdge };

interface Theme {
  palette: string[];
  highlight: string;
  edge: string;
  background: string;
  foreground: string;
  font: string;
}

const TRANSITION_MS = 350;
/** Default link distance and charge of the force simulation, scaled by the spread (FEAT-054). */
const LINK_DISTANCE = 30;
const CHARGE = -30;

/** The shared graph tokens (FEAT-062) plus the explorer's own domain palette (FEAT-054). */
function readTheme(element: HTMLElement): Theme {
  const style = getComputedStyle(element);
  const tokens = readGraphTokens(element);
  return {
    palette: CHART_COLOR_VARS.map(([name, fallback]) => cssColor(style.getPropertyValue(name)) ?? fallback),
    highlight: tokens.selection,
    edge: tokens.edge,
    background: tokens.background,
    foreground: tokens.text,
    font: style.getPropertyValue("--vscode-font-family").trim() || "sans-serif",
  };
}

function shapeGeometry(look: NodeAppearance): THREE.BufferGeometry {
  if (look.shape === "box") return new THREE.BoxGeometry(look.size * 1.5, look.size * 1.5, look.size * 1.5);
  if (look.shape === "octahedron") return new THREE.OctahedronGeometry(look.size * 1.3);
  return new THREE.SphereGeometry(look.size, 18, 14);
}

function ring(radius: number, material: THREE.LineBasicMaterial | THREE.LineDashedMaterial): THREE.LineLoop {
  const points: THREE.Vector3[] = [];
  for (let i = 0; i < 48; i += 1) {
    const a = (i / 48) * Math.PI * 2;
    points.push(new THREE.Vector3(Math.cos(a) * radius, Math.sin(a) * radius, 0));
  }
  const loop = new THREE.LineLoop(new THREE.BufferGeometry().setFromPoints(points), material);
  loop.computeLineDistances();
  // Rings face the camera so the outline reads the same from every side.
  loop.onBeforeRender = (_renderer, _scene, camera) => {
    loop.quaternion.copy(camera.quaternion);
  };
  return loop;
}

interface NodeParts {
  mesh: THREE.Mesh<THREE.BufferGeometry, THREE.MeshLambertMaterial>;
  outline: THREE.LineLoop | null;
  selected: THREE.LineLoop;
  label: THREE.Sprite | null;
  size: number;
}

function setOpacity(material: THREE.Material, opacity: number): void {
  material.transparent = true;
  material.opacity = opacity;
  material.depthWrite = opacity > 0.5;
}

export const GraphCanvas = forwardRef<CanvasHandle, GraphCanvasProps>(function GraphCanvas(props, ref): ReactElement {
  const host = useRef<HTMLDivElement>(null);
  const graphRef = useRef<ForceGraph3DInstance | null>(null);
  const themeRef = useRef<Theme | null>(null);
  const simNodes = useRef(new Map<string, SimNode>());
  const nodeParts = useRef(new Map<string, NodeParts>());
  const linkLines = useRef(new Map<string, THREE.Line>());
  const planesRef = useRef<THREE.Group | null>(null);
  const applied = useRef<{ mode: Display["mode"] | null; spread: number | null; pins: string | null }>({
    mode: null,
    spread: null,
    pins: null,
  });
  const pointer = useRef<{ x: number; y: number } | null>(null);
  const latest = useRef(props);
  /** Fit once the simulation settles: on load, on request, and after a layout or spread change. */
  const fitOnStop = useRef(true);
  latest.current = props;

  const [ready, setReady] = useState(false);

  // Create the renderer once. The library touches `window` when it loads, so it loads here and not at import.
  useEffect(() => {
    const element = host.current;
    if (!element) return undefined;
    let cancelled = false;
    let teardown: (() => void) | undefined;
    import("3d-force-graph").then(
      ({ default: ForceGraph3D }) => {
        if (cancelled) return;
        try {
          teardown = start(element, new ForceGraph3D(element, { controlType: "orbit" }));
          setReady(true);
        } catch (error) {
          latest.current.onUnavailable(error instanceof Error ? error.message : String(error));
        }
      },
      (error: unknown) => {
        if (!cancelled) latest.current.onUnavailable(error instanceof Error ? error.message : String(error));
      },
    );
    return () => {
      cancelled = true;
      teardown?.();
    };
  }, []);

  function start(element: HTMLDivElement, graph: ForceGraph3DInstance): () => void {
    const theme = readTheme(element);
    themeRef.current = theme;
    graphRef.current = graph;
    graph
      .backgroundColor(theme.background)
      .showNavInfo(false)
      .nodeLabel(() => "")
      .enableNodeDrag(false)
      .cooldownTicks(200)
      .onNodeClick((node) => latest.current.onSelect(String(node.id)))
      .onBackgroundClick(() => latest.current.onSelect(null))
      .onNodeHover((node) => latest.current.onHover(node ? String(node.id) : null, node ? pointer.current : null));

    const size = () => {
      graph.width(element.clientWidth).height(element.clientHeight);
    };
    size();
    const observer = typeof ResizeObserver === "function" ? new ResizeObserver(size) : null;
    observer?.observe(element);
    const move = (event: PointerEvent) => {
      const box = element.getBoundingClientRect();
      pointer.current = { x: event.clientX - box.left, y: event.clientY - box.top };
    };
    element.addEventListener("pointermove", move);
    fitOnStop.current = true;
    graph.onEngineStop(() => {
      if (!fitOnStop.current) return;
      fitOnStop.current = false;
      graph.zoomToFit(TRANSITION_MS, 40);
    });
    return () => {
      observer?.disconnect();
      element.removeEventListener("pointermove", move);
      graph._destructor();
      graphRef.current = null;
      if (planesRef.current) disposeGroup(planesRef.current);
      planesRef.current = null;
      applied.current = { mode: null, spread: null, pins: null };
      nodeParts.current.clear();
      linkLines.current.clear();
    };
  }

  // Load the visible graph. Nodes keep their position when they stay visible.
  useEffect(() => {
    const graph = graphRef.current;
    const theme = themeRef.current;
    if (!graph || !theme) return;
    const degree = degrees(props.graph.edges);
    const cache = simNodes.current;
    const keep = new Set(props.graph.nodes.map((node) => node.id));
    for (const id of cache.keys()) if (!keep.has(id)) cache.delete(id);
    const nodes = props.graph.nodes.map((node) => {
      const existing = cache.get(node.id);
      if (existing) {
        existing.data = node;
        return existing;
      }
      const created: SimNode = { id: node.id, data: node };
      cache.set(node.id, created);
      return created;
    });
    pinToPlanes(nodes, latest.current.display);
    const links: SimLink[] = props.graph.edges.map((edge) => ({
      id: edge.id,
      source: edge.from,
      target: edge.to,
      data: edge,
    }));

    nodeParts.current.clear();
    linkLines.current.clear();
    graph
      .nodeThreeObject((raw) => {
        const node = raw as SimNode;
        const look = nodeAppearance(node.data, {
          degree: degree.get(node.id) ?? 0,
          color: colorOf(theme, latest.current.display.colors.get(node.id)),
          emphasis: latest.current.emphasis,
        });
        const group = new THREE.Group();
        const mesh = new THREE.Mesh(shapeGeometry(look), new THREE.MeshLambertMaterial({ color: look.color }));
        setOpacity(mesh.material, look.opacity);
        group.add(mesh);
        let outline: THREE.LineLoop | null = null;
        if (look.outline === "dashed") {
          outline = ring(
            look.size * 1.9,
            new THREE.LineDashedMaterial({ color: look.color, dashSize: 1.6, gapSize: 1.2 }),
          );
          group.add(outline);
        }
        const selected = ring(look.size * 2.4, new THREE.LineBasicMaterial({ color: theme.highlight }));
        selected.visible = node.id === latest.current.selectedId;
        group.add(selected);
        const parts: NodeParts = { mesh, outline, selected, label: null, size: look.size };
        nodeParts.current.set(node.id, parts);
        showLabel(group, parts, node.data, latest.current.display.labels.has(node.id));
        return group;
      })
      .linkThreeObject((raw) => {
        const link = raw as SimLink;
        const look = edgeAppearance(link.data, latest.current.emphasis);
        const geometry = new THREE.BufferGeometry();
        geometry.setAttribute("position", new THREE.BufferAttribute(new Float32Array(6), 3));
        const material = look.dashed
          ? new THREE.LineDashedMaterial({ color: theme.edge, dashSize: 3, gapSize: 2 })
          : new THREE.LineBasicMaterial({ color: theme.edge });
        material.color.set(look.highlighted ? theme.highlight : theme.edge);
        setOpacity(material, look.opacity);
        const line = new THREE.Line(geometry, material);
        linkLines.current.set(link.id, line);
        return line;
      })
      .linkPositionUpdate((object, { start, end }) => {
        const line = object as THREE.Line;
        const position = line.geometry.getAttribute("position") as THREE.BufferAttribute;
        position.setXYZ(0, start.x, start.y, start.z);
        position.setXYZ(1, end.x, end.y, end.z);
        position.needsUpdate = true;
        line.geometry.computeBoundingSphere();
        line.computeLineDistances();
        return true;
      })
      .graphData({ nodes, links });
  }, [props.graph, ready]);

  function applyEmphasis(): void {
    const theme = themeRef.current;
    if (!theme) return;
    const { emphasis, selectedId, graph } = latest.current;
    for (const node of graph.nodes) {
      const parts = nodeParts.current.get(node.id);
      if (!parts) continue;
      const opacity = emphasis !== null && !emphasis.nodes.has(node.id) ? DIMMED_NODE_OPACITY : NODE_OPACITY;
      setOpacity(parts.mesh.material, opacity);
      if (parts.outline) setOpacity(parts.outline.material as THREE.Material, opacity);
      parts.selected.visible = node.id === selectedId;
    }
    for (const edge of graph.edges) {
      const line = linkLines.current.get(edge.id);
      if (!line) continue;
      const look = edgeAppearance(edge, emphasis);
      const material = line.material as THREE.LineBasicMaterial;
      material.color.set(look.highlighted ? theme.highlight : theme.edge);
      setOpacity(material, look.opacity);
    }
  }

  useEffect(applyEmphasis, [props.emphasis, props.selectedId, ready]);

  function showLabel(group: THREE.Object3D, parts: NodeParts, node: ExplorerNode, on: boolean): void {
    const theme = themeRef.current;
    if (!on) {
      if (parts.label) parts.label.visible = false;
      return;
    }
    if (!parts.label && theme) {
      parts.label = labelSprite(node.title, theme.foreground, theme.font);
      parts.label.position.y = -(parts.size * 1.6 + 4);
      group.add(parts.label);
    }
    if (parts.label) parts.label.visible = true;
  }

  // Colors and labels (AC-054.5, AC-054.6).
  useEffect(() => {
    const theme = themeRef.current;
    if (!theme) return;
    const { display, graph } = latest.current;
    for (const node of graph.nodes) {
      const parts = nodeParts.current.get(node.id);
      if (!parts) continue;
      const color = colorOf(theme, display.colors.get(node.id));
      parts.mesh.material.color.set(color);
      if (parts.outline) (parts.outline.material as THREE.LineBasicMaterial).color.set(color);
      const group = parts.mesh.parent;
      if (group) showLabel(group, parts, node, display.labels.has(node.id));
    }
  }, [props.display.colors, props.display.labels, ready]);

  // A theme change recolors the scene in place (AC-062.9). Labels are drawn into textures, so they are drawn again.
  const themeVersion = useThemeVersion();
  useEffect(() => {
    const element = host.current;
    const graph = graphRef.current;
    if (!element || !graph || !themeRef.current) return;
    const theme = readTheme(element);
    themeRef.current = theme;
    graph.backgroundColor(theme.background);
    const { display, graph: visible } = latest.current;
    for (const node of visible.nodes) {
      const parts = nodeParts.current.get(node.id);
      if (!parts) continue;
      const color = colorOf(theme, display.colors.get(node.id));
      parts.mesh.material.color.set(color);
      if (parts.outline) (parts.outline.material as THREE.LineBasicMaterial).color.set(color);
      (parts.selected.material as THREE.LineBasicMaterial).color.set(theme.highlight);
      if (parts.label) {
        parts.label.removeFromParent();
        parts.label.material.map?.dispose();
        parts.label.material.dispose();
        parts.label = null;
      }
      const group = parts.mesh.parent;
      if (group) showLabel(group, parts, node, display.labels.has(node.id));
    }
    applyEmphasis();
  }, [themeVersion]);

  // Layout: dimensions and drag (AC-054.3), domain planes (AC-054.1, AC-054.2) and spread.
  const pinKey = props.display.planes.map((plane) => `${plane.domain}:${plane.y}`).join("|");
  useEffect(() => {
    const graph = graphRef.current;
    const theme = themeRef.current;
    if (!graph || !theme) return;
    const { mode, spread, planes } = latest.current.display;
    const last = applied.current;
    let reheat = false;

    if (last.mode !== mode) {
      const flat = mode === "flat";
      setDragMode(graph.controls(), flat);
      if (last.mode === "flat") {
        // Leaving 2D: give every node some depth again so the 3D forces can spread them.
        for (const node of simNodes.current.values()) node.z = (Math.random() - 0.5) * 40;
      }
      graph.numDimensions(flat ? 2 : 3);
      if (flat) {
        const at = graph.cameraPosition() as { x: number; y: number; z: number };
        const distance = Math.max(200, Math.hypot(at.x, at.y, at.z));
        graph.cameraPosition({ x: 0, y: 0, z: distance }, { x: 0, y: 0, z: 0 }, TRANSITION_MS);
      }
      reheat = last.mode !== null;
      last.mode = mode;
    }

    if (last.spread !== spread) {
      const link = graph.d3Force("link") as { distance?: (value: number) => unknown } | undefined;
      link?.distance?.(LINK_DISTANCE * spread);
      const charge = graph.d3Force("charge") as { strength?: (value: number) => unknown } | undefined;
      charge?.strength?.(CHARGE * spread);
      reheat = reheat || last.spread !== null;
      last.spread = spread;
    }

    if (last.pins !== pinKey) {
      pinToPlanes([...simNodes.current.values()], latest.current.display);
      reheat = reheat || last.pins !== null;
      last.pins = pinKey;
    }

    const scene = graph.scene();
    if (planesRef.current) {
      scene.remove(planesRef.current);
      disposeGroup(planesRef.current);
      planesRef.current = null;
    }
    if (planes.length > 0) {
      planesRef.current = planeGroup(planes, {
        half: planeHalfSize(simNodes.current.size, spread),
        color: (plane) => colorOf(theme, plane.color),
        font: theme.font,
      });
      scene.add(planesRef.current);
    }

    if (reheat) {
      fitOnStop.current = true;
      graph.d3ReheatSimulation();
    }
  }, [props.display.mode, props.display.spread, pinKey, props.graph, ready]);

  useImperativeHandle(
    ref,
    () => {
      function view(): { camera: Vec3; target: Vec3 } | null {
        const graph = graphRef.current;
        if (!graph) return null;
        const at = graph.cameraPosition() as Vec3 & { lookAt?: Vec3 };
        return { camera: { x: at.x, y: at.y, z: at.z }, target: at.lookAt ?? { x: 0, y: 0, z: 0 } };
      }
      return {
        rotate(direction) {
          if (latest.current.display.mode === "flat") return;
          const current = view();
          if (!current) return;
          graphRef.current?.cameraPosition(orbit(current.camera, current.target, direction * ROTATE_STEP), current.target, TRANSITION_MS);
        },
        zoom(direction) {
          const current = view();
          if (!current) return;
          const factor = direction > 0 ? ZOOM_STEP : 1 / ZOOM_STEP;
          graphRef.current?.cameraPosition(zoom(current.camera, current.target, factor), current.target, TRANSITION_MS);
        },
        pan(right, up) {
          const current = view();
          if (!current) return;
          const next = pan(current.camera, current.target, right * PAN_STEP, up * PAN_STEP);
          graphRef.current?.cameraPosition(next.camera, next.target, TRANSITION_MS);
        },
        fit() {
          graphRef.current?.zoomToFit(TRANSITION_MS, 40);
        },
        fitWhenSettled() {
          fitOnStop.current = true;
          graphRef.current?.zoomToFit(TRANSITION_MS, 40);
        },
        setAutoOrbit(on) {
          if (on && latest.current.display.mode === "flat") return;
          const controls = graphRef.current?.controls() as { autoRotate?: boolean; autoRotateSpeed?: number } | undefined;
          if (!controls) return;
          controls.autoRotate = on;
          controls.autoRotateSpeed = 0.6;
        },
      };
    },
    [],
  );

  return <div ref={host} className="graph-canvas" data-testid="graph-canvas" />;
});

function colorOf(theme: Theme, token: ColorToken | undefined): string {
  return tokenColor(token ?? "muted", theme.palette, theme.edge);
}

/** In domain layers every node sits on its domain's plane; the other layouts free them again. */
function pinToPlanes(nodes: readonly SimNode[], display: Display): void {
  const heights = new Map(display.planes.map((plane) => [plane.domain, plane.y]));
  for (const node of nodes) {
    const y = display.mode === "layers" ? heights.get(node.data.domain) : undefined;
    if (y === undefined) {
      delete node.fy;
    } else {
      node.fy = y;
      node.y = y;
    }
  }
}
