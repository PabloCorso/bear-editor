import { useEffect, useRef, useState } from "react";
import { Link, useBeforeUnload, useBlocker } from "react-router";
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
import { TemplateCanvas } from "./template-canvas";
import { Field, headingClass } from "./fields";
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
  const [panel, setPanel] = useState<"blocks" | "settings" | "generator">(
    "blocks",
  );
  const openRef = useRef<HTMLInputElement>(null),
    importRef = useRef<HTMLInputElement>(null);
  const { selectLgr } = useLgrAssets();
  useEffect(() => {
    void selectLgr(template.settings.lgr);
  }, [template.settings.lgr, selectLgr]);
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
    setPanel("blocks");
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
  return (
    <main className="flex h-[100dvh] min-h-0 flex-col bg-screen text-white">
      <TemplateExitGuard dirty={dirty} />
      <header className="flex shrink-0 flex-wrap items-center gap-1 border-b border-violet-500/50 bg-violet-950/35 px-2 py-1">
        <Button as={Link} to="/">
          ← Editor
        </Button>
        <Input
          aria-label="Template name"
          value={template.name}
          className="w-36 sm:w-52"
          onChange={(e) => update({ ...template, name: e.target.value })}
        />
        <Button
          size="sm"
          onClick={() => {
            if (canDiscard()) reset(newTemplate());
          }}
        >
          New
        </Button>
        <Button
          size="sm"
          onClick={() => {
            if (canDiscard()) openRef.current?.click();
          }}
        >
          Open…
        </Button>
        <Button
          size="sm"
          variant="accent"
          onClick={() => {
            downloadTemplate(template);
            setDirty(false);
          }}
        >
          Save .bear
        </Button>
        <Button
          size="sm"
          onClick={() => {
            if (canDiscard())
              void run(async () => {
                const response = await fetch("/templates/quiz.bear");
                if (!response.ok) throw new Error("Couldn’t load example.");
                reset(parseTemplate(await response.text()));
              });
          }}
        >
          Quiz example
        </Button>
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
                if (
                  template.blocks.length &&
                  level.lgr !== template.settings.lgr
                )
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
        <div className="grow" />
        <Button
          size="sm"
          disabled={!past.length}
          onClick={() => {
            setFuture((f) => [template, ...f]);
            setTemplate(past.at(-1)!);
            setPast((p) => p.slice(0, -1));
            setDirty(true);
            setSelected(null);
          }}
        >
          Undo
        </Button>
        <Button
          size="sm"
          disabled={!future.length}
          onClick={() => {
            setPast((p) => [...p, template]);
            setTemplate(future[0]);
            setFuture((f) => f.slice(1));
            setDirty(true);
            setSelected(null);
          }}
        >
          Redo
        </Button>
        <div className="flex rounded-md border border-violet-500/50 p-0.5">
          <Button
            size="sm"
            className={!assembly ? "bg-violet-700" : ""}
            onClick={() => {
              setAssembly(false);
              setSelected(null);
              setPointAction(undefined);
            }}
          >
            Author
          </Button>
          <Button
            size="sm"
            className={assembly ? "bg-violet-700" : ""}
            onClick={() => {
              setAssembly(true);
              setSelected(null);
              setPointAction(undefined);
            }}
          >
            Assemble
          </Button>
        </div>
      </header>
      <div className="flex min-h-0 flex-1 flex-col-reverse sm:flex-row">
        <aside className="max-h-[43dvh] w-full shrink-0 overflow-y-auto border-t border-default p-2 sm:max-h-none sm:w-72 sm:border-t-0 sm:border-r">
          <div className="mb-2 flex flex-wrap gap-1">
            <Button
              size="sm"
              variant={panel === "blocks" ? "accent" : "default"}
              onClick={() => setPanel("blocks")}
            >
              Blocks
            </Button>
            <Button
              size="sm"
              variant={panel === "settings" ? "accent" : "default"}
              onClick={() => setPanel("settings")}
            >
              Settings
            </Button>
            <Button
              size="sm"
              variant={panel === "generator" ? "accent" : "default"}
              onClick={() => setPanel("generator")}
            >
              Generator
            </Button>
          </div>
          {panel === "blocks" && (
            <>
              <div className="mb-2 flex flex-wrap gap-1">
                {!assembly && (
                  <>
                    <Button
                      size="sm"
                      variant="accent"
                      onClick={() => setPointAction({ kind: "block" })}
                    >
                      Draw block
                    </Button>
                    <Button
                      size="sm"
                      onClick={() =>
                        addBlock(
                          newBlock(`Block ${template.blocks.length + 1}`, {
                            x: template.blocks.length * 16,
                            y: 0,
                          }),
                        )
                      }
                    >
                      New block
                    </Button>
                    <Button
                      size="sm"
                      onClick={() => importRef.current?.click()}
                    >
                      Import .lev…
                    </Button>
                  </>
                )}
                {assembly && (
                  <Button
                    size="sm"
                    disabled={!template.composition.instances.length}
                    onClick={() => {
                      if (window.confirm("Clear assembly?"))
                        update({
                          ...template,
                          composition: emptyComposition(),
                        });
                    }}
                  >
                    Clear assembly
                  </Button>
                )}
              </div>
              <div className="space-y-1">
                {template.blocks.map((b) => (
                  <div
                    key={b.id}
                    draggable={assembly}
                    onDragStart={(e) =>
                      e.dataTransfer.setData("text/bear-block", b.id)
                    }
                    className={`flex items-center gap-1 rounded border ${selected === b.id ? "border-violet-400" : "border-default"}`}
                  >
                    <Button
                      className="min-w-0 flex-1 justify-start truncate"
                      size="sm"
                      onClick={() =>
                        assembly ? place(b.id) : setSelected(b.id)
                      }
                    >
                      {b.name}
                    </Button>
                    {assembly && (
                      <Button size="sm" onClick={() => place(b.id)}>
                        +
                      </Button>
                    )}
                  </div>
                ))}
              </div>
              {assembly && (
                <div className="mt-3 space-y-1">
                  <h3 className={headingClass}>Instances</h3>
                  {template.composition.instances.map((i) => (
                    <Button
                      key={i.id}
                      size="sm"
                      className={`w-full justify-start ${selected === i.id ? "bg-violet-700" : ""}`}
                      onClick={() => setSelected(i.id)}
                    >
                      {getBlock(template, i).name}
                    </Button>
                  ))}
                </div>
              )}
              {block && (
                <div className="mt-3 space-y-3 border-t border-default pt-3">
                  <div className="flex flex-wrap gap-1">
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
                            connections:
                              template.composition.connections.filter(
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
                          variant="accent"
                          size="sm"
                          onClick={() =>
                            setWorkspace({
                              purpose: "block",
                              level: blockLevel(template, block),
                              blockId: block.id,
                            })
                          }
                        >
                          Edit geometry
                        </Button>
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
                              connections:
                                template.composition.connections.filter(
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
            </>
          )}
          {panel === "settings" && (
            <Settings template={template} change={update} />
          )}
          {panel === "generator" && (
            <GeneratorPanel
              template={template}
              change={update}
              generate={() => {
                try {
                  const composition = generateComposition(template);
                  update({ ...template, composition });
                  setAssembly(true);
                  setSelected(null);
                } catch (e) {
                  setError(String(e));
                }
              }}
            />
          )}
        </aside>
        <TemplateCanvas
          key={String(assembly)}
          template={template}
          assembly={assembly}
          selected={selected}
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
        />
      </div>
      <footer className="flex shrink-0 flex-wrap items-center gap-1 border-t border-default p-1">
        {pointAction && (
          <>
            <span className="px-2 text-xs text-violet-200">
              {pointAction.kind === "block" || pointAction.kind === "connection"
                ? pointAction.first
                  ? "Choose end point"
                  : "Choose start point"
                : "Choose position"}
            </span>
            <Button size="sm" onClick={() => setPointAction(undefined)}>
              Cancel
            </Button>
          </>
        )}
        {!pointAction && (
          <span className="px-2 text-xs text-secondary">
            {assembly
              ? `${template.composition.instances.length} instances · ${template.composition.connections.length} connections`
              : `${template.blocks.length} blocks`}
          </span>
        )}
        <div className="grow" />
        {assembly && (
          <>
            <Button
              size="sm"
              disabled={
                busy ||
                !template.composition.instances.length ||
                !!issues.length
              }
              onClick={() => void launch("test")}
            >
              Playtest
            </Button>
            <Button
              variant="accent"
              size="sm"
              disabled={
                busy ||
                !template.composition.instances.length ||
                !!issues.length
              }
              onClick={() => void launch("generated")}
            >
              Generate level
            </Button>
          </>
        )}
        {busy && <span className="text-sm">Working…</span>}
        {(error || issues.length > 0) && (
          <div
            role="alert"
            className="max-h-28 w-full overflow-y-auto px-2 text-sm whitespace-pre-line text-red-300"
          >
            {error || issues.join("\n")}
          </div>
        )}
      </footer>
    </main>
  );
}
