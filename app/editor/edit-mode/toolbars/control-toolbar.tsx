import React from "react";
import { AiGuideControl } from "./ai-guide-control";
import { isPolygonBooleanTool } from "../tools/polygon-boolean-tool";
import { HandIcon } from "@phosphor-icons/react/dist/ssr";
import { ShapeToolControl } from "./shape-tool-control";
import { TextToolControl } from "./text-tool-control";
import { ToolControlButton, type ToolControlButtonProps } from "./tool";
import {
  defaultToolOrder,
  defaultTools,
  type ToolMeta,
} from "~/editor/edit-mode/tools/default-tools";
import {
  Toolbar,
  ToolbarSeparator,
  type ToolbarProps,
} from "~/components/ui/toolbar";
import { useLgrAssets } from "~/components/use-lgr-assets";
import { AppleToolControl } from "./apple-tool-control";
import { ColorToolControl } from "./color-tool-control";
import { PictureToolControl } from "./picture-tool-control";
import { TextureToolControl } from "./texture-tool-control";
import { VertexToolControl } from "./vertex-tool-control";
import { cn } from "~/utils/misc";
import { SelectToolControl } from "./select-tool-control";
import { useEditorRegisteredTools } from "~/editor/use-editor-store";

const SPRITE_TOOL_IDS = new Set<string>([
  defaultTools.apple.id,
  defaultTools.killer.id,
  defaultTools.flower.id,
  defaultTools.picture.id,
  defaultTools.color.id,
  defaultTools.texture.id,
  defaultTools.textureFill.id,
  defaultTools.pictureFill.id,
  defaultTools.colorFill.id,
]);

type ControlToolbarProps = ToolbarProps & {
  renderTool?: (tool: ToolMeta) => React.ReactNode;
  auxiliaryTools?: React.ReactNode;
  extraNavigationToolIds?: string[];
};

export function ControlToolbar({
  className,
  renderTool,
  auxiliaryTools,
  extraNavigationToolIds = [],
  ...props
}: ControlToolbarProps) {
  const toolMetas = useEditorRegisteredTools();
  const { isLoaded: areSpritesReady } = useLgrAssets();
  const orderedTools = sortToolMetas(
    toolMetas.length > 0 ? toolMetas : Object.values(defaultTools),
  );
  const navigationToolIds = new Set<string>([
    defaultTools.select.id,
    defaultTools.hand.id,
    ...extraNavigationToolIds,
  ]);
  const navigationTools = orderedTools.filter((tool) =>
    navigationToolIds.has(tool.id),
  );
  const drawingTools = orderedTools.filter(
    (tool) =>
      !navigationTools.some(
        (navigationTool) => navigationTool.id === tool.id,
      ) &&
      !isPolygonBooleanTool(tool.id) &&
      tool.id !== defaultTools.hiddenPassage.id &&
      tool.id !== "killer" &&
      tool.id !== "flower" &&
      tool.id !== defaultTools.textureFill.id &&
      tool.id !== defaultTools.pictureFill.id &&
      tool.id !== defaultTools.colorFill.id,
  );

  return (
    <Toolbar
      orientation="vertical"
      className={cn(
        "pointer-events-auto max-h-full gap-2 overflow-x-hidden overflow-y-auto [scrollbar-width:thin]",
        className,
      )}
      {...props}
    >
      {navigationTools.map((tool) => (
        <React.Fragment key={tool.id}>
          {renderTool?.(tool) ?? (
            <RegisteredToolControl
              meta={tool}
              tooltipSide="right"
              disabled={SPRITE_TOOL_IDS.has(tool.id) && !areSpritesReady}
            />
          )}
        </React.Fragment>
      ))}

      {drawingTools.length > 0 && <ToolbarSeparator />}

      {drawingTools.map((tool) => (
        <React.Fragment key={tool.id}>
          {renderTool?.(tool) ?? (
            <RegisteredToolControl
              meta={tool}
              tooltipSide="right"
              disabled={SPRITE_TOOL_IDS.has(tool.id) && !areSpritesReady}
            />
          )}
        </React.Fragment>
      ))}
      {auxiliaryTools === undefined ? (
        <>
          <ToolbarSeparator />
          <AiGuideControl />
        </>
      ) : (
        auxiliaryTools
      )}
    </Toolbar>
  );
}

function RegisteredToolControl({
  meta,
  ...props
}: ToolControlButtonProps & { meta: ToolMeta }) {
  if (meta.id === defaultTools.select.id) {
    return <SelectToolControl {...props} />;
  }
  if (meta.id === defaultTools.hand.id) {
    return <HandToolControl {...props} />;
  }
  if (meta.id === defaultTools.vertex.id) {
    return <VertexToolControl {...props} />;
  }
  if (meta.id === defaultTools.text.id) return <TextToolControl {...props} />;
  if (meta.id === defaultTools.shape.id) return <ShapeToolControl {...props} />;
  if (meta.id === defaultTools.apple.id) {
    return <AppleToolControl {...props} />;
  }
  if (meta.id === defaultTools.picture.id) {
    return <PictureToolControl {...props} />;
  }
  if (meta.id === defaultTools.color.id) {
    return <ColorToolControl {...props} />;
  }
  if (meta.id === defaultTools.texture.id) {
    return <TextureToolControl {...props} />;
  }

  return (
    <ToolControlButton
      id={meta.id}
      name={meta.name}
      shortcut={meta.shortcut}
      {...props}
    >
      <GenericToolGlyph label={meta.name} />
    </ToolControlButton>
  );
}

function HandToolControl(props: ToolControlButtonProps) {
  return (
    <ToolControlButton {...defaultTools.hand} {...props}>
      <HandIcon weight="light" />
    </ToolControlButton>
  );
}

function GenericToolGlyph({ label }: { label: string }) {
  const letters = label
    .split(/\s+/)
    .map((part) => part[0] ?? "")
    .join("")
    .slice(0, 2)
    .toUpperCase();

  return (
    <span className="inline-flex h-4 w-4 items-center justify-center text-[10px] font-semibold">
      {letters || "?"}
    </span>
  );
}

function sortToolMetas(toolMetas: ToolMeta[]) {
  const orderMap = new Map(defaultToolOrder.map((id, index) => [id, index]));

  return [...toolMetas].sort((left, right) => {
    const leftIndex = orderMap.get(left.id);
    const rightIndex = orderMap.get(right.id);

    if (leftIndex != null && rightIndex != null) {
      return leftIndex - rightIndex;
    }
    if (leftIndex != null) return -1;
    if (rightIndex != null) return 1;

    return left.name.localeCompare(right.name);
  });
}
