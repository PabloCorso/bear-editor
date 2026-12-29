import { useEffect, useMemo, useRef, useState } from "react";
import { useLgrAssets } from "~/components/use-lgr-assets";
import {
  createWorldSceneRenderer,
  type WorldSceneRenderer,
} from "~/editor/render/world-scene-renderer";
import { getCachedPolygonDerivedData } from "~/editor/render/world-derived-data-cache";
import { compareEditorDrawItems } from "~/editor/render/picture-layering";
import { defaultLevelVisibility } from "~/editor/level-visibility";
import type {
  WorldRenderDrawItem,
  WorldRenderOverlayItem,
  WorldRenderPolygonItem,
} from "~/editor/render/world-scene";
import { Button } from "~/components/ui/button";
import {
  compatible,
  connectedSection,
  endpoint,
  getBlock,
  instanceBounds,
  midpoint,
  normal,
  occupied,
  transformPoint,
  transformVector,
  add,
  scale,
  sub,
} from "./assembly";
import { transformGeometry } from "./compile";
import {
  blockBounds,
  matches,
  type BearTemplate,
  type BlockInstance,
  type Point,
  type TemplateBlock,
} from "./document";

type Entry = { block: TemplateBlock; instance: BlockInstance };
type Props = {
  template: BearTemplate;
  assembly: boolean;
  selected: string | null;
  onSelect: (id: string | null) => void;
  onMove: (id: string, delta: Point, snap: number) => void;
  onDrop: (blockId: string, position: Point) => void;
  onPoint?: (point: Point) => void;
};
export function TemplateCanvas({
  template,
  assembly,
  selected,
  onSelect,
  onMove,
  onDrop,
  onPoint,
}: Props) {
  const host = useRef<HTMLDivElement>(null);
  const canvas = useRef<HTMLCanvasElement>(null);
  const renderer = useRef<WorldSceneRenderer>();
  const { lgr, isLoaded } = useLgrAssets();
  const [size, setSize] = useState({ width: 1, height: 1 });
  const [baseCamera, setCamera] = useState({
    center: { x: 15, y: 8 },
    zoom: 12,
  });
  const [drag, setDrag] = useState<{
    id: string | null;
    start: Point;
    current: Point;
    pointer: number;
  }>();
  const camera = useMemo(
    () =>
      drag && !drag.id
        ? {
            ...baseCamera,
            center: sub(
              baseCamera.center,
              scale(sub(drag.current, drag.start), 1 / baseCamera.zoom),
            ),
          }
        : baseCamera,
    [baseCamera, drag],
  );
  const entries = useMemo<Entry[]>(
    () =>
      assembly
        ? template.composition.instances.map((instance) => ({
            instance,
            block: getBlock(template, instance),
          }))
        : template.blocks.map((block) => ({
            block,
            instance: {
              id: block.id,
              blockId: block.id,
              position: block.position,
              rotation: 0,
              mirrored: false,
              values: {},
            },
          })),
    [assembly, template],
  );
  useEffect(() => {
    if (!canvas.current || !host.current) return;
    const r = createWorldSceneRenderer({
      canvas: canvas.current,
      lgrAssets: null,
    });
    renderer.current = r;
    const observer = new ResizeObserver(([entry]) =>
      setSize({
        width: Math.max(1, entry.contentRect.width),
        height: Math.max(1, entry.contentRect.height),
      }),
    );
    observer.observe(host.current);
    return () => {
      observer.disconnect();
      r.destroy();
      renderer.current = undefined;
    };
  }, []);
  useEffect(() => {
    renderer.current?.setLgrAssets(lgr);
  }, [lgr, isLoaded]);
  useEffect(() => {
    renderer.current?.resize({
      ...size,
      devicePixelRatio: window.devicePixelRatio,
    });
  }, [size]);
  const project = (p: Point) => ({
    x: (p.x - camera.center.x) * camera.zoom + size.width / 2,
    y: (p.y - camera.center.y) * camera.zoom + size.height / 2,
  });
  const world = (p: Point) => ({
    x: (p.x - size.width / 2) / camera.zoom + camera.center.x,
    y: (p.y - size.height / 2) / camera.zoom + camera.center.y,
  });
  const visualEntries = useMemo(() => {
    const moving = drag?.id
      ? assembly
        ? connectedSection(template.composition, drag.id)
        : new Set([drag.id])
      : new Set<string>();
    return entries.map(({ block, instance }) => ({
      block,
      instance:
        drag && moving.has(instance.id)
          ? {
              ...instance,
              position: add(
                instance.position,
                scale(sub(drag.current, drag.start), 1 / camera.zoom),
              ),
            }
          : instance,
    }));
  }, [entries, drag, camera.zoom, assembly, template.composition]);
  const sceneGeometry = useMemo(
    () =>
      visualEntries.map(({ block, instance }) => {
        const values = { ...template.variables, ...instance.values };
        const geometry = [
          block.geometry,
          ...block.conditional
            .filter((c) => matches(c.condition, values))
            .map((c) => c.geometry),
        ].map((g) => transformGeometry(g, instance));
        return { block, instance, geometry, values };
      }),
    [visualEntries, template.variables],
  );
  useEffect(() => {
    const r = renderer.current;
    if (!r) return;
    const polygons: WorldRenderPolygonItem[] = [],
      drawItems: WorldRenderDrawItem[] = [],
      overlays: WorldRenderOverlayItem[] = [];
    for (const { block, instance, geometry } of sceneGeometry) {
      for (const g of geometry) {
        for (const p of g.polygons)
          polygons.push({
            vertices: p.vertices,
            isGrass: p.grass,
            grassEdgeIndices: getCachedPolygonDerivedData(p).grassEdgeIndices,
          });
        for (const p of g.pictures) drawItems.push({ ...p, type: "picture" });
        for (const a of g.apples)
          drawItems.push({
            ...a,
            type: "object",
            objectKind: "apple",
            clip: 0,
            distance: 500,
          });
        for (const position of g.killers)
          drawItems.push({
            position,
            type: "object",
            objectKind: "killer",
            clip: 0,
            distance: 500,
          });
        for (const position of g.flowers)
          drawItems.push({
            position,
            type: "object",
            objectKind: "flower",
            clip: 0,
            distance: 500,
          });
        if (g.start)
          drawItems.push({
            position: g.start,
            type: "start",
            clip: 0,
            distance: 500,
          });
      }
      const b = blockBounds(block);
      const corners = [
        { x: b.minX, y: b.minY },
        { x: b.maxX, y: b.minY },
        { x: b.maxX, y: b.maxY },
        { x: b.minX, y: b.maxY },
      ].map((p) => transformPoint(p, instance));
      overlays.push({
        type: "polyline",
        points: corners,
        closed: true,
        color: selected === instance.id ? "#c4b5fd" : "#9487b2",
        width: selected === instance.id ? 2 : 1,
      });
      const selectedInstance = entries.find((e) => e.instance.id === selected);
      for (const c of block.connections) {
        const edge = c.edge.map((p) => transformPoint(p, instance)) as [
          Point,
          Point,
        ];
        const mid = midpoint(edge);
        const used =
          assembly &&
          occupied(template.composition, {
            instanceId: instance.id,
            connectionId: c.id,
          });
        const canConnect =
          assembly &&
          selectedInstance &&
          selected !== instance.id &&
          !used &&
          selectedInstance.block.connections.some(
            (other) =>
              !occupied(template.composition, {
                instanceId: selected!,
                connectionId: other.id,
              }) && compatible(template, c, other),
          );
        const color = used
          ? "#e9d5ff"
          : canConnect
            ? "#facc15"
            : c.direction === "input"
              ? "#5eead4"
              : c.direction === "output"
                ? "#fda4af"
                : "#c4b5fd";
        overlays.push(
          { type: "line", from: edge[0], to: edge[1], color, width: 4 },
          {
            type: "line",
            from: mid,
            to: add(
              mid,
              scale(transformVector(normal(c), instance), 20 / camera.zoom),
            ),
            color,
            width: 2,
          },
        );
        for (const p of edge)
          overlays.push({
            type: "circle",
            center: p,
            radius: 4 / camera.zoom,
            fillColor: color,
          });
      }
    }
    if (assembly)
      for (const link of template.composition.connections) {
        const a = endpoint(template, template.composition, link.from),
          b = endpoint(template, template.composition, link.to);
        if (a && b)
          overlays.push({
            type: "line",
            from: transformPoint(midpoint(a.connection.edge), a.instance),
            to: transformPoint(midpoint(b.connection.edge), b.instance),
            color: "#c4b5fd",
            width: 3,
          });
      }
    const halfW = size.width / (2 * camera.zoom),
      halfH = size.height / (2 * camera.zoom);

    r.render({
      clearColor: "#1a1a2e",
      ground: template.settings.ground,
      sky: template.settings.sky,
      animateSprites: false,
      viewport: {
        ...size,
        center: camera.center,
        zoom: camera.zoom,
        rect: {
          minX: camera.center.x - halfW,
          maxX: camera.center.x + halfW,
          minY: camera.center.y - halfH,
          maxY: camera.center.y + halfH,
        },
      },
      visibility: { ...defaultLevelVisibility },
      polygons,
      drawItems: drawItems.sort(compareEditorDrawItems),
      overlays,
    });
  }, [
    sceneGeometry,
    selected,
    entries,
    assembly,
    template.composition,
    template.settings,
    size,
    camera,
    isLoaded,
    lgr,
    template,
  ]);
  function local(clientX: number, clientY: number) {
    const r = host.current!.getBoundingClientRect();
    return { x: clientX - r.left, y: clientY - r.top };
  }
  function fit() {
    if (!entries.length) return;
    const b = entries.map(({ block, instance }) =>
      instanceBounds(block, instance),
    );
    const minX = Math.min(...b.map((b) => b.minX)),
      maxX = Math.max(...b.map((b) => b.maxX)),
      minY = Math.min(...b.map((b) => b.minY)),
      maxY = Math.max(...b.map((b) => b.maxY));
    setCamera({
      center: { x: (minX + maxX) / 2, y: (minY + maxY) / 2 },
      zoom: Math.max(
        0.2,
        Math.min(
          60,
          (size.width - 60) / Math.max(1, maxX - minX),
          (size.height - 60) / Math.max(1, maxY - minY),
        ),
      ),
    });
  }
  return (
    <div
      ref={host}
      className="relative min-h-44 flex-1 touch-none overflow-hidden bg-[#1a1a2e]"
      onWheel={(e) =>
        setCamera((c) => ({
          ...c,
          zoom: Math.max(
            0.2,
            Math.min(100, c.zoom * Math.exp(-e.deltaY * 0.0015)),
          ),
        }))
      }
      onPointerDown={(e) => {
        if (e.button !== 0 && e.button !== 1) return;
        const p = local(e.clientX, e.clientY),
          w = world(p);
        if (onPoint && e.button === 0) {
          onPoint(w);
          return;
        }
        const hit =
          e.button === 0 &&
          [...entries].reverse().find(({ block, instance }) => {
            const b = instanceBounds(block, instance);
            return (
              w.x >= b.minX && w.x <= b.maxX && w.y >= b.minY && w.y <= b.maxY
            );
          });
        const id = hit ? hit.instance.id : null;
        if (id) onSelect(id);
        else if (e.button === 0) onSelect(null);
        e.currentTarget.setPointerCapture(e.pointerId);
        setDrag({ id, start: p, current: p, pointer: e.pointerId });
      }}
      onPointerMove={(e) => {
        if (drag?.pointer === e.pointerId)
          setDrag({ ...drag, current: local(e.clientX, e.clientY) });
      }}
      onPointerCancel={() => setDrag(undefined)}
      onPointerUp={(e) => {
        if (!drag || drag.pointer !== e.pointerId) return;
        const delta = scale(
          sub(local(e.clientX, e.clientY), drag.start),
          1 / camera.zoom,
        );
        if (drag.id) {
          if (Math.hypot(delta.x, delta.y) > 0.001)
            onMove(drag.id, delta, 18 / camera.zoom);
        } else setCamera((c) => ({ ...c, center: sub(c.center, delta) }));
        setDrag(undefined);
      }}
      onDragOver={(e) => e.preventDefault()}
      onDrop={(e) => {
        e.preventDefault();
        const blockId = e.dataTransfer.getData("text/bear-block");
        if (blockId) onDrop(blockId, world(local(e.clientX, e.clientY)));
      }}
    >
      <canvas ref={canvas} className="absolute inset-0 h-full w-full" />
      <div className="pointer-events-none absolute inset-0">
        {visualEntries.map(({ block, instance }) => {
          const b = instanceBounds(block, instance),
            p = project({ x: b.minX, y: b.minY });
          return (
            <div
              key={instance.id}
              className="absolute max-w-44 truncate rounded bg-screen/90 px-1.5 text-xs text-violet-200"
              style={{ left: p.x, top: p.y - 19 }}
            >
              {block.name}
            </div>
          );
        })}
        {sceneGeometry.flatMap(({ block, instance, values }) =>
          block.text.map((t) => {
            const p = project(transformPoint(t.position, instance));
            return (
              <div
                key={instance.id + t.id}
                className="absolute overflow-hidden text-violet-200"
                style={{
                  left: p.x,
                  top: p.y,
                  width: t.width * camera.zoom,
                  height: t.height * camera.zoom,
                  fontSize: (t.size / 48) * camera.zoom,
                  textAlign: t.align,
                }}
              >
                {t.variable ? (values[t.variable] ?? t.text) : t.text}
              </div>
            );
          }),
        )}
      </div>
      <div
        onPointerDown={(e) => e.stopPropagation()}
        className="absolute right-2 bottom-2 flex rounded-lg bg-screen p-1"
      >
        <Button
          size="sm"
          onClick={() =>
            setCamera((c) => ({ ...c, zoom: Math.max(0.2, c.zoom / 1.3) }))
          }
        >
          −
        </Button>
        <Button size="sm" onClick={fit}>
          Fit
        </Button>
        <Button
          size="sm"
          onClick={() =>
            setCamera((c) => ({ ...c, zoom: Math.min(100, c.zoom * 1.3) }))
          }
        >
          +
        </Button>
      </div>
    </div>
  );
}
