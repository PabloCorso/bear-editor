import { useEffect, useRef, useState } from "react";
import { useBeforeUnload, useBlocker } from "react-router";
import { Button } from "~/components/ui/button";
import { Input } from "~/components/ui/input";
import { useLgrAssets } from "~/components/use-lgr-assets";
import { editorLevelFromFile } from "~/editor/helpers/level-parser";
import type { EditorLevel } from "~/editor/elma-types";
import {
  add,
  conflicts,
  getBlock,
  instanceBounds,
  moveSection,
  snapSection,
  sub,
} from "./assembly";
import { compileLevel } from "./compile";
import {
  blockBounds,
  blockFromLevel,
  blockLevel,
  emptyComposition,
  emptyGeometry,
  id,
  instanceFor,
  newBlock,
  newTemplate,
  type BearTemplate,
  type BlockInstance,
  type Connection,
  type Point,
  type TemplateBlock,
} from "./document";
import { downloadTemplate, openTemplate, parseTemplate } from "./file";
import { generateComposition } from "./generator";
import { LevelWorkspace } from "./level-workspace";
import { TemplateSurface } from "./template-surface";
import { TemplateHeader, BlocksIcon, InspectorIcon } from "./template-header";
import { ToolbarButton } from "~/components/ui/toolbar";
import {
  Popover,
  PopoverTrigger,
  ToolbarPopoverContent,
} from "~/components/ui/popover";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogBody,
} from "~/components/ui/dialog";
import { ToolButton } from "~/components/tool-button";
import {
  BoundingBoxIcon,
  LinkSimpleIcon,
  TextTIcon,
} from "@phosphor-icons/react/dist/ssr";
import "./template-theme.css";
import type { BlockGeometry } from "./document";
import { Field } from "./fields";
import {
  InstanceInspector,
  BlockInspector,
  Settings,
  GeneratorPanel,
} from "./template-inspectors";

type PointAction = {
  kind: "block" | "connection" | "text" | "killer";
  first?: Point;
  blockId?: string;
  connectionId?: string;
};
type Workspace = {
  purpose: "block" | "test" | "generated";
  level: EditorLevel;
  blockId?: string;
  conditionalId?: string;
};
function TemplateExitGuard({ dirty }: { dirty: boolean }) {
  const blocker = useBlocker(dirty);
  useEffect(() => {
    if (blocker.state === "blocked") {
      if (window.confirm("Discard template changes?")) blocker.proceed();
      else blocker.reset();
    }
  }, [blocker]);
  return null;
}
export function TemplateEditor({
  initialLevel,
  includeStart = true,
}: {
  initialLevel?: EditorLevel;
  includeStart?: boolean;
}) {
  const [template, setTemplate] = useState<BearTemplate>(() =>
    initialLevel
      ? {
          ...newTemplate(),
          name: initialLevel.levelName || "Untitled template",
          settings: {
            ground: initialLevel.ground,
            sky: initialLevel.sky,
            lgr: initialLevel.lgr,
          },
          blocks: [blockFromLevel(initialLevel, { x: 0, y: 0 }, includeStart)],
        }
      : newTemplate(),
  );
  const [past, setPast] = useState<BearTemplate[]>([]),
    [future, setFuture] = useState<BearTemplate[]>([]);
  const [dirty, setDirty] = useState(!!initialLevel);
  const [assembly, setAssembly] = useState(false);
  const [selected, setSelected] = useState<string | null>(null);
  const [pointAction, setPointAction] = useState<PointAction>();
  const [workspace, setWorkspace] = useState<Workspace>();
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [panel, setPanel] = useState<"settings" | "generator" | null>(null);
  const openRef = useRef<HTMLInputElement>(null),
    importRef = useRef<HTMLInputElement>(null);
  const { selectLgr } = useLgrAssets();
  useEffect(() => {
    void selectLgr(template.settings.lgr);
  }, [template.settings.lgr, selectLgr]);
  useEffect(() => {
    const root = document.documentElement;
    root.classList.toggle(
      "bear-template-theme",
      workspace?.purpose !== "generated",
    );
    return () => root.classList.remove("bear-template-theme");
  }, [workspace?.purpose]);
  useBeforeUnload((e) => {
    if (dirty) {
      e.preventDefault();
      e.returnValue = "";
    }
  });
  function update(next: BearTemplate) {
    setPast((p) => [...p.slice(-39), template]);
    setFuture([]);
    setTemplate(next);
    setDirty(true);
    setError("");
  }
  function reset(next: BearTemplate) {
    setTemplate(next);
    setPast([]);
    setFuture([]);
    setSelected(null);
    setAssembly(false);
    setPanel(null);
    setPointAction(undefined);
    setDirty(false);
    setError("");
  }
  function canDiscard() {
    return !dirty || window.confirm("Discard template changes?");
  }
  async function run(action: () => Promise<void>) {
    setBusy(true);
    setError("");
    try {
      await action();
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    } finally {
      setBusy(false);
    }
  }
  const selectedInstance = assembly
    ? template.composition.instances.find((i) => i.id === selected)
    : undefined;
  const block = assembly
    ? selectedInstance && getBlock(template, selectedInstance)
    : template.blocks.find((b) => b.id === selected);
  function changeBlock(next: TemplateBlock) {
    update({
      ...template,
      blocks: template.blocks.map((b) => (b.id === next.id ? next : b)),
    });
  }
  function changeInstance(next: BlockInstance) {
    const previous = template.composition.instances.find(
      (i) => i.id === next.id,
    )!;
    const moved = moveSection(
      template.composition,
      next.id,
      sub(next.position, previous.position),
    );
    update({
      ...template,
      composition: {
        ...moved,
        instances: moved.instances.map((i) => (i.id === next.id ? next : i)),
      },
    });
  }
  function addBlock(block: TemplateBlock) {
    update({ ...template, blocks: [...template.blocks, block] });
    setSelected(block.id);
  }
  function place(blockId: string, position?: Point) {
    const definition = template.blocks.find((b) => b.id === blockId);
    if (!definition) return;
    const instance = instanceFor(
      definition,
      position ?? {
        x:
          Math.max(
            0,
            ...template.composition.instances.map(
              (i) => instanceBounds(getBlock(template, i), i).maxX + 2,
            ),
          ) - blockBounds(definition).minX,
        y: -blockBounds(definition).minY,
      },
    );
    const composition = {
      ...template.composition,
      instances: [...template.composition.instances, instance],
    };
    update({
      ...template,
      composition: snapSection(template, composition, instance.id, 2),
    });
    setSelected(instance.id);
  }
  function remove() {
    if (!selected) return;
    if (assembly) {
      update({
        ...template,
        composition: {
          instances: template.composition.instances.filter(
            (i) => i.id !== selected,
          ),
          connections: template.composition.connections.filter(
            (c) =>
              c.from.instanceId !== selected && c.to.instanceId !== selected,
          ),
        },
      });
    } else {
      if (!window.confirm("Delete block and its instances?")) return;
      const removed = new Set(
        template.composition.instances
          .filter((i) => i.blockId === selected)
          .map((i) => i.id),
      );
      update({
        ...template,
        blocks: template.blocks.filter((b) => b.id !== selected),
        composition: {
          instances: template.composition.instances.filter(
            (i) => !removed.has(i.id),
          ),
          connections: template.composition.connections.filter(
            (c) =>
              !removed.has(c.from.instanceId) && !removed.has(c.to.instanceId),
          ),
        },
        generator: {
          ...template.generator,
          steps: template.generator.steps.map((s) => ({
            ...s,
            blockIds: s.blockIds.filter((i) => i !== selected),
          })),
        },
      });
    }
    setSelected(null);
  }
  function duplicate() {
    if (!block) return;
    if (selectedInstance) {
      const i = {
        ...structuredClone(selectedInstance),
        id: id(),
        position: add(selectedInstance.position, { x: 3, y: 3 }),
      };
      update({
        ...template,
        composition: {
          ...template.composition,
          instances: [...template.composition.instances, i],
        },
      });
      setSelected(i.id);
    } else
      addBlock({
        ...structuredClone(block),
        id: id(),
        name: block.name + " copy",
        position: add(block.position, { x: 3, y: 3 }),
      });
  }
  function onPoint(point: Point) {
    if (!pointAction) return;
    const p = {
      x: Math.round(point.x * 10) / 10,
      y: Math.round(point.y * 10) / 10,
    };
    if (pointAction.kind === "block") {
      if (!pointAction.first) {
        setPointAction({ ...pointAction, first: p });
        return;
      }
      const a = pointAction.first,
        x = Math.min(a.x, p.x),
        y = Math.min(a.y, p.y),
        w = Math.max(1, Math.abs(a.x - p.x)),
        h = Math.max(1, Math.abs(a.y - p.y));
      addBlock({
        ...newBlock(`Block ${template.blocks.length + 1}`, { x, y }),
        boundary: { minX: 0, minY: 0, maxX: w, maxY: h },
      });
    } else {
      const b = template.blocks.find((b) => b.id === pointAction.blockId);
      if (!b) return;
      const local = sub(p, b.position);
      if (pointAction.kind === "connection") {
        if (!pointAction.first) {
          setPointAction({ ...pointAction, first: local });
          return;
        }
        if (local.x === pointAction.first.x && local.y === pointAction.first.y)
          return;
        if (!template.connectionTypes.length) {
          setError("Add a connection type first.");
          return;
        }
        const edge: [Point, Point] = [pointAction.first, local];
        const connections: Connection[] = pointAction.connectionId
          ? b.connections.map((c) =>
              c.id === pointAction.connectionId ? { ...c, edge } : c,
            )
          : [
              ...b.connections,
              {
                id: id(),
                type: template.connectionTypes[0].id,
                direction: "both",
                edge,
                outward: 1,
              },
            ];
        changeBlock({ ...b, connections });
      } else if (pointAction.kind === "text")
        changeBlock({
          ...b,
          text: [
            ...b.text,
            {
              id: id(),
              position: local,
              width: 8,
              height: 2,
              text: "Text",
              size: 72,
              align: "left",
            },
          ],
        });
      else {
        const variable = Object.keys(template.variables)[0] ?? "correct";
        changeBlock({
          ...b,
          conditional: [
            ...b.conditional,
            {
              id: id(),
              condition: { variable, equals: "" },
              geometry: { ...emptyGeometry(), killers: [local] },
            },
          ],
        });
      }
    }
    setPointAction(undefined);
  }
  async function launch(purpose: "test" | "generated", single?: TemplateBlock) {
    await run(async () => {
      const composition = single
        ? {
            instances: [instanceFor(single, { x: 0, y: 0 })],
            connections: [],
          }
        : template.composition;
      const level = await compileLevel(
        template,
        composition,
        purpose === "test",
      );
      setWorkspace({ purpose, level });
    });
  }
  if (workspace)
    return (
      <div className="flex h-[100dvh]">
        <LevelWorkspace
          key={workspace.purpose + workspace.blockId}
          level={workspace.level}
          purpose={workspace.purpose}
          onReturn={() => setWorkspace(undefined)}
          onApply={(geometry) => {
            const b = template.blocks.find((b) => b.id === workspace.blockId);
            if (b && workspace.conditionalId) {
              changeBlock({
                ...b,
                conditional: b.conditional.map((c) =>
                  c.id === workspace.conditionalId
                    ? {
                        ...c,
                        geometry: {
                          ...geometry,
                          start: geometry.start ?? c.geometry.start,
                        },
                      }
                    : c,
                ),
              });
            } else if (b) {
              changeBlock({
                ...b,
                geometry: {
                  ...geometry,
                  start: geometry.start ?? b.geometry.start,
                },
              });
            }
            setWorkspace(undefined);
          }}
        />
      </div>
    );
  const issues = assembly ? conflicts(template, template.composition) : [];
  const canPlay = assembly
    ? !!template.composition.instances.length && !issues.length
    : !!block;
  const undo = () => {
    if (!past.length) return;
    setFuture((f) => [template, ...f]);
    setTemplate(past.at(-1)!);
    setPast((p) => p.slice(0, -1));
    setDirty(true);
    setPointAction(undefined);
    setSelected(null);
  };
  const redo = () => {
    if (!future.length) return;
    setPast((p) => [...p, template]);
    setTemplate(future[0]);
    setFuture((f) => f.slice(1));
    setDirty(true);
    setPointAction(undefined);
    setSelected(null);
  };
  function onEdit(geometry: BlockGeometry, settings: BearTemplate["settings"]) {
    if (assembly) {
      update({ ...template, settings });
      return;
    }
    if (block) {
      update({
        ...template,
        settings,
        blocks: template.blocks.map((b) =>
          b.id === block.id ? { ...b, geometry } : b,
        ),
      });
    } else if (
      !geometry.start &&
      !geometry.polygons.length &&
      !geometry.pictures.length &&
      !geometry.apples.length &&
      !geometry.killers.length &&
      !geometry.flowers.length
    ) {
      update({ ...template, settings });
    } else {
      const b = newBlock(
        `Block ${template.blocks.length + 1}`,
        { x: 0, y: 0 },
        geometry,
      );
      update({ ...template, settings, blocks: [...template.blocks, b] });
      setSelected(b.id);
    }
  }
  const picker = (
    <TemplatePopover
      label="Blocks"
      icon={<BlocksIcon />}
      closeOn={!!pointAction}
    >
      {(close) => (
        <div className="space-y-1 p-1">
          {!assembly && (
            <div className="flex flex-wrap gap-1">
              <Button
                size="sm"
                onClick={() => {
                  close();
                  setPointAction({ kind: "block" });
                }}
              >
                Draw block
              </Button>
              <Button
                size="sm"
                onClick={() => {
                  addBlock(
                    newBlock(`Block ${template.blocks.length + 1}`, {
                      x: template.blocks.length * 16,
                      y: 0,
                    }),
                  );
                  close();
                }}
              >
                New block
              </Button>
            </div>
          )}
          <div className="grid grid-cols-2 gap-1">
            {template.blocks.map((b) => (
              <Button
                key={b.id}
                draggable={assembly}
                onDragStart={(e) =>
                  e.dataTransfer.setData("text/bear-block", b.id)
                }
                className={`h-12 min-w-0 truncate rounded border border-default ${selected === b.id ? "bg-primary" : ""}`}
                onClick={() => {
                  if (assembly) place(b.id);
                  else setSelected(b.id);
                  close();
                }}
              >
                {b.name}
              </Button>
            ))}
          </div>
          {assembly && template.composition.instances.length > 0 && (
            <div className="border-t border-separator pt-1">
              {template.composition.instances.map((i) => (
                <Button
                  key={i.id}
                  size="sm"
                  className="w-full justify-start"
                  onClick={() => {
                    setSelected(i.id);
                    close();
                  }}
                >
                  {getBlock(template, i).name}
                </Button>
              ))}
            </div>
          )}
        </div>
      )}
    </TemplatePopover>
  );
  const inspector = block ? (
    <TemplatePopover
      label={assembly ? "Instance properties" : "Block properties"}
      icon={<InspectorIcon />}
      closeOn={!!pointAction}
    >
      {() => (
        <div className="space-y-3 p-2">
          <div className="flex gap-1">
            <Button size="sm" onClick={duplicate}>
              Duplicate
            </Button>
            <Button size="sm" onClick={remove}>
              Delete
            </Button>
          </div>
          {selectedInstance ? (
            <InstanceInspector
              template={template}
              instance={selectedInstance}
              onChange={changeInstance}
              onDetach={() =>
                update({
                  ...template,
                  composition: {
                    ...template.composition,
                    connections: template.composition.connections.filter(
                      (c) =>
                        c.from.instanceId !== selected &&
                        c.to.instanceId !== selected,
                    ),
                  },
                })
              }
            />
          ) : (
            <>
              <Field label="Name">
                <Input
                  value={block.name}
                  onChange={(e) =>
                    changeBlock({ ...block, name: e.target.value })
                  }
                />
              </Field>
              <div className="flex gap-1">
                <Button
                  size="sm"
                  disabled={busy}
                  onClick={() => void launch("test", block)}
                >
                  Test block
                </Button>
              </div>
              <BlockInspector
                block={block}
                template={template}
                change={changeBlock}
                onPoint={(kind, connectionId) =>
                  setPointAction({
                    kind,
                    blockId: block.id,
                    connectionId,
                  })
                }
                onEditConditional={(conditionalId) => {
                  const c = block.conditional.find(
                    (c) => c.id === conditionalId,
                  )!;
                  setWorkspace({
                    purpose: "block",
                    level: blockLevel(template, {
                      ...block,
                      name: block.name + " · Conditional",
                      geometry: c.geometry,
                    }),
                    blockId: block.id,
                    conditionalId,
                  });
                }}
                onRemoveConnection={(connectionId) => {
                  const ids = new Set(
                    template.composition.instances
                      .filter((i) => i.blockId === block.id)
                      .map((i) => i.id),
                  );
                  update({
                    ...template,
                    blocks: template.blocks.map((b) =>
                      b.id === block.id
                        ? {
                            ...b,
                            connections: b.connections.filter(
                              (c) => c.id !== connectionId,
                            ),
                          }
                        : b,
                    ),
                    composition: {
                      ...template.composition,
                      connections: template.composition.connections.filter(
                        (c) =>
                          ![c.from, c.to].some(
                            (r) =>
                              ids.has(r.instanceId) &&
                              r.connectionId === connectionId,
                          ),
                      ),
                    },
                  });
                }}
              />
            </>
          )}
        </div>
      )}
    </TemplatePopover>
  ) : null;
  const header = (
    <TemplateHeader
      name={template.name}
      dirty={dirty}
      assembly={assembly}
      busy={busy}
      canPlay={canPlay}
      canGenerate={!!template.composition.instances.length && !issues.length}
      onName={(name) => update({ ...template, name })}
      onNew={() => {
        if (canDiscard()) reset(newTemplate());
      }}
      onOpen={() => {
        if (canDiscard()) openRef.current?.click();
      }}
      onSave={() => {
        downloadTemplate(template);
        setDirty(false);
      }}
      onImport={() => importRef.current?.click()}
      onExample={() => {
        if (canDiscard())
          void run(async () => {
            const response = await fetch("/templates/quiz.bear");
            if (!response.ok) throw new Error("Couldn’t load example.");
            reset(parseTemplate(await response.text()));
          });
      }}
      onSettings={() => setPanel("settings")}
      onGenerator={() => setPanel("generator")}
      onAssembly={(value) => {
        setAssembly(value);
        setSelected(null);
        setPointAction(undefined);
      }}
      onPlay={() => {
        if (canPlay) void launch("test", assembly ? undefined : block);
      }}
      onGenerate={() => void launch("generated")}
      onClear={() => {
        if (window.confirm("Clear assembly?"))
          update({ ...template, composition: emptyComposition() });
      }}
      hasInstances={!!template.composition.instances.length}
      blockPicker={picker}
      inspector={inspector}
    />
  );
  const auxiliary = !assembly ? (
    <>
      <ToolButton
        name="Draw block"
        tooltipSide="right"
        aria-pressed={pointAction?.kind === "block"}
        onClick={() => setPointAction({ kind: "block" })}
      >
        <BoundingBoxIcon />
      </ToolButton>
      <ToolButton
        name="Connection"
        tooltipSide="right"
        disabled={!block}
        aria-pressed={pointAction?.kind === "connection"}
        onClick={() =>
          block && setPointAction({ kind: "connection", blockId: block.id })
        }
      >
        <LinkSimpleIcon />
      </ToolButton>
      <ToolButton
        name="Text placeholder"
        tooltipSide="right"
        disabled={!block}
        aria-pressed={pointAction?.kind === "text"}
        onClick={() =>
          block && setPointAction({ kind: "text", blockId: block.id })
        }
      >
        <TextTIcon />
      </ToolButton>
    </>
  ) : null;
  return (
    <main className="relative flex h-[100dvh] min-h-0 bg-screen text-white">
      <TemplateExitGuard dirty={dirty} />
      <input
        ref={openRef}
        type="file"
        accept=".bear"
        hidden
        onChange={(e) => {
          const file = e.target.files?.[0];
          e.target.value = "";
          if (file) void run(async () => reset(await openTemplate(file)));
        }}
      />
      <input
        ref={importRef}
        type="file"
        accept=".lev"
        hidden
        onChange={(e) => {
          const file = e.target.files?.[0];
          e.target.value = "";
          if (file)
            void run(async () => {
              const level = await editorLevelFromFile(file);
              if (template.blocks.length && level.lgr !== template.settings.lgr)
                throw new Error("Imported level must use the template LGR.");
              const b = blockFromLevel(level, {
                x: template.blocks.length * 16,
                y: 0,
              });
              update({
                ...template,
                settings: template.blocks.length
                  ? template.settings
                  : { lgr: level.lgr, ground: level.ground, sky: level.sky },
                blocks: [...template.blocks, b],
              });
              setSelected(b.id);
            });
        }}
      />

      <TemplateSurface
        key={String(assembly)}
        template={template}
        assembly={assembly}
        selected={selected}
        header={header}
        auxiliaryTools={auxiliary}
        history={{
          undo,
          redo,
          canUndo: !!past.length,
          canRedo: !!future.length,
        }}
        onEdit={onEdit}
        onPlay={() => {
          if (canPlay) void launch("test", assembly ? undefined : block);
        }}
        onCancelPoint={() => setPointAction(undefined)}
        onSelect={(id) => {
          setSelected(id);
          setPointAction(undefined);
        }}
        onMove={(instanceId, delta, threshold) => {
          if (assembly)
            update({
              ...template,
              composition: snapSection(
                template,
                moveSection(template.composition, instanceId, delta),
                instanceId,
                threshold,
              ),
            });
          else
            update({
              ...template,
              blocks: template.blocks.map((b) =>
                b.id === instanceId
                  ? { ...b, position: add(b.position, delta) }
                  : b,
              ),
            });
        }}
        onDrop={(blockId, position) => {
          if (assembly) place(blockId, position);
        }}
        onPoint={pointAction ? onPoint : undefined}
        pointAnchor={
          pointAction?.first
            ? pointAction.blockId && block
              ? add(pointAction.first, block.position)
              : pointAction.first
            : undefined
        }
      />
      {pointAction && (
        <div className="pointer-events-none absolute inset-x-0 bottom-5 z-20 flex justify-center">
          <div className="pointer-events-auto flex items-center gap-2 rounded-lg border border-default bg-screen/90 px-2 py-1 text-sm">
            <span>
              {pointAction.kind === "block" || pointAction.kind === "connection"
                ? pointAction.first
                  ? "Choose end point"
                  : "Choose start point"
                : "Choose position"}
            </span>
            <Button size="sm" onClick={() => setPointAction(undefined)}>
              Cancel
            </Button>
          </div>
        </div>
      )}
      {(error || issues.length > 0 || busy) && (
        <div
          role="status"
          className="pointer-events-none absolute inset-x-16 bottom-20 z-20 flex justify-center"
        >
          <div className="max-h-28 max-w-md overflow-auto rounded-lg border border-default bg-screen/90 px-3 py-2 text-sm whitespace-pre-line">
            {error || issues.join("\n") || (busy ? "Working…" : "")}
          </div>
        </div>
      )}
      <Dialog
        open={!!panel}
        onOpenChange={(open) => {
          if (!open) setPanel(null);
        }}
      >
        <DialogContent>
          <DialogHeader showCloseButton>
            <DialogTitle>
              {panel === "settings" ? "Template properties" : "Generator"}
            </DialogTitle>
          </DialogHeader>
          <DialogBody>
            {panel === "settings" ? (
              <Settings template={template} change={update} />
            ) : (
              <GeneratorPanel
                template={template}
                change={update}
                generate={() => {
                  try {
                    const composition = generateComposition(template);
                    update({ ...template, composition });
                    setAssembly(true);
                    setSelected(null);
                    setPanel(null);
                  } catch (e) {
                    setError(String(e));
                    setPanel(null);
                  }
                }}
              />
            )}
          </DialogBody>
        </DialogContent>
      </Dialog>
    </main>
  );
}
function TemplatePopover({
  label,
  icon,
  closeOn,
  children,
}: {
  label: string;
  icon: React.ReactNode;
  closeOn: boolean;
  children: (close: () => void) => React.ReactNode;
}) {
  const [open, setOpen] = useState(false);
  if (closeOn && open) setOpen(false);
  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger>
        <ToolbarButton aria-label={label}>{icon}</ToolbarButton>
      </PopoverTrigger>
      <ToolbarPopoverContent
        aria-label={label}
        className="max-h-[min(70dvh,var(--available-height))] w-72 overflow-y-auto"
      >
        {children(() => setOpen(false))}
      </ToolbarPopoverContent>
    </Popover>
  );
}
