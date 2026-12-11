/**
 * The thin wrapper around `3d-force-graph` (07 · Q15 default). Everything else in the explorer is
 * plain React and pure functions; tests replace this module because jsdom has no WebGL.
 */
import type { ForceGraph3DInstance } from "3d-force-graph";
import { forwardRef, useEffect, useImperativeHandle, useRef, useState, type ReactElement } from "react";
import * as THREE from "three";
import { degrees, type ExplorerEdge, type ExplorerGraph, type ExplorerNode } from "../graph.ts";
import type { Emphasis } from "../highlight/emphasis.ts";
import {
  CHART_COLOR_VARS,
  cssColor,
  DIMMED_NODE_OPACITY,
  domainColor,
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
  onSelect(id: string | null): void;
  onHover(id: string | null, point: { x: number; y: number } | null): void;
  /** Called when WebGL cannot start. */
  onUnavailable(reason: string): void;
}

type SimNode = { id: string; data: ExplorerNode; x?: number; y?: number; z?: number };
type SimLink = { id: string; source: string | SimNode; target: string | SimNode; data: ExplorerEdge };

interface Theme {
  palette: string[];
  highlight: string;
  edge: string;
  background: string;
}

const TRANSITION_MS = 350;

function readTheme(element: HTMLElement): Theme {
  const style = getComputedStyle(element);
  const read = (name: string, fallback: string) => cssColor(style.getPropertyValue(name)) ?? fallback;
  return {
    palette: CHART_COLOR_VARS.map(([name, fallback]) => read(name, fallback)),
    highlight: read("--cai-highlight", read("--vscode-focusBorder", "#0078d4")),
    edge: read("--vscode-descriptionForeground", "#9d9d9d"),
    background: read("--vscode-editor-background", "#1e1e1e"),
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
  const pointer = useRef<{ x: number; y: number } | null>(null);
  const latest = useRef(props);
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
      nodeParts.current.clear();
      linkLines.current.clear();
    };
  }

  // Load the visible graph. Nodes keep their position when they stay visible.
  useEffect(() => {
    const graph = graphRef.current;
    const theme = themeRef.current;
    if (!graph || !theme) return;
    const domainIndex = new Map(props.graph.domains.map((domain, index) => [domain.id, index]));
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
          color: node.data.layer === "working" ? theme.edge : domainColor(domainIndex.get(node.data.domain) ?? 0, theme.palette),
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
        nodeParts.current.set(node.id, { mesh, outline, selected });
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
