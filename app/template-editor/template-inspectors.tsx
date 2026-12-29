import { Button } from "~/components/ui/button";
import { Input } from "~/components/ui/input";
import { allowed, connectedSection, getBlock } from "./assembly";
import {
  blockBounds,
  emptyGeometry,
  id,
  type BearTemplate,
  type BlockInstance,
  type Connection,
  type TemplateBlock,
} from "./document";
import {
  Field,
  Numeric,
  ValueFields,
  headingClass,
  selectClass,
} from "./fields";
export function InstanceInspector({
  template,
  instance,
  onChange,
  onDetach,
}: {
  template: BearTemplate;
  instance: BlockInstance;
  onChange: (i: BlockInstance) => void;
  onDetach: () => void;
}) {
  const block = getBlock(template, instance),
    connected = connectedSection(template.composition, instance.id).size > 1;
  return (
    <div className="space-y-2">
      <h3 className={headingClass}>Instance</h3>
      <div className="grid grid-cols-2 gap-1">
        <Numeric
          label="X"
          value={instance.position.x}
          onChange={(x) =>
            onChange({ ...instance, position: { ...instance.position, x } })
          }
        />
        <Numeric
          label="Y"
          value={instance.position.y}
          onChange={(y) =>
            onChange({ ...instance, position: { ...instance.position, y } })
          }
        />
      </div>
      <div className="flex gap-1">
        <Button
          size="sm"
          disabled={
            connected ||
            !allowed(block, { ...instance, mirrored: !instance.mirrored })
          }
          onClick={() =>
            onChange({ ...instance, mirrored: !instance.mirrored })
          }
        >
          {instance.mirrored ? "Unmirror" : "Mirror"}
        </Button>
        <select
          aria-label="Rotation"
          disabled={connected}
          className={selectClass}
          value={instance.rotation}
          onChange={(e) => onChange({ ...instance, rotation: +e.target.value })}
        >
          {block.rotations
            .filter((rotation) => allowed(block, { ...instance, rotation }))
            .map((r) => (
              <option key={r} value={r}>
                {r}°
              </option>
            ))}
        </select>
        <Button size="sm" disabled={!connected} onClick={onDetach}>
          Detach
        </Button>
      </div>
      <h3 className={headingClass}>Values</h3>
      <ValueFields
        values={instance.values}
        onChange={(values) => onChange({ ...instance, values })}
      />
    </div>
  );
}
export function BlockInspector({
  block,
  template,
  change,
  onPoint,
  onEditConditional,
  onRemoveConnection,
}: {
  block: TemplateBlock;
  template: BearTemplate;
  change: (b: TemplateBlock) => void;
  onPoint: (
    kind: "connection" | "text" | "killer",
    connectionId?: string,
  ) => void;
  onEditConditional: (id: string) => void;
  onRemoveConnection: (id: string) => void;
}) {
  const bounds = blockBounds(block);
  function connection(next: Connection) {
    change({
      ...block,
      connections: block.connections.map((c) => (c.id === next.id ? next : c)),
    });
  }
  return (
    <div className="space-y-3">
      <div className="space-y-1">
        <h3 className={headingClass}>Boundary</h3>
        <label className="flex items-center gap-2 text-sm">
          <input
            type="checkbox"
            checked={!!block.boundary}
            onChange={(e) =>
              change({
                ...block,
                boundary: e.target.checked ? bounds : undefined,
              })
            }
          />{" "}
          Fixed boundary
        </label>
        {block.boundary && (
          <div className="grid grid-cols-2 gap-1">
            {(["minX", "minY", "maxX", "maxY"] as const).map((key) => (
              <Numeric
                key={key}
                label={key}
                value={bounds[key]}
                onChange={(v) => {
                  const boundary = { ...bounds, [key]: v };
                  if (
                    boundary.minX < boundary.maxX &&
                    boundary.minY < boundary.maxY
                  )
                    change({ ...block, boundary });
                }}
              />
            ))}
          </div>
        )}
      </div>
      <div className="space-y-1">
        <label className="flex items-center gap-2 text-sm">
          <input
            type="checkbox"
            checked={!!block.geometry.start}
            onChange={(e) =>
              change({
                ...block,
                geometry: {
                  ...block.geometry,
                  start: e.target.checked
                    ? { x: bounds.minX + 2, y: bounds.maxY - 2 }
                    : undefined,
                },
              })
            }
          />{" "}
          Level start
        </label>
        <h3 className={headingClass}>Transformations</h3>
        <label className="flex items-center gap-2 text-sm">
          <input
            type="checkbox"
            checked={block.allowMirror}
            onChange={(e) =>
              change({ ...block, allowMirror: e.target.checked })
            }
          />{" "}
          Allow mirroring
        </label>
        <div className="flex flex-wrap gap-2">
          {[0, 90, 180, 270].map((r) => (
            <label key={r} className="flex items-center gap-1 text-xs">
              <input
                type="checkbox"
                checked={block.rotations.includes(r)}
                onChange={(e) => {
                  const rotations = e.target.checked
                    ? [...block.rotations, r]
                    : block.rotations.filter((a) => a !== r);
                  if (rotations.length) change({ ...block, rotations });
                }}
              />
              {r}°
            </label>
          ))}
        </div>
        {block.geometry.pictures.length > 0 && (
          <p className="text-xs text-secondary">
            Pictures and textures restrict this block to translation.
          </p>
        )}
        <Field label="Include block when">
          <select
            className={selectClass}
            value={block.condition?.variable ?? ""}
            onChange={(e) =>
              change({
                ...block,
                condition: e.target.value
                  ? { variable: e.target.value, equals: "" }
                  : undefined,
              })
            }
          >
            <option value="">Always</option>
            {Object.keys(template.variables).map((v) => (
              <option key={v}>{v}</option>
            ))}
          </select>
        </Field>
        {block.condition && (
          <Field label="Equals">
            <Input
              value={block.condition.equals}
              onChange={(e) =>
                change({
                  ...block,
                  condition: { ...block.condition!, equals: e.target.value },
                })
              }
            />
          </Field>
        )}
      </div>
      <div className="space-y-2">
        <div className="flex items-center justify-between">
          <h3 className={headingClass}>Connections</h3>
          <Button size="sm" onClick={() => onPoint("connection")}>
            Add
          </Button>
        </div>
        {block.connections.map((c, index) => (
          <details key={c.id} className="rounded border border-default p-2">
            <summary className="cursor-pointer text-sm">
              {index + 1}.{" "}
              {template.connectionTypes.find((t) => t.id === c.type)?.name} ·{" "}
              {c.direction}
            </summary>
            <div className="mt-2 space-y-2">
              <Field label="Type">
                <select
                  className={selectClass}
                  value={c.type}
                  onChange={(e) => connection({ ...c, type: e.target.value })}
                >
                  {template.connectionTypes.map((t) => (
                    <option key={t.id} value={t.id}>
                      {t.name}
                    </option>
                  ))}
                </select>
              </Field>
              <Field label="Direction">
                <select
                  className={selectClass}
                  value={c.direction}
                  onChange={(e) =>
                    connection({
                      ...c,
                      direction: e.target.value as Connection["direction"],
                    })
                  }
                >
                  {["input", "output", "both"].map((d) => (
                    <option key={d}>{d}</option>
                  ))}
                </select>
              </Field>
              <div className="grid grid-cols-2 gap-1">
                {c.edge.flatMap((p, i) =>
                  (["x", "y"] as const).map((axis) => (
                    <Numeric
                      key={i + axis}
                      label={`${i + 1} ${axis.toUpperCase()}`}
                      value={p[axis]}
                      onChange={(v) => {
                        const edge = structuredClone(c.edge);
                        edge[i][axis] = v;
                        if (edge[0].x !== edge[1].x || edge[0].y !== edge[1].y)
                          connection({ ...c, edge });
                      }}
                    />
                  )),
                )}
              </div>
              <div className="flex gap-1">
                <Button
                  size="sm"
                  onClick={() =>
                    connection({ ...c, outward: c.outward === 1 ? -1 : 1 })
                  }
                >
                  Flip outward
                </Button>
                <Button size="sm" onClick={() => onPoint("connection", c.id)}>
                  Redraw edge
                </Button>
                <Button size="sm" onClick={() => onRemoveConnection(c.id)}>
                  Delete
                </Button>
              </div>
            </div>
          </details>
        ))}
      </div>
      <div className="space-y-2">
        <div className="flex items-center justify-between">
          <h3 className={headingClass}>Text</h3>
          <Button size="sm" onClick={() => onPoint("text")}>
            Add
          </Button>
        </div>
        {block.text.map((t) => {
          const edit = (patch: Partial<typeof t>) =>
            change({
              ...block,
              text: block.text.map((other) =>
                other.id === t.id ? { ...t, ...patch } : other,
              ),
            });
          return (
            <details key={t.id} className="rounded border border-default p-2">
              <summary className="cursor-pointer text-sm">
                {t.variable || t.text || "Text"}
              </summary>
              <div className="mt-2 space-y-2">
                <Field label="Text">
                  <Input
                    value={t.text}
                    onChange={(e) => edit({ text: e.target.value })}
                  />
                </Field>
                <Field label="Variable">
                  <select
                    className={selectClass}
                    value={t.variable ?? ""}
                    onChange={(e) =>
                      edit({ variable: e.target.value || undefined })
                    }
                  >
                    <option value="">None</option>
                    {Object.keys(template.variables).map((v) => (
                      <option key={v}>{v}</option>
                    ))}
                  </select>
                </Field>
                <div className="grid grid-cols-2 gap-1">
                  <Numeric
                    label="X"
                    value={t.position.x}
                    onChange={(x) => edit({ position: { ...t.position, x } })}
                  />
                  <Numeric
                    label="Y"
                    value={t.position.y}
                    onChange={(y) => edit({ position: { ...t.position, y } })}
                  />
                  <Numeric
                    label="Width"
                    value={t.width}
                    onChange={(v) => edit({ width: Math.max(0.1, v) })}
                  />
                  <Numeric
                    label="Height"
                    value={t.height}
                    onChange={(v) => edit({ height: Math.max(0.1, v) })}
                  />
                  <Numeric
                    label="Font size"
                    value={t.size}
                    onChange={(v) => edit({ size: Math.max(1, v) })}
                  />
                  <Field label="Alignment">
                    <select
                      className={selectClass}
                      value={t.align}
                      onChange={(e) =>
                        edit({ align: e.target.value as typeof t.align })
                      }
                    >
                      {["left", "center", "right"].map((a) => (
                        <option key={a}>{a}</option>
                      ))}
                    </select>
                  </Field>
                </div>
                <Button
                  size="sm"
                  onClick={() =>
                    change({
                      ...block,
                      text: block.text.filter((o) => o.id !== t.id),
                    })
                  }
                >
                  Delete
                </Button>
              </div>
            </details>
          );
        })}
      </div>
      <div className="space-y-2">
        <div className="flex items-center justify-between">
          <h3 className={headingClass}>Conditional elements</h3>
          <Button size="sm" onClick={() => onPoint("killer")}>
            Add killer
          </Button>
          <Button
            size="sm"
            onClick={() =>
              change({
                ...block,
                conditional: [
                  ...block.conditional,
                  {
                    id: id(),
                    condition: {
                      variable: Object.keys(template.variables)[0] ?? "",
                      equals: "",
                    },
                    geometry: emptyGeometry(),
                  },
                ],
              })
            }
          >
            Add
          </Button>
        </div>
        {block.conditional.map((c) => {
          const edit = (patch: Partial<typeof c>) =>
            change({
              ...block,
              conditional: block.conditional.map((o) =>
                o.id === c.id ? { ...c, ...patch } : o,
              ),
            });
          return (
            <details key={c.id} className="rounded border border-default p-2">
              <summary className="cursor-pointer text-sm">
                {c.condition.variable} = {c.condition.equals || "…"}
              </summary>
              <div className="mt-2 space-y-2">
                <Field label="Variable">
                  <Input
                    value={c.condition.variable}
                    onChange={(e) =>
                      edit({
                        condition: { ...c.condition, variable: e.target.value },
                      })
                    }
                  />
                </Field>
                <Button
                  variant="accent"
                  size="sm"
                  onClick={() => onEditConditional(c.id)}
                >
                  Edit geometry
                </Button>
                <Field label="Equals">
                  <Input
                    value={c.condition.equals}
                    onChange={(e) =>
                      edit({
                        condition: { ...c.condition, equals: e.target.value },
                      })
                    }
                  />
                </Field>
                <Button
                  size="sm"
                  onClick={() =>
                    change({
                      ...block,
                      conditional: block.conditional.filter(
                        (o) => o.id !== c.id,
                      ),
                    })
                  }
                >
                  Delete
                </Button>
              </div>
            </details>
          );
        })}
      </div>
    </div>
  );
}
export function Settings({
  template,
  change,
}: {
  template: BearTemplate;
  change: (d: BearTemplate) => void;
}) {
  return (
    <div className="space-y-4">
      <h3 className={headingClass}>Level settings</h3>
      {(["lgr", "ground", "sky"] as const).map((k) => (
        <Field key={k} label={k}>
          <Input
            value={template.settings[k]}
            onChange={(e) =>
              change({
                ...template,
                settings: { ...template.settings, [k]: e.target.value },
              })
            }
          />
        </Field>
      ))}
      <h3 className={headingClass}>Variables</h3>
      <ValueFields
        values={template.variables}
        onChange={(variables) => change({ ...template, variables })}
      />
      <div className="flex items-center justify-between">
        <h3 className={headingClass}>Connection types</h3>
        <Button
          size="sm"
          onClick={() =>
            change({
              ...template,
              connectionTypes: [
                ...template.connectionTypes,
                { id: id(), name: "Type", compatibleWith: [] },
              ],
            })
          }
        >
          Add
        </Button>
      </div>
      {template.connectionTypes.map((t) => (
        <div key={t.id} className="space-y-1 rounded border border-default p-2">
          <Input
            aria-label="Type name"
            value={t.name}
            onChange={(e) =>
              change({
                ...template,
                connectionTypes: template.connectionTypes.map((o) =>
                  o.id === t.id ? { ...t, name: e.target.value } : o,
                ),
              })
            }
          />
          {template.connectionTypes
            .filter((o) => o.id !== t.id)
            .map((o) => (
              <label key={o.id} className="flex items-center gap-1 text-xs">
                <input
                  type="checkbox"
                  checked={
                    t.compatibleWith.includes(o.id) &&
                    o.compatibleWith.includes(t.id)
                  }
                  onChange={(e) => {
                    const checked = e.target.checked;
                    change({
                      ...template,
                      connectionTypes: template.connectionTypes.map((a) =>
                        a.id === t.id || a.id === o.id
                          ? {
                              ...a,
                              compatibleWith: checked
                                ? [
                                    ...new Set([
                                      ...a.compatibleWith,
                                      a.id === t.id ? o.id : t.id,
                                    ]),
                                  ]
                                : a.compatibleWith.filter(
                                    (r) => r !== (a.id === t.id ? o.id : t.id),
                                  ),
                            }
                          : a,
                      ),
                    });
                  }}
                />{" "}
                {o.name}
              </label>
            ))}
        </div>
      ))}
    </div>
  );
}
export function GeneratorPanel({
  template,
  change,
  generate,
}: {
  template: BearTemplate;
  change: (d: BearTemplate) => void;
  generate: () => void;
}) {
  const config = template.generator;
  const set = (generator: BearTemplate["generator"]) =>
    change({ ...template, generator });
  return (
    <div className="space-y-3">
      <Numeric
        label="Seed"
        value={config.seed}
        onChange={(seed) => set({ ...config, seed: Math.trunc(seed) })}
      />
      <div className="flex items-center justify-between">
        <h3 className={headingClass}>Sequence</h3>
        <Button
          size="sm"
          onClick={() =>
            set({
              ...config,
              steps: [
                ...config.steps,
                {
                  blockIds: template.blocks.slice(0, 1).map((b) => b.id),
                  values: {},
                },
              ],
            })
          }
        >
          Add step
        </Button>
      </div>
      {config.steps.map((step, index) => (
        <details
          key={index}
          className="rounded border border-default p-2"
          open={index === config.steps.length - 1 ? true : undefined}
        >
          <summary className="cursor-pointer text-sm">
            Step {index + 1} ·{" "}
            {template.blocks
              .filter((b) => step.blockIds.includes(b.id))
              .map((b) => b.name)
              .join(" / ") || "No blocks"}
          </summary>
          <div className="mt-2 space-y-2">
            <div className="flex flex-col gap-1">
              {template.blocks.map((b) => (
                <label key={b.id} className="flex items-center gap-2 text-sm">
                  <input
                    type="checkbox"
                    checked={step.blockIds.includes(b.id)}
                    onChange={(e) =>
                      set({
                        ...config,
                        steps: config.steps.map((s, i) =>
                          i === index
                            ? {
                                ...s,
                                blockIds: e.target.checked
                                  ? [...s.blockIds, b.id]
                                  : s.blockIds.filter((id) => id !== b.id),
                              }
                            : s,
                        ),
                      })
                    }
                  />
                  {b.name}
                </label>
              ))}
            </div>
            <ValueFields
              values={step.values}
              onChange={(values) =>
                set({
                  ...config,
                  steps: config.steps.map((s, i) =>
                    i === index ? { ...s, values } : s,
                  ),
                })
              }
            />
            <div className="flex gap-1">
              <Button
                size="sm"
                disabled={!index}
                onClick={() => {
                  const steps = [...config.steps];
                  [steps[index - 1], steps[index]] = [
                    steps[index],
                    steps[index - 1],
                  ];
                  set({ ...config, steps });
                }}
              >
                ↑
              </Button>
              <Button
                size="sm"
                disabled={index === config.steps.length - 1}
                onClick={() => {
                  const steps = [...config.steps];
                  [steps[index + 1], steps[index]] = [
                    steps[index],
                    steps[index + 1],
                  ];
                  set({ ...config, steps });
                }}
              >
                ↓
              </Button>
              <Button
                size="sm"
                onClick={() =>
                  set({
                    ...config,
                    steps: config.steps.filter((_, i) => i !== index),
                  })
                }
              >
                Delete
              </Button>
            </div>
          </div>
        </details>
      ))}
      <Button
        variant="accent"
        disabled={!config.steps.length}
        onClick={generate}
      >
        Generate assembly
      </Button>
    </div>
  );
}
