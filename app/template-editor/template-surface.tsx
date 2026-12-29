import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import equal from "fast-deep-equal";
import { BoundingBoxIcon } from "@phosphor-icons/react/dist/ssr";
import { EditorWorkspace } from "~/editor/app-shell";
import type { EditorWorkspaceOptions } from "~/editor/edit-mode/engine/editor-engine";
import type { InitialDocument } from "~/editor/edit-mode/editor-view";
import { DefaultLevelPresetProvider } from "~/editor/edit-mode/default-level-preset";
import {
  EditorProvider,
  useEditor,
  useEditorStore,
} from "~/editor/use-editor-store";
import { getLevelSnapshot } from "~/editor/editor-store";
import { Tool } from "~/editor/edit-mode/tools/tool-interface";
import { HandTool } from "~/editor/edit-mode/tools/hand-tool";
import type { EventContext } from "~/editor/helpers/event-handler";
import { ControlToolbar } from "~/editor/edit-mode/toolbars/control-toolbar";
import { ToolControlButton } from "~/editor/edit-mode/toolbars/tool";
import { buildEditorWorldScene } from "~/editor/edit-mode/scene/editor-scene-builder";
import type { EditorWorldScene } from "~/editor/edit-mode/scene/editor-scene";
import type { EditorState } from "~/editor/editor-state";
import { compareEditorDrawItems } from "~/editor/render/picture-layering";
import { worldToScreen } from "~/editor/helpers/coordinate-helpers";
import type { WorldRenderOverlayItem } from "~/editor/render/world-scene";
import type { EditorLevel } from "~/editor/elma-types";
import {
  add,
  compatible,
  connectedSection,
  getBlock,
  instanceBounds,
  midpoint,
  normal,
  occupied,
  scale,
  sub,
  transformPoint,
  transformVector,
} from "./assembly";
import { transformGeometry } from "./compile";
import {
  blockBounds,
  emptyGeometry,
  matches,
  type BearTemplate,
  type BlockGeometry,
  type BlockInstance,
  type Point,
  type TemplateBlock,
} from "./document";

export const LAYOUT_TOOL = "template-layout";

type Entry = {
  block: TemplateBlock;
  instance: BlockInstance;
  geometry: BlockGeometry[];
};
type Props = {
  template: BearTemplate;
  assembly: boolean;
  selected: string | null;
  header: React.ReactNode;
  auxiliaryTools?: React.ReactNode;
  history: {
    undo: () => void;
    redo: () => void;
    canUndo: boolean;
    canRedo: boolean;
  };
  onSelect: (id: string | null) => void;
  onMove: (id: string, delta: Point, snap: number) => void;
  onPoint?: (position: Point) => void;
  pointAnchor?: Point;
  onCancelPoint: () => void;
  onEdit: (geometry: BlockGeometry, settings: BearTemplate["settings"]) => void;
  onPlay: () => void;
  onDrop: (blockId: string, position: Point) => void;
};

function toEntries(template: BearTemplate, assembly: boolean): Entry[] {
  const instances: BlockInstance[] = assembly
    ? template.composition.instances
    : template.blocks.map((b) => ({
        id: b.id,
        blockId: b.id,
        position: b.position,
        rotation: 0,
        mirrored: false,
        values: {},
      }));
  return instances.map((instance) => {
    const block = getBlock(template, instance);
    const values = { ...template.variables, ...instance.values };
    return {
      instance,
      block,
      geometry: [
        block.geometry,
        ...block.conditional
          .filter((c) => matches(c.condition, values))
          .map((c) => c.geometry),
      ].map((g) => transformGeometry(g, instance)),
    };
  });
}
function projectLevel(template: BearTemplate, entry?: Entry): EditorLevel {
  const geometry = entry?.geometry[0] ?? emptyGeometry();
  const b = entry && instanceBounds(entry.block, entry.instance);
  return {
    top10: undefined,
    ...template.settings,
    levelName: entry?.block.name ?? template.name,
    ...geometry,
    start:
      geometry.start ?? (b ? { x: b.minX + 2, y: b.maxY - 2 } : { x: 0, y: 0 }),
  };
}
function documentFor(level: EditorLevel): InitialDocument {
  return {
    status: "done",
    document: {
      level,
      origin: {
        kind: "workspace",
        label: level.levelName,
        canOverwrite: false,
      },
      displayName: level.levelName,
    },
  };
}
function localControls({ children }: { children: React.ReactNode }) {
  return <>{children}</>;
}

export function TemplateSurface(props: Props) {
  return (
    <DefaultLevelPresetProvider>
      <EditorProvider initialToolId={LAYOUT_TOOL}>
        <Surface {...props} />
      </EditorProvider>
    </DefaultLevelPresetProvider>
  );
}

function Surface(props: Props) {
  const store = useEditorStore();
  const entries = useMemo(
    () => toEntries(props.template, props.assembly),
    [props.template, props.assembly],
  );
  const active = props.assembly
    ? undefined
    : entries.find((e) => e.instance.id === props.selected);
  const projected = useMemo(
    () => projectLevel(props.template, active),
    [props.template, active],
  );
  const [initialDocument] = useState(() => documentFor(projected));
  const [ready, setReady] = useState(false);
  const projection = useRef(projected);
  const latest = useRef({ props, entries, active });
  latest.current = { props, entries, active };
  const drag = useRef<{ id: string; start: Point; delta: Point } | undefined>();
  const [labelsRevision, setLabelsRevision] = useState(0);
  const requestRedraw = useCallback(() => store.setState({}), [store]); // editor subscribes to its scoped store
  const options = useMemo<EditorWorkspaceOptions>(() => {
    const LayoutTool = createLayoutTool(
      latest,
      drag,
      store,
      requestRedraw,
      setLabelsRevision,
    );
    return {
      initialToolId: LAYOUT_TOOL,
      customizeTools: (tools) =>
        latest.current.props.assembly
          ? [HandTool, LayoutTool]
          : [...tools, LayoutTool],
      onPlayRequest: () => latest.current.props.onPlay(),
      history: {
        undo: () => latest.current.props.history.undo(),
        redo: () => latest.current.props.history.redo(),
      },
      fitPoints: () =>
        latest.current.entries.flatMap((e) => {
          const b = instanceBounds(e.block, e.instance);
          return [
            { x: b.minX, y: b.minY },
            { x: b.maxX, y: b.maxY },
          ];
        }),
      decorateScene: (scene, state) =>
        decorate(scene, state, latest.current, drag.current),
    };
  }, [store, requestRedraw]);

  const onReady = useCallback(() => setReady(true), []);
  // The editor store is only a projection of the currently editable block.
  // Other definitions never enter its editable geometry or selection.
  useEffect(() => {
    if (!ready) return;
    const old = projection.current;
    if (!equal(old, projected)) {
      projection.current = projected;
      store
        .getState()
        .actions.replaceDocument(documentFor(projected).document!);
    }
    requestRedraw();
  }, [projected, ready, store, entries, props.pointAnchor, requestRedraw]);
  const pickingPoint = !!props.onPoint;
  useEffect(() => {
    if (!ready || !pickingPoint) return;
    store.getState().actions.activateTool(LAYOUT_TOOL);
  }, [ready, pickingPoint, store]);
  useEffect(() => {
    if (!ready) return;
    let queued = false,
      disposed = false;
    const sync = () => {
      if (queued || disposed) return;
      queued = true;
      queueMicrotask(() => {
        queued = false;
        if (disposed || store.history.state.getState().active) return;
        const snapshot = getLevelSnapshot(store.getState());
        if (equal(snapshot, projection.current)) return;
        const { props, active } = latest.current;
        const previous = projection.current;
        projection.current = snapshot;
        const { polygons, apples, killers, flowers, pictures, start } =
          snapshot;
        const geometry = {
          polygons,
          apples,
          killers,
          flowers,
          pictures,
          start:
            active?.block.geometry.start || !equal(start, previous.start)
              ? start
              : undefined,
        };
        const origin = active?.block.position ?? { x: 0, y: 0 };
        const local = transformGeometry(geometry, {
          id: "projection",
          blockId: "",
          position: scale(origin, -1),
          rotation: 0,
          mirrored: false,
          values: {},
        });
        props.onEdit(local, {
          ground: snapshot.ground,
          sky: snapshot.sky,
          lgr: snapshot.lgr,
        });
      });
    };
    const unsub = store.history.state.subscribe(sync);
    return () => {
      disposed = true;
      unsub();
    };
  }, [ready, props.assembly, store]);

  const toolbar = (
    <ControlToolbar
      renderTool={(tool) =>
        tool.id === LAYOUT_TOOL ? (
          <ToolControlButton id={LAYOUT_TOOL} name="Blocks" tooltipSide="right">
            <BoundingBoxIcon />
          </ToolControlButton>
        ) : undefined
      }
      auxiliaryTools={props.auxiliaryTools}
      extraNavigationToolIds={[LAYOUT_TOOL]}
    />
  );
  return (
    <div
      className="relative flex min-h-0 flex-1"
      onDragOver={(e) => {
        if (props.assembly) e.preventDefault();
      }}
      onDrop={(e) => {
        if (!props.assembly) return;
        const blockId = e.dataTransfer.getData("text/bear-block");
        if (!blockId) return;
        e.preventDefault();
        const r = e.currentTarget.getBoundingClientRect(),
          s = store.getState();
        props.onDrop(blockId, {
          x: (e.clientX - r.left - s.viewPortOffset.x) / s.zoom,
          y: (e.clientY - r.top - s.viewPortOffset.y) / s.zoom,
        });
      }}
    >
      <EditorWorkspace
        initialDocument={initialDocument}
        onInitialLevelLoaded={onReady}
        workspaceOptions={options}
        controls={localControls}
        header={props.header}
        controlToolbar={toolbar}
        historyControls={props.history}
        canvasOverlay={
          <Labels
            entries={entries}
            template={props.template}
            assembly={props.assembly}
            selected={props.selected}
            drag={drag.current}
            revision={labelsRevision}
          />
        }
      />
    </div>
  );
}

function createLayoutTool(
  latest: React.MutableRefObject<{
    props: Props;
    entries: Entry[];
    active?: Entry;
  }>,
  drag: React.MutableRefObject<
    { id: string; start: Point; delta: Point } | undefined
  >,
  store: ReturnType<typeof useEditorStore>,
  requestRedraw: () => void,
  setLabelsRevision: React.Dispatch<React.SetStateAction<number>>,
) {
  return class LayoutTool extends Tool {
    readonly meta = { id: LAYOUT_TOOL, name: "Blocks", shortcut: "" };
    onPointerDown(_event: PointerEvent, context: EventContext) {
      const { props, entries } = latest.current;
      if (props.onPoint) {
        props.onPoint(this.snapPosition(context.worldPos));
        return true;
      }
      const hit = [...entries].reverse().find((e) => {
        const b = instanceBounds(e.block, e.instance),
          p = context.worldPos;
        return p.x >= b.minX && p.x <= b.maxX && p.y >= b.minY && p.y <= b.maxY;
      });
      if (hit)
        drag.current = {
          id: hit.instance.id,
          start: context.worldPos,
          delta: { x: 0, y: 0 },
        };
      else props.onSelect(null);
      requestRedraw();
      return true;
    }
    onPointerMove(_event: PointerEvent, context: EventContext) {
      if (!drag.current) return false;
      drag.current = {
        ...drag.current,
        delta: this.snapTranslation(
          drag.current.start,
          sub(context.worldPos, drag.current.start),
        ),
      };
      requestRedraw();
      setLabelsRevision((n) => n + 1);
      return true;
    }
    onPointerUp() {
      if (!drag.current) return true;
      const d = drag.current;
      drag.current = undefined;
      if (Math.hypot(d.delta.x, d.delta.y) > 0.001)
        latest.current.props.onMove(d.id, d.delta, 18 / store.getState().zoom);
      latest.current.props.onSelect(d.id);
      requestRedraw();
      setLabelsRevision((n) => n + 1);
      return true;
    }
    clear() {
      drag.current = undefined;
      requestRedraw();
    }
    onDeactivate() {
      this.clear();
    }
    isInteracting() {
      return !!drag.current;
    }
    getCursor() {
      return latest.current.props.onPoint
        ? "crosshair"
        : drag.current
          ? "grabbing"
          : "default";
    }
    onKeyDown(event: KeyboardEvent) {
      if (event.key === "Escape") {
        latest.current.props.onCancelPoint();
        return true;
      }
      return false;
    }
  };
}

function decorate(
  scene: EditorWorldScene,
  state: EditorState,
  {
    props,
    entries,
    active,
  }: { props: Props; entries: Entry[]; active?: Entry },
  drag?: { id: string; delta: Point },
) {
  const moving = drag
    ? props.assembly
      ? connectedSection(props.template.composition, drag.id)
      : new Set([drag.id])
    : new Set<string>();
  const overlays: WorldRenderOverlayItem[] = [];
  if (!active?.block.geometry.start)
    scene.drawItems = scene.drawItems.filter((i) => i.type !== "start");
  if (active && moving.has(active.instance.id)) {
    scene.polygons = [];
    scene.drawItems = [];
  }
  // Reuse the editor's scene builder and renderer for every non-editable block.
  // These are visual context, never selectable geometry in another document.
  for (const e of entries) {
    const { block, instance } = e;
    const delta = moving.has(instance.id) ? drag!.delta : { x: 0, y: 0 };
    const placement = { ...instance, position: add(instance.position, delta) };
    const ghost = !!active && active.instance.id !== instance.id;
    const isActive = active?.instance.id === instance.id;
    const sourceGeometry =
      isActive && !moving.has(instance.id) ? e.geometry.slice(1) : e.geometry;
    if (sourceGeometry.length) {
      const geometry = sourceGeometry.map((g) =>
        moving.has(instance.id)
          ? transformGeometry(g, {
              id: "preview",
              blockId: "",
              position: delta,
              rotation: 0,
              mirrored: false,
              values: {},
            })
          : g,
      );
      const start = geometry.find((g) => g.start)?.start;
      const preview = buildEditorWorldScene({
        state: {
          ...state,
          ...emptyGeometry(),
          polygons: geometry.flatMap((g) => g.polygons),
          apples: geometry.flatMap((g) => g.apples),
          killers: geometry.flatMap((g) => g.killers),
          flowers: geometry.flatMap((g) => g.flowers),
          pictures: geometry.flatMap((g) => g.pictures),
          start: start ?? { x: 0, y: 0 },
        },
        viewportSize: scene.viewport,
        viewportRect: scene.viewport.rect,
        includeDrafts: false,
      });
      scene.polygons.push(
        ...preview.polygons.map((p) => ({ ...p, opacity: ghost ? 0.45 : 1 })),
      );
      scene.drawItems.push(
        ...preview.drawItems
          .filter((i) => i.type !== "start" || !!start)
          .map((i) => ({
            ...i,
            opacity: ghost ? 0.45 : 1,
            showBounds: !ghost && i.showBounds,
          })),
      );
    }
    const b = blockBounds(block);
    const points = [
      { x: b.minX, y: b.minY },
      { x: b.maxX, y: b.minY },
      { x: b.maxX, y: b.maxY },
      { x: b.minX, y: b.maxY },
    ].map((p) => transformPoint(p, placement));
    overlays.push({
      type: "polyline",
      points,
      closed: true,
      color: props.selected === instance.id ? "#efc18d" : "#b49b84",
      width: (props.selected === instance.id ? 2 : 1) / state.zoom,
      opacity: ghost ? 0.6 : 1,
    });
    for (const c of block.connections) {
      const edge = c.edge.map((p) => transformPoint(p, placement)) as [
        Point,
        Point,
      ];
      const mid = midpoint(edge);
      const used =
        props.assembly &&
        occupied(props.template.composition, {
          instanceId: instance.id,
          connectionId: c.id,
        });
      const selected = entries.find((e) => e.instance.id === props.selected);
      const canConnect =
        props.assembly &&
        selected &&
        selected !== e &&
        !used &&
        selected.block.connections.some(
          (other) =>
            compatible(props.template, c, other) &&
            !occupied(props.template.composition, {
              instanceId: selected.instance.id,
              connectionId: other.id,
            }),
        );
      const color = used
        ? "#efc18d"
        : canConnect
          ? "#fde047"
          : c.direction === "input"
            ? "#5eead4"
            : c.direction === "output"
              ? "#fda4af"
              : "#efc18d";
      overlays.push(
        {
          type: "line",
          from: edge[0],
          to: edge[1],
          color,
          width: 3 / state.zoom,
          layer: "top",
        },
        {
          type: "line",
          from: mid,
          to: add(
            mid,
            scale(transformVector(normal(c), placement), 20 / state.zoom),
          ),
          color,
          width: 2 / state.zoom,
          layer: "top",
        },
      );
      for (const p of edge)
        overlays.push({
          type: "circle",
          center: p,
          radius: 4 / state.zoom,
          fillColor: color,
          layer: "top",
        });
    }
  }
  if (props.pointAnchor) {
    overlays.push({
      type: "line",
      from: props.pointAnchor,
      to: state.mousePosition,
      color: "#efc18d",
      width: 2 / state.zoom,
      layer: "top",
    });
  }
  scene.drawItems.sort(compareEditorDrawItems);
  scene.overlays = [...(scene.overlays ?? []), ...overlays];
}

function Labels({
  entries,
  selected,
  drag,
  template,
  assembly,
}: {
  entries: Entry[];
  template: BearTemplate;
  assembly: boolean;
  selected: string | null;
  drag?: { id: string; delta: Point };
  revision: number;
}) {
  const zoom = useEditor((s) => s.zoom),
    offset = useEditor((s) => s.viewPortOffset);
  const moving = drag
    ? assembly
      ? connectedSection(template.composition, drag.id)
      : new Set([drag.id])
    : new Set<string>();
  return (
    <div className="pointer-events-none absolute inset-0 overflow-hidden">
      {entries.map((e) => {
        const instance =
          drag && moving.has(e.instance.id)
            ? { ...e.instance, position: add(e.instance.position, drag.delta) }
            : e.instance;
        const b = instanceBounds(e.block, instance),
          p = worldToScreen({ x: b.minX, y: b.minY }, offset, zoom);
        return (
          <div key={instance.id}>
            <div
              className="absolute max-w-48 truncate rounded bg-screen/90 px-2 py-0.5 text-xs font-medium"
              style={{
                left: p.x,
                top: p.y - 23,
                color: selected === instance.id ? "var(--primary)" : undefined,
              }}
            >
              {e.block.name}
            </div>
            {e.block.text.map((t) => {
              const pos = worldToScreen(
                transformPoint(t.position, instance),
                offset,
                zoom,
              );
              const values = { ...template.variables, ...instance.values };
              return (
                <div
                  key={t.id}
                  className="absolute overflow-hidden whitespace-pre-wrap text-white drop-shadow-sm"
                  style={{
                    left: pos.x,
                    top: pos.y,
                    width: t.width * zoom,
                    height: t.height * zoom,
                    fontSize: Math.min(t.height * zoom, (t.size * zoom) / 48),
                    textAlign: t.align,
                    transformOrigin: "top left",
                    transform: `rotate(${instance.rotation}deg)`,
                  }}
                >
                  {t.variable ? (values[t.variable] ?? t.text) : t.text}
                </div>
              );
            })}
          </div>
        );
      })}
    </div>
  );
}
