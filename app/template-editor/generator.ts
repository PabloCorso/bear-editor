import {
  allowed,
  attachPosition,
  compatible,
  conflicts,
  getBlock,
  occupied,
} from "./assembly";
import {
  emptyComposition,
  matches,
  type BearTemplate,
  type BlockInstance,
  type Composition,
} from "./document";

/** Bounded backtracking, deterministic candidate order and stable generated IDs. */
export function generateComposition(template: BearTemplate): Composition {
  let seed = template.generator.seed >>> 0;
  const random = () => {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
    return seed / 4294967296;
  };
  function shuffle<T>(items: T[]) {
    const copy = [...items];
    for (let i = copy.length - 1; i > 0; i--) {
      const j = Math.floor(random() * (i + 1));
      [copy[i], copy[j]] = [copy[j], copy[i]];
    }
    return copy;
  }
  let remaining = 3000;
  const steps = template.generator.steps;
  if (!steps.length || steps.length > 100)
    throw new Error("Use 1–100 generator steps.");
  function place(
    composition: Composition,
    index: number,
  ): Composition | undefined {
    if (index === steps.length) return composition;
    if (--remaining <= 0) return;
    const step = steps[index];
    const blocks = shuffle(
      template.blocks.filter(
        (b) =>
          step.blockIds.includes(b.id) &&
          matches(b.condition, { ...template.variables, ...step.values }),
      ),
    );
    for (const block of blocks) {
      const variants = shuffle(
        block.rotations.flatMap((rotation) =>
          (block.allowMirror ? [false, true] : [false]).map((mirrored) => ({
            rotation,
            mirrored,
          })),
        ),
      );
      for (const variant of variants) {
        if (--remaining <= 0) return;
        const instance: BlockInstance = {
          id: `generated-${index}`,
          blockId: block.id,
          position: { x: 0, y: 0 },
          ...variant,
          values: { ...step.values },
        };
        if (!allowed(block, instance)) continue;
        if (!index) {
          const result = place(
            { instances: [instance], connections: [] },
            index + 1,
          );
          if (result) return result;
          continue;
        }
        const previous = composition.instances.at(-1)!;
        for (const a of shuffle(getBlock(template, previous).connections))
          for (const b of shuffle(block.connections)) {
            if (--remaining <= 0) return;
            const from = { instanceId: previous.id, connectionId: a.id },
              to = { instanceId: instance.id, connectionId: b.id };
            if (
              a.direction === "input" ||
              b.direction === "output" ||
              occupied(composition, from) ||
              !compatible(template, a, b)
            )
              continue;
            const position = attachPosition(a, previous, b, instance);
            if (!position) continue;
            const candidate = {
              instances: [...composition.instances, { ...instance, position }],
              connections: [...composition.connections, { from, to }],
            };
            if (conflicts(template, candidate).length) continue;
            const result = place(candidate, index + 1);
            if (result) return result;
          }
      }
    }
  }
  const result = place(emptyComposition(), 0);
  if (!result)
    throw new Error(
      "Couldn’t assemble these steps. Check connections, transformations and level size.",
    );
  return result;
}
