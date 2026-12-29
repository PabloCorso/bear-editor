import {
  CaretDownIcon,
  FilePlusIcon,
  FolderOpenIcon,
  FloppyDiskIcon,
  FileArrowDownIcon,
  GearIcon,
  ArrowLeftIcon,
  PuzzlePieceIcon,
  BoundingBoxIcon,
  PlayIcon,
  SparkleIcon,
  SquaresFourIcon,
  InfoIcon,
} from "@phosphor-icons/react/dist/ssr";
import { Link } from "react-router";
import { Logo } from "~/components/logo";
import { Icon } from "~/components/ui/icon";
import { ToolbarButton, ToolbarSeparator } from "~/components/ui/toolbar";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "~/components/ui/dropdown-menu";
import {
  Tooltip,
  TooltipContent,
  TooltipTrigger,
} from "~/components/ui/tooltip";
import { Input } from "~/components/ui/input";
import { ToolButton } from "~/components/tool-button";
import { HeaderToolbarLayout } from "~/editor/edit-mode/toolbars/header-layout";
import { LevelVisibilityControl } from "~/editor/edit-mode/toolbars/level-visibility-control";
import { LayersControl } from "~/editor/edit-mode/toolbars/layers-panel";
import { LevelPropertiesControl } from "~/editor/edit-mode/toolbars/level-properties-control";

type Props = {
  name: string;
  dirty: boolean;
  assembly: boolean;
  busy: boolean;
  canPlay: boolean;
  canGenerate: boolean;
  onName: (name: string) => void;
  onNew: () => void;
  onOpen: () => void;
  onSave: () => void;
  onImport: () => void;
  onExample: () => void;
  onSettings: () => void;
  onGenerator: () => void;
  onAssembly: (value: boolean) => void;
  onPlay: () => void;
  onGenerate: () => void;
  onClear: () => void;
  hasInstances: boolean;
  blockPicker: React.ReactNode;
  inspector: React.ReactNode;
};
export function TemplateHeader(p: Props) {
  const menu = (
    <DropdownMenu>
      <Tooltip>
        <TooltipTrigger>
          <DropdownMenuTrigger>
            <ToolbarButton
              className="relative w-14 gap-0"
              aria-label="Main menu"
            >
              <Logo className="isolate size-8" />
              <Icon size="xs">
                <CaretDownIcon />
              </Icon>
            </ToolbarButton>
          </DropdownMenuTrigger>
        </TooltipTrigger>
        <TooltipContent side="bottom">Main menu</TooltipContent>
      </Tooltip>
      <DropdownMenuContent collisionPadding={16}>
        <DropdownMenuItem iconBefore={<FilePlusIcon />} onClick={p.onNew}>
          New template
        </DropdownMenuItem>
        <DropdownMenuItem iconBefore={<FolderOpenIcon />} onClick={p.onOpen}>
          Open…
        </DropdownMenuItem>
        <DropdownMenuItem iconBefore={<FloppyDiskIcon />} onClick={p.onSave}>
          Save
        </DropdownMenuItem>
        <DropdownMenuSeparator />
        <DropdownMenuItem
          iconBefore={<FileArrowDownIcon />}
          onClick={p.onImport}
        >
          Import level…
        </DropdownMenuItem>
        <DropdownMenuItem
          iconBefore={<PuzzlePieceIcon />}
          onClick={p.onExample}
        >
          Quiz example
        </DropdownMenuItem>
        <DropdownMenuItem iconBefore={<SparkleIcon />} onClick={p.onGenerator}>
          Generator
        </DropdownMenuItem>
        {p.assembly && (
          <DropdownMenuItem disabled={!p.hasInstances} onClick={p.onClear}>
            Clear assembly
          </DropdownMenuItem>
        )}
        <DropdownMenuSeparator />
        <DropdownMenuItem iconBefore={<GearIcon />} onClick={p.onSettings}>
          Template properties
        </DropdownMenuItem>
        <DropdownMenuItem
          iconBefore={<ArrowLeftIcon />}
          render={<Link to="/" />}
        >
          Level editor
        </DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  );
  const left = (
    <>
      {menu}
      <LevelVisibilityControl />
      {!p.assembly && <LayersControl />}
      {p.blockPicker}
    </>
  );
  const center = (
    <>
      <LevelPropertiesControl
        detailsOpen={false}
        onOpenDetails={p.onSettings}
      />
      <div className="relative flex w-48 min-w-0 flex-1">
        <Input
          aria-label="Template name"
          className="w-full min-w-0 flex-1 px-3 pr-5"
          value={p.name}
          onChange={(e) => p.onName(e.target.value)}
        />
        {p.dirty && (
          <span
            aria-label="Unsaved changes"
            className="absolute top-1/2 right-2 size-1.5 -translate-y-1/2 rounded-full bg-[var(--primary)]"
          />
        )}
      </div>
      {p.inspector}
    </>
  );
  const right = (
    <>
      <ToolButton
        name="Author"
        aria-pressed={!p.assembly}
        className={!p.assembly ? "bg-primary-hover/50" : ""}
        onClick={() => p.onAssembly(false)}
      >
        <BoundingBoxIcon />
      </ToolButton>
      <ToolButton
        name="Assemble"
        aria-pressed={p.assembly}
        className={p.assembly ? "bg-primary-hover/50" : ""}
        onClick={() => p.onAssembly(true)}
      >
        <PuzzlePieceIcon />
      </ToolButton>
      <ToolbarSeparator />
      <ToolButton name="Generator" onClick={p.onGenerator}>
        <SparkleIcon />
      </ToolButton>
      <ToolButton
        name="Playtest"
        disabled={!p.canPlay || p.busy}
        onClick={p.onPlay}
      >
        <PlayIcon weight="fill" />
      </ToolButton>
      {p.assembly && (
        <ToolButton
          name="Generate level"
          disabled={!p.canGenerate || p.busy}
          onClick={p.onGenerate}
        >
          <FileArrowDownIcon />
        </ToolButton>
      )}
    </>
  );
  return (
    <HeaderToolbarLayout
      left={left}
      center={center}
      right={right}
      fileName={
        <div className="pointer-events-none mt-1 flex justify-center text-xs text-white/70">
          {p.name || "Untitled"}.bear
        </div>
      }
    />
  );
}
export function InspectorIcon() {
  return <InfoIcon />;
}
export function BlocksIcon() {
  return <SquaresFourIcon />;
}
