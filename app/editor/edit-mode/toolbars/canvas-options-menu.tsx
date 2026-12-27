import {
  ArrowsOutIcon,
  ArrowsInIcon,
  CaretDownIcon,
  CornersOutIcon,
} from "@phosphor-icons/react/dist/ssr";
import { useEffect, useState } from "react";
import { Button } from "~/components/ui/button";
import { Icon } from "~/components/ui/icon";
import { ToolbarButton } from "~/components/ui/toolbar";
import {
  Tooltip,
  TooltipContent,
  TooltipTrigger,
} from "~/components/ui/tooltip";
import {
  Popover,
  PopoverClose,
  PopoverContent,
  PopoverTrigger,
} from "~/components/ui/popover";
import { Switch } from "~/components/ui/switch";
import { useEditor, useEditorActions } from "~/editor/use-editor-store";
import { GridMenuGroup } from "./grid-menu";
import { FIT_TO_VIEW_SHORTCUT } from "./keyboard-shortcuts";

export function CanvasOptionsMenu() {
  const { triggerFitToView, setShowLegacyScanlines } = useEditorActions();
  const experimentalPolygonTools = useEditor(
    (state) => state.experimentalPolygonTools,
  );
  const showLegacyScanlines = useEditor((state) => state.showLegacyScanlines);
  const [fullscreen, setFullscreen] = useState(false);
  const [fullscreenEnabled, setFullscreenEnabled] = useState(false);

  useEffect(() => {
    const sync = () => {
      setFullscreen(document.fullscreenElement !== null);
      setFullscreenEnabled(document.fullscreenEnabled);
    };
    sync();
    document.addEventListener("fullscreenchange", sync);
    return () => document.removeEventListener("fullscreenchange", sync);
  }, []);

  async function toggleFullscreen() {
    try {
      if (document.fullscreenElement) await document.exitFullscreen();
      else await document.documentElement.requestFullscreen();
    } catch (error) {
      alert(
        error instanceof Error
          ? error.message
          : "Could not change full screen mode.",
      );
    }
  }

  return (
    <Popover modal={true}>
      <Tooltip>
        <TooltipTrigger>
          <PopoverTrigger>
            <ToolbarButton
              aria-label="Canvas options"
              className="gap-1 p-2"
              iconOnly={false}
              iconBefore={<CornersOutIcon />}
              iconAfter={
                <Icon size="xs">
                  <CaretDownIcon />
                </Icon>
              }
            />
          </PopoverTrigger>
        </TooltipTrigger>
        <TooltipContent side="top">Canvas options</TooltipContent>
      </Tooltip>
      <PopoverContent
        side="top"
        align="end"
        collisionPadding={16}
        aria-label="Canvas options"
        positionerClassName="z-60"
        className="max-h-[var(--available-height)] min-w-48 overflow-y-auto rounded-md border border-default bg-screen p-1 shadow-md outline-hidden"
      >
        <GridMenuGroup />
        {experimentalPolygonTools && (
          <>
            <div className="-mx-1 my-1 h-px bg-[var(--border-separator)]" />
            <label className="flex items-center justify-between gap-2 px-2 py-1.5 text-sm">
              <span>Legacy ground/sky rendering</span>
              <Switch
                checked={showLegacyScanlines}
                onCheckedChange={setShowLegacyScanlines}
              />
            </label>
          </>
        )}
        {(fullscreenEnabled || fullscreen) && (
          <>
            <div className="-mx-1 my-1 h-px bg-[var(--border-separator)]" />
            <PopoverClose>
              <Button
                type="button"
                className="h-auto w-full justify-start gap-1.5 rounded-xs px-2 py-1.5 font-normal"
                iconBefore={fullscreen ? <ArrowsInIcon /> : <ArrowsOutIcon />}
                onClick={() => void toggleFullscreen()}
              >
                {fullscreen ? "Exit full screen" : "Enter full screen"}
              </Button>
            </PopoverClose>
          </>
        )}
        <div className="-mx-1 my-1 h-px bg-[var(--border-separator)]" />
        <PopoverClose>
          <Button
            type="button"
            className="h-auto w-full justify-start gap-1.5 rounded-xs px-2 py-1.5 font-normal"
            iconBefore={<CornersOutIcon />}
            aria-keyshortcuts={FIT_TO_VIEW_SHORTCUT}
            onClick={triggerFitToView}
          >
            Fit to view
            <span className="ml-auto pl-2 text-xs text-white/45">
              {FIT_TO_VIEW_SHORTCUT}
            </span>
          </Button>
        </PopoverClose>
      </PopoverContent>
    </Popover>
  );
}
