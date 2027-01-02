import { Switch } from "~/components/ui/switch";
import { defaultGridSettings } from "~/editor/grid";
import {
  DEFAULT_LEVEL_TITLE,
  LEVEL_TITLE_MAX_LENGTH,
} from "~/editor/helpers/level-title";
import { ToolSettingsPanel } from "./tool-settings";
import { Input } from "~/components/ui/input";
import { NumberInput } from "~/components/ui/number-input";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectTriggerIcon,
  SelectValue,
} from "~/components/ui/select";
import {
  useEffect,
  useId,
  useRef,
  useState,
  useSyncExternalStore,
  type ChangeEvent,
  type ReactNode,
} from "react";
import { EditorEngine } from "~/editor/edit-mode/engine/editor-engine";
import {
  useVertexEdgeClickPreference,
  usePlayModeZoom,
  usePlaySettings,
  useEditorStore,
  useEditor,
} from "~/editor/use-editor-store";
import { createEditorStore } from "~/editor/editor-store";
import {
  useCustomDefaultLevelTemplate,
  useDefaultLevelPreset,
  useSetDefaultLevelPreset,
  useSetCustomDefaultLevelTemplate,
} from "~/editor/edit-mode/default-level-preset";
import {
  editorLevelFromFile,
  getDefaultLevel,
  type DefaultLevelPreset,
} from "~/editor/helpers/level-parser";
import type { EditorLevel } from "~/editor/elma-types";
import { defaultLevelVisibility } from "~/editor/level-visibility";
import { defaultAutoGrassOptions } from "~/editor/helpers/auto-grass";
import { getFileHandle } from "~/editor/helpers/file-system-access";
import {
  Dialog,
  DialogBody,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
  type DialogProps,
} from "../../components/ui/dialog";
import {
  Tabs,
  TabsContent,
  TabsList,
  TabsTrigger,
} from "../../components/ui/tabs";
import {
  defaultCameraNavigation,
  MAX_WHEEL_ZOOM_SPEED,
  MIN_WHEEL_ZOOM_SPEED,
  type PictureSelectionMode,
  type VertexEdgeClickBehavior,
} from "~/editor/editor-preference-types";
import { cn, useModifier } from "~/utils/misc";
import {
  DEFAULT_PLAY_MODE_ZOOM,
  PLAY_MODE_MAX_ZOOM,
  PLAY_MODE_MIN_ZOOM,
  defaultPlaySettings,
  MAX_PLAY_FPS_LIMIT,
  MIN_PLAY_FPS_LIMIT,
  type PlayRunEndBehavior,
  type PlayKeyBindings,
} from "~/editor/play-mode/play-settings";
import { Button } from "../../components/ui/button";
import { formatShortcutCode } from "./toolbars/keyboard-shortcuts";
import {
  ArrowCounterClockwiseIcon,
  CheckIcon,
  FolderIcon,
  InfoIcon,
  PlusIcon,
  XIcon,
} from "@phosphor-icons/react/dist/ssr";
import datGif from "~/assets/dat.gif";
import {
  Tooltip,
  TooltipContent,
  TooltipTrigger,
} from "~/components/ui/tooltip";
import { useLgrAssets } from "~/components/use-lgr-assets";

const LEVEL_PRESETS: Array<{
  id: DefaultLevelPreset;
  label: string;
}> = [{ id: "default", label: "Default" }];

const playRunEndBehaviors: Array<{
  id: PlayRunEndBehavior;
  label: string;
}> = [
  {
    id: "pause",
    label: "Pause",
  },
  {
    id: "restart",
    label: "Restart",
  },
  {
    id: "exit",
    label: "Exit",
  },
];

export type SettingsTab = "general" | "tools" | "play" | "default-level";

export function SettingsDialog({
  highlightLevelFolder = false,
  initialTab = "general",
  ...props
}: DialogProps & { highlightLevelFolder?: boolean; initialTab?: SettingsTab }) {
  return (
    <Dialog {...props}>
      <DialogContent
        className="sm:max-w-3xl"
        initialFocus={
          highlightLevelFolder
            ? () => document.getElementById("settings-level-folder") ?? true
            : undefined
        }
      >
        <SettingsPanel
          key={highlightLevelFolder ? "level-folder" : initialTab}
          initialTab={initialTab}
          highlightLevelFolder={highlightLevelFolder}
        />
      </DialogContent>
    </Dialog>
  );
}

export function PlaySettingsDialog(props: DialogProps) {
  return (
    <Dialog {...props}>
      <DialogContent className="sm:max-w-3xl">
        <DialogHeader showCloseButton className="pb-4">
          <DialogTitle>Play settings</DialogTitle>
        </DialogHeader>
        <DialogDescription className="sr-only">
          Play mode settings
        </DialogDescription>
        <DialogBody className="pt-2 pb-6">
          <PlaySettingsPanel />
        </DialogBody>
      </DialogContent>
    </Dialog>
  );
}

export function SettingsPanel({
  highlightLevelFolder = false,
  initialTab = "general",
}: { highlightLevelFolder?: boolean; initialTab?: SettingsTab } = {}) {
  const [activeTab, setActiveTab] = useState(initialTab);

  return (
    <Tabs value={activeTab} onValueChange={setActiveTab} className="min-w-0">
      <>
        <DialogHeader showCloseButton className="pb-4 pl-3.5">
          <DialogTitle className="sr-only">Settings</DialogTitle>
          <TabsList className="max-[360px]:gap-0">
            <TabsTrigger value="general" className="max-[360px]:text-xs">
              Settings
            </TabsTrigger>
            <TabsTrigger value="play" className="max-[360px]:text-xs">
              Play
            </TabsTrigger>
            <TabsTrigger value="default-level" className="max-[360px]:text-xs">
              Preferences
            </TabsTrigger>
            <TabsTrigger value="tools" className="max-[360px]:text-xs">
              Tools
            </TabsTrigger>
          </TabsList>
        </DialogHeader>
        <DialogDescription className="sr-only">
          Application settings
        </DialogDescription>
        <DialogBody
          className={cn("pt-2", activeTab === "general" ? "pb-2.5" : "pb-6")}
        >
          <GeneralSettingsPanel highlightLevelFolder={highlightLevelFolder} />

          <TabsContent value="play" className="flex flex-col gap-4">
            <PlaySettingsPanel />
          </TabsContent>

          <PreferencesSettingsPanel />
          <TabsContent value="tools">
            <ToolSettingsPanel />
          </TabsContent>
        </DialogBody>
      </>
    </Tabs>
  );
}

function SettingsSectionHeading({
  id,
  title,
  description,
  children,
  className,
}: {
  id?: string;
  title: string;
  description?: string;
  children?: ReactNode;
  className?: string;
}) {
  return (
    <div className={cn("flex flex-col gap-1", className)}>
      <div className="flex items-center gap-1">
        <h2 id={id} className="text-base font-medium">
          {title}
        </h2>
        {children}
      </div>
      {description && <p className="text-sm text-secondary">{description}</p>}
    </div>
  );
}

function GeneralSettingsPanel({
  highlightLevelFolder,
}: {
  highlightLevelFolder: boolean;
}) {
  const levelFolder = useEditor((state) => state.levelFolder);
  const folderRevision = useSyncExternalStore(
    levelFolder.subscribe,
    levelFolder.getSnapshot,
    () => 0,
  );
  const levelFolderName = levelFolder.name;
  const [connectedFolderRevision, setConnectedFolderRevision] =
    useState<number>();
  const [levelFolderError, setLevelFolderError] = useState<string>();
  const lgrAssets = useLgrAssets();
  useEffect(() => {
    let cancelled = false;
    async function refreshAccess() {
      try {
        const granted = await levelFolder.hasAccess();
        if (!cancelled)
          setConnectedFolderRevision(granted ? folderRevision : undefined);
      } catch {
        if (!cancelled) setConnectedFolderRevision(undefined);
      }
    }
    void refreshAccess();
    window.addEventListener("focus", refreshAccess);
    return () => {
      cancelled = true;
      window.removeEventListener("focus", refreshAccess);
    };
  }, [levelFolder, folderRevision]);
  const levelFolderNeedsAccess =
    !!levelFolderName && connectedFolderRevision !== folderRevision;
  async function manageLevelFolder(action: () => Promise<unknown>) {
    setLevelFolderError(undefined);
    try {
      await action();
    } catch (error) {
      setLevelFolderError(
        error instanceof Error
          ? error.message
          : "Could not access the level folder.",
      );
    }
  }
  const [desktopVersion, setDesktopVersion] = useState<string | null>(null);
  useEffect(() => {
    void window.bearDesktop?.appVersion().then(setDesktopVersion);
  }, []);
  const canPickFolder =
    typeof window !== "undefined" &&
    typeof window.showDirectoryPicker === "function";

  return (
    <TabsContent value="general" className="flex flex-col gap-6">
      <section
        aria-labelledby="folders-heading"
        className="flex flex-col gap-3"
      >
        <SettingsSectionHeading
          id="folders-heading"
          title="Elasto Mania folders"
        >
          <Tooltip>
            <TooltipTrigger>
              <button
                type="button"
                aria-label="About folders and browser support"
                className="flex size-6 cursor-pointer items-center justify-center rounded-md text-secondary transition-colors hover:bg-primary hover:text-primary focus-visible:focus-ring"
              >
                <InfoIcon aria-hidden className="size-4" />
              </button>
            </TooltipTrigger>
            <TooltipContent className="max-w-96 text-pretty" side="top">
              Choose your lev folder to browse levels and your lgr folder to use
              its graphics. Folder access requires the desktop app or a
              supported browser such as Chrome or Edge. Other browsers download
              levels and let you import individual LGR files.
            </TooltipContent>
          </Tooltip>
        </SettingsSectionHeading>

        <div className="flex flex-col gap-3">
          {[
            {
              id: "level",
              title: "Level folder",
              name: levelFolderName,
              pick: () => manageLevelFolder(() => levelFolder.pickFolder()),
              forget: () => manageLevelFolder(() => levelFolder.forget()),
              needsAccess: levelFolderNeedsAccess,
              reconnect: () =>
                manageLevelFolder(async () => {
                  if (!(await levelFolder.ensureAccess()))
                    throw new Error(
                      "Allow read access to use the level folder.",
                    );
                  setConnectedFolderRevision(levelFolder.getSnapshot());
                }),
            },
            {
              id: "lgr",
              title: "LGR folder",
              name: lgrAssets.folderName,
              pick: lgrAssets.pickFolder,
              forget: lgrAssets.forgetFolder,
              needsAccess: lgrAssets.folderNeedsAccess,
              reconnect: lgrAssets.reconnectFolder,
            },
          ].map((folder) => (
            <div key={folder.id} className="flex min-w-0 flex-col gap-1.5">
              <div className="flex h-6 items-center justify-between gap-2">
                <label
                  htmlFor={`settings-${folder.id}-folder`}
                  className="text-sm font-medium"
                >
                  {folder.title}
                </label>
                {canPickFolder && folder.name && (
                  <Tooltip>
                    <TooltipTrigger>
                      <Button
                        type="button"
                        aria-label={`Reset ${folder.title === "LGR folder" ? "LGR" : "level"} folder`}
                        className="h-6 px-2"
                        size="sm"
                        iconBefore={<ArrowCounterClockwiseIcon aria-hidden />}
                        onClick={() => void folder.forget()}
                      >
                        Reset
                      </Button>
                    </TooltipTrigger>
                    <TooltipContent>
                      Forget folder. Your files stay on your device.
                    </TooltipContent>
                  </Tooltip>
                )}
              </div>
              <div className="flex min-w-0 items-center gap-2">
                <button
                  id={`settings-${folder.id}-folder`}
                  type="button"
                  disabled={!canPickFolder}
                  onClick={() => void folder.pick()}
                  aria-label={`${folder.name ? "Change" : "Choose"} ${folder.id === "lgr" ? "LGR" : "level"} folder${folder.name ? `: ${folder.name}` : ""}`}
                  title={folder.name || undefined}
                  className={cn(
                    "group relative flex min-w-0 flex-1 cursor-pointer items-center gap-2.5 rounded-lg border border-separator bg-primary/30 px-3 py-2.5 text-left transition-colors hover:border-accent/60 hover:bg-primary/70 focus-visible:focus-ring disabled:cursor-default disabled:opacity-50",
                    folder.id === "level" &&
                      highlightLevelFolder &&
                      !folder.name &&
                      "after:pointer-events-none after:absolute after:-inset-px after:rounded-[inherit] after:border after:border-accent after:bg-(--primary)/12 after:opacity-0 after:shadow-[0_0_16px_color-mix(in_srgb,var(--primary)_20%,transparent)] motion-safe:after:animate-folder-highlight",
                  )}
                >
                  <FolderIcon
                    aria-hidden
                    className="size-5 shrink-0 text-secondary"
                  />
                  <span
                    className={cn(
                      "min-w-0 flex-1 truncate text-sm",
                      !folder.name && "text-secondary",
                    )}
                  >
                    {canPickFolder
                      ? folder.name || "Choose folder"
                      : "Folder access unavailable"}
                  </span>
                  {folder.name && !folder.needsAccess && (
                    <CheckIcon
                      aria-hidden
                      className="size-4 shrink-0 text-green-500"
                    />
                  )}
                </button>
                {canPickFolder && folder.needsAccess && (
                  <Button
                    type="button"
                    size="sm"
                    onClick={() => void folder.reconnect()}
                  >
                    Reconnect
                  </Button>
                )}
              </div>
            </div>
          ))}
        </div>
        {levelFolderError && (
          <p className="text-sm text-secondary">{levelFolderError}</p>
        )}
        {lgrAssets.folderError && (
          <p className="text-sm text-secondary">{lgrAssets.folderError}</p>
        )}
      </section>

      <footer className="-mr-2.5 flex flex-wrap items-center justify-end gap-x-4 gap-y-2">
        <p className="flex items-center gap-1.5 text-sm whitespace-nowrap text-secondary">
          <span className="font-medium text-primary">Bear Level Editor</span>
          {desktopVersion && <span>{desktopVersion}</span>}
          <span>by Pab</span>
          <img
            src={datGif}
            alt=""
            draggable={false}
            className="h-3 w-auto shrink-0 rounded-sm"
          />
        </p>
      </footer>
    </TabsContent>
  );
}

const mouseWheelOptions = [
  { value: "zoom", label: "Zoom" },
  { value: "pan", label: "Pan" },
] as const;

function CameraNavigationSettings() {
  const { mouseWheel, wheelZoomSpeed } = useEditor(
    (state) => state.cameraNavigation,
  );
  const setCameraNavigation = useEditor(
    (state) => state.actions.setCameraNavigation,
  );

  return (
    <section className="flex flex-col gap-3">
      <SettingsSectionHeading title="Canvas navigation" />
      <div className="flex flex-col gap-3">
        <div className="flex items-center justify-between gap-3">
          <span id="mouse-wheel-label" className="text-sm">
            Mouse wheel
          </span>
          <Select
            value={mouseWheel}
            items={mouseWheelOptions}
            onValueChange={(value) => {
              if (value) setCameraNavigation({ mouseWheel: value });
            }}
          >
            <SelectTrigger
              aria-labelledby="mouse-wheel-label"
              className="h-9 w-32 min-w-0 px-3 font-normal"
            >
              <SelectValue />
              <SelectTriggerIcon />
            </SelectTrigger>
            <SelectContent>
              {mouseWheelOptions.map(({ value, label }) => (
                <SelectItem key={value} value={value}>
                  {label}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>
        <div className="flex flex-wrap items-center justify-between gap-3">
          <label htmlFor="wheel-zoom-speed" className="text-sm">
            Mouse wheel zoom speed
          </label>
          <div className="flex items-center gap-2">
            <input
              id="wheel-zoom-speed"
              type="range"
              min={MIN_WHEEL_ZOOM_SPEED}
              max={MAX_WHEEL_ZOOM_SPEED}
              step={0.25}
              value={wheelZoomSpeed}
              aria-valuetext={`${wheelZoomSpeed} times the original speed`}
              className="w-32 cursor-pointer accent-blue-500 focus-visible:focus-ring"
              onChange={(event) =>
                setCameraNavigation({
                  wheelZoomSpeed: event.currentTarget.valueAsNumber,
                })
              }
            />
            <span className="w-10 text-right text-xs tabular-nums">
              {wheelZoomSpeed}×
            </span>
            <Button
              type="button"
              size="sm"
              className="h-6 px-2"
              aria-label="Reset mouse wheel zoom speed"
              iconBefore={<ArrowCounterClockwiseIcon />}
              disabled={
                wheelZoomSpeed === defaultCameraNavigation.wheelZoomSpeed
              }
              onClick={() =>
                setCameraNavigation({
                  wheelZoomSpeed: defaultCameraNavigation.wheelZoomSpeed,
                })
              }
            >
              Reset
            </Button>
          </div>
        </div>
      </div>
    </section>
  );
}

function PreferencesSettingsPanel() {
  const modifier = useModifier();
  const vertexEdgeClickBehaviors: Array<{
    id: VertexEdgeClickBehavior;
    label: string;
    description: ReactNode;
  }> = [
    {
      id: "default",
      label: "Default",
      description: "Edit polygons by clicking on vertices or edges.",
    },
    {
      id: "internal",
      label: "Internal Editor",
      description: (
        <>
          Edit polygons by clicking on vertices.
          <br />(
          <code className="rounded-lg bg-primary px-1 font-mono text-xs">
            {modifier}
          </code>{" "}
          +{" "}
          <code className="rounded-lg bg-primary px-1 font-mono text-xs">
            Click
          </code>{" "}
          to edit from edges)
        </>
      ),
    },
  ];

  const store = useEditorStore();
  const defaultLevelTitle = useEditor((state) => state.defaultLevelTitle);
  const defaultLevelPreset = useDefaultLevelPreset();
  const setDefaultLevelPreset = useSetDefaultLevelPreset();
  const customDefaultLevelTemplate = useCustomDefaultLevelTemplate();
  const setCustomDefaultLevelTemplate = useSetCustomDefaultLevelTemplate();
  const vertexEdgeClickBehavior = useVertexEdgeClickPreference();
  const pictureSelectionMode = useEditor((state) => state.pictureSelectionMode);
  const pictureSelectionOptions: {
    value: PictureSelectionMode;
    label: string;
  }[] = [
    { value: "default", label: "Default" },
    { value: "border", label: "Border only" },
    { value: "anchor", label: "Top-left point only" },
  ];
  const experimentalPolygonTools = useEditor(
    (state) => state.experimentalPolygonTools,
  );
  const checkTopologyOnSave = useEditor((state) => state.checkTopologyOnSave);
  const customTemplateInputRef = useRef<HTMLInputElement | null>(null);
  const [customTemplateError, setCustomTemplateError] = useState<string | null>(
    null,
  );
  const { setVertexEdgeClickBehavior: setEditorVertexEdgeClickBehavior } =
    store.getState().actions;
  const importCustomTemplate = async (file: File) => {
    try {
      const level = await editorLevelFromFile(file);
      setCustomDefaultLevelTemplate(level);
      setDefaultLevelPreset("custom");
      setCustomTemplateError(null);
    } catch (error) {
      setCustomTemplateError(
        error instanceof Error ? error.message : "Could not import template.",
      );
    }
  };
  const handleCustomTemplateUpload = async (
    event: ChangeEvent<HTMLInputElement>,
  ) => {
    const file = event.currentTarget.files?.[0];
    event.currentTarget.value = "";
    if (file) await importCustomTemplate(file);
  };
  const chooseCustomTemplate = async () => {
    if (!("showOpenFilePicker" in window)) {
      customTemplateInputRef.current?.click();
      return;
    }

    try {
      const handle = await getFileHandle({
        startIn: store.getState().levelFolder.directoryHandle,
        multiple: false,
        types: [
          {
            description: "Elasto Mania level",
            accept: { "application/octet-stream": [".lev"] },
          },
        ],
      });
      if (handle) await importCustomTemplate(await handle.getFile());
    } catch (error) {
      setCustomTemplateError(
        error instanceof Error ? error.message : "Could not import template.",
      );
    }
  };
  return (
    <TabsContent value="default-level" className="flex flex-col gap-6">
      <section className="flex flex-col gap-3">
        <SettingsSectionHeading
          title="Starter template"
          description="Choose the title and layout for new levels."
        >
          <Button
            type="button"
            onClick={() => {
              store
                .getState()
                .actions.setDefaultLevelTitle(DEFAULT_LEVEL_TITLE);
              setDefaultLevelPreset("default");
              setCustomDefaultLevelTemplate(null);
              setCustomTemplateError(null);
              setEditorVertexEdgeClickBehavior("default");
            }}
            className="ml-auto h-6 px-2"
            size="sm"
            iconBefore={<ArrowCounterClockwiseIcon />}
          >
            Reset
          </Button>
        </SettingsSectionHeading>

        <div className="grid gap-3 sm:grid-cols-2">
          <div className="flex min-w-0 items-center gap-3">
            <label htmlFor="default-level-title" className="shrink-0 text-sm">
              Default level title:
            </label>
            <Input
              id="default-level-title"
              name="default-level-title"
              className="w-0 flex-1"
              value={defaultLevelTitle}
              maxLength={LEVEL_TITLE_MAX_LENGTH}
              placeholder={DEFAULT_LEVEL_TITLE}
              onChange={(event) =>
                store
                  .getState()
                  .actions.setDefaultLevelTitle(event.target.value)
              }
            />
          </div>
        </div>

        <div className="grid gap-3 sm:grid-cols-2">
          {LEVEL_PRESETS.map((preset) => {
            const isSelected = defaultLevelPreset === preset.id;
            return (
              <button
                key={preset.id}
                type="button"
                onClick={() => setDefaultLevelPreset(preset.id)}
                className={cn(
                  "group relative cursor-pointer overflow-hidden rounded-xl border text-left transition-colors focus-visible:focus-ring",
                  isSelected
                    ? "border-blue-400 bg-blue-500/10"
                    : "border-separator hover:border-blue-400/60 hover:bg-blue-500/5",
                )}
                aria-pressed={isSelected}
              >
                <LevelPresetPreview preset={preset.id} />
                <div className="pointer-events-none absolute inset-x-0 bottom-0 flex items-end justify-between gap-2 bg-gradient-to-t from-black/75 via-black/10 to-transparent px-3 py-2">
                  <div>
                    <p className="text-xs font-medium text-white/85">
                      {preset.label}
                    </p>
                  </div>
                </div>
              </button>
            );
          })}
          <div
            className={cn(
              "relative aspect-[16/7] min-h-[84px] overflow-hidden rounded-xl border transition-colors",
              defaultLevelPreset === "custom"
                ? "border-blue-400 bg-blue-500/10"
                : "border-separator hover:border-blue-400/60",
            )}
          >
            {customDefaultLevelTemplate ? (
              <>
                <button
                  type="button"
                  onClick={() => setDefaultLevelPreset("custom")}
                  className="absolute inset-0 cursor-pointer text-left focus-visible:focus-ring"
                  aria-pressed={defaultLevelPreset === "custom"}
                >
                  <LevelPresetPreview
                    preset="custom"
                    customLevel={customDefaultLevelTemplate}
                  />
                  <div className="pointer-events-none absolute inset-x-0 bottom-0 flex items-end justify-between gap-2 bg-gradient-to-t from-black/75 via-black/10 to-transparent px-3 py-2">
                    <div>
                      <p className="text-xs font-medium text-white/85">
                        Custom
                      </p>
                    </div>
                  </div>
                </button>
                <button
                  type="button"
                  onClick={chooseCustomTemplate}
                  className="absolute top-1/2 left-1/2 flex size-11 -translate-x-1/2 -translate-y-1/2 items-center justify-center rounded-full border border-white/20 bg-black/55 text-white/90 shadow-sm transition-colors hover:bg-black/70 focus-visible:focus-ring"
                  aria-label="Replace custom template"
                >
                  <PlusIcon className="size-5" />
                </button>
              </>
            ) : (
              <button
                type="button"
                onClick={chooseCustomTemplate}
                className="relative flex h-full w-full cursor-pointer items-center justify-center bg-transparent focus-visible:focus-ring"
              >
                <PlusIcon className="size-7 text-primary/70" />
                <span className="absolute bottom-2 left-3 text-xs font-medium text-primary/85">
                  Custom
                </span>
              </button>
            )}
            <Input
              ref={customTemplateInputRef}
              type="file"
              accept=".lev"
              className="hidden"
              onChange={handleCustomTemplateUpload}
            />
          </div>
        </div>
        {customTemplateError && (
          <p className="text-sm text-red-300">{customTemplateError}</p>
        )}
      </section>
      <section className="flex flex-col gap-3">
        <SettingsSectionHeading
          title="Vertex tool behavior"
          description="Choose how clicks edit polygons."
        />

        <div className="grid gap-3 sm:grid-cols-2">
          {vertexEdgeClickBehaviors.map((behavior) => {
            const isSelected = vertexEdgeClickBehavior === behavior.id;
            return (
              <button
                key={behavior.id}
                type="button"
                onClick={() => setEditorVertexEdgeClickBehavior(behavior.id)}
                className={cn(
                  "flex h-full cursor-pointer flex-col justify-start rounded-xl border px-3 py-2.5 text-left transition-colors focus-visible:focus-ring",
                  isSelected
                    ? "border-blue-400 bg-blue-500/10"
                    : "border-separator hover:border-blue-400/60",
                )}
                aria-pressed={isSelected}
              >
                <p className="text-sm font-medium">{behavior.label}</p>
                <p className="mt-1 text-sm text-primary/70">
                  {behavior.description}
                </p>
              </button>
            );
          })}
        </div>
      </section>
      <section className="flex flex-col gap-3">
        <SettingsSectionHeading
          title="Artwork selection"
          description="Choose how pictures, textures and colors respond to clicks."
        />
        <div className="flex flex-wrap items-center justify-between gap-3">
          <span id="artwork-selection-label" className="text-sm">
            Click target
          </span>
          <Select
            value={pictureSelectionMode}
            items={pictureSelectionOptions}
            onValueChange={(value) => {
              if (value) store.getState().actions.setPictureSelectionMode(value);
            }}
          >
            <SelectTrigger
              aria-labelledby="artwork-selection-label"
              className="h-9 w-44 min-w-0 px-3 font-normal"
            >
              <SelectValue />
              <SelectTriggerIcon />
            </SelectTrigger>
            <SelectContent>
              {pictureSelectionOptions.map(({ value, label }) => (
                <SelectItem key={value} value={value}>
                  {label}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>
      </section>
      <section className="flex flex-col gap-3" aria-labelledby="saving-heading">
        <SettingsSectionHeading
          id="saving-heading"
          title="Saving"
          description="Choose when to check for level issues."
        />
        <label className="flex items-center justify-between gap-4 text-sm">
          <span>Check topology on save</span>
          <Switch
            checked={checkTopologyOnSave}
            onCheckedChange={(checked) =>
              store.getState().actions.setCheckTopologyOnSave(checked)
            }
          />
        </label>
      </section>
      <CameraNavigationSettings />
      <section className="flex flex-col gap-3">
        <SettingsSectionHeading title="Experimental" />
        <label className="flex items-center justify-between gap-4 text-sm">
          <span>Bug line tool</span>
          <Switch
            checked={experimentalPolygonTools}
            onCheckedChange={
              store.getState().actions.setExperimentalPolygonTools
            }
          />
        </label>
      </section>
    </TabsContent>
  );
}

const playViewToggles = [
  { key: "animatedObjects", label: "Animated Objects" },
  { key: "stillObjects", label: "Still Objects" },
  { key: "gravityArrows", label: "Gravity Arrows" },
  { key: "picturesInBackground", label: "Pics In Background" },
] as const;

const playControlGroups = [
  {
    title: "Riding",
    fields: [
      { key: "throttle", label: "Throttle" },
      { key: "turn", label: "Turn" },
      { key: "brake", label: "Brake" },
      { key: "brakeAlias", label: "Brake alias" },
      { key: "voltLeft", label: "Rotate left" },
      { key: "voltRight", label: "Rotate right" },
      { key: "aloVolt", label: "Alo volt" },
    ],
  },
  {
    title: "Playtesting",
    fields: [
      { key: "restart", label: "Restart run" },
      { key: "escapeAlias", label: "Escape alias" },
      { key: "rewind", label: "Rewind (hold)" },
      { key: "captureStart", label: "Capture test start" },
    ],
  },
  {
    title: "Camera",
    fields: [
      { key: "zoomIn", label: "Zoom in" },
      { key: "zoomOut", label: "Zoom out" },
    ],
  },
] as const satisfies readonly {
  title: string;
  fields: readonly { key: keyof PlayKeyBindings; label: string }[];
}[];

export function PlaySettingsPanel() {
  const store = useEditorStore();
  const playModeZoom = usePlayModeZoom();
  const playSettings = usePlaySettings();
  const { setPlayModeZoom, setPlaySettings } = store.getState().actions;
  const setPlayKeyBinding = (
    binding: keyof PlayKeyBindings,
    nextValue: string,
  ) => {
    const nextKeyBindings: Partial<PlayKeyBindings> = {
      [binding]: nextValue,
    };

    for (const [key, value] of Object.entries(playSettings.keyBindings)) {
      if (nextValue && key !== binding && value === nextValue) {
        nextKeyBindings[key as keyof PlayKeyBindings] = "";
      }
    }

    setPlaySettings({ keyBindings: nextKeyBindings });
  };

  return (
    <div className="flex flex-col gap-6">
      <div className="flex flex-col gap-3">
        <SettingsSectionHeading title="Controls">
          <Button
            type="button"
            onClick={() => {
              setPlaySettings(defaultPlaySettings);
              setPlayModeZoom(DEFAULT_PLAY_MODE_ZOOM);
            }}
            className="ml-auto h-6 px-2"
            size="sm"
            iconBefore={<ArrowCounterClockwiseIcon />}
          >
            Reset all
          </Button>
        </SettingsSectionHeading>
        {playControlGroups.map(({ title, fields }) => (
          <fieldset key={title} className="flex flex-col gap-2">
            <legend className="mb-2 text-sm font-medium">{title}</legend>
            <div className="grid gap-y-2 sm:grid-cols-2 sm:gap-x-12">
              {fields.map(({ key, label }) => (
                <PlayKeyField
                  key={key}
                  label={label}
                  value={playSettings.keyBindings[key]}
                  onChange={(value) => setPlayKeyBinding(key, value)}
                />
              ))}
            </div>
          </fieldset>
        ))}
      </div>
      <div className="flex flex-col gap-3">
        <SettingsSectionHeading
          title="Gameplay"
          description="Adjust gameplay and playtesting preferences."
        />
        <div className="grid gap-y-2 sm:grid-cols-2 sm:gap-x-32">
          <label className="flex items-center justify-between">
            <span className="min-w-24 text-sm">When run ends</span>
            <Select
              value={playSettings.runEndBehavior}
              items={playRunEndBehaviors.map((behavior) => ({
                value: behavior.id,
                label: behavior.label,
              }))}
              onValueChange={(value) => {
                if (value) setPlaySettings({ runEndBehavior: value });
              }}
            >
              <SelectTrigger className="h-9 w-32 min-w-0 px-3 font-normal">
                <SelectValue />
                <SelectTriggerIcon />
              </SelectTrigger>
              <SelectContent>
                {playRunEndBehaviors.map((behavior) => (
                  <SelectItem key={behavior.id} value={behavior.id}>
                    {behavior.label}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </label>
          <label className="flex items-center justify-between gap-3 text-sm">
            <span>Show collected apples</span>
            <Switch
              checked={playSettings.showCollectedApples}
              onCheckedChange={(checked) =>
                setPlaySettings({ showCollectedApples: checked })
              }
            />
          </label>
        </div>
      </div>
      <div className="flex flex-col gap-3">
        <SettingsSectionHeading
          title="View"
          description="Adjust graphics, zoom, and frame rate."
        />
        <div className="grid gap-y-2 sm:grid-cols-2 sm:gap-x-32">
          <label className="flex items-center justify-between">
            <span className="text-sm">Video Detail</span>
            <Select
              value={playSettings.videoDetail}
              items={[
                { value: "high", label: "High" },
                { value: "low", label: "Low" },
              ]}
              onValueChange={(value) => {
                if (value === "high" || value === "low") {
                  setPlaySettings({ videoDetail: value });
                }
              }}
            >
              <SelectTrigger
                aria-label="Video Detail"
                className="h-9 w-32 shrink-0 px-3 font-normal"
              >
                <SelectValue />
                <SelectTriggerIcon />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="high">High</SelectItem>
                <SelectItem value="low">Low</SelectItem>
              </SelectContent>
            </Select>
          </label>
          {playViewToggles.map(({ key, label }) => (
            <label
              key={key}
              className="flex items-center justify-between gap-3 text-sm"
            >
              <span>{label}</span>
              <Switch
                checked={playSettings[key]}
                disabled={
                  key === "stillObjects" && !playSettings.animatedObjects
                }
                onCheckedChange={(checked) =>
                  setPlaySettings({ [key]: checked })
                }
              />
            </label>
          ))}
          <label className="flex items-center justify-between">
            <span className="flex min-w-24 flex-col text-sm">
              Zoom
              <span className="text-xs text-secondary">Default: 1.6</span>
            </span>
            <NumberInput
              aria-label="Play mode zoom"
              value={playModeZoom}
              min={PLAY_MODE_MIN_ZOOM}
              max={PLAY_MODE_MAX_ZOOM}
              step={0.05}
              format={{ maximumFractionDigits: 2 }}
              className="w-32 justify-between"
              inputProps={{ className: "min-w-0 flex-1" }}
              onValueChange={(value) => {
                if (value !== null && Number.isFinite(value)) {
                  setPlayModeZoom(value);
                }
              }}
            />
          </label>
        </div>
        <fieldset className="flex flex-col gap-2">
          <legend className="mb-2 text-sm font-medium">Frame rate</legend>
          <div className="grid gap-y-2 sm:grid-cols-2 sm:gap-x-32">
            <label className="flex items-center justify-between gap-3 text-sm">
              <span>Show FPS</span>
              <Switch
                checked={playSettings.showFps}
                onCheckedChange={(checked) =>
                  setPlaySettings({ showFps: checked })
                }
              />
            </label>
            <label className="flex items-center justify-between gap-3 text-sm">
              <span>Limit FPS</span>
              <Switch
                checked={playSettings.limitFps}
                onCheckedChange={(checked) =>
                  setPlaySettings({ limitFps: checked })
                }
              />
            </label>
            <label className="flex items-center justify-between gap-3 text-sm sm:col-start-2">
              <span>FPS Limit</span>
              <NumberInput
                aria-label="FPS Limit"
                value={playSettings.fpsLimit}
                min={MIN_PLAY_FPS_LIMIT}
                max={MAX_PLAY_FPS_LIMIT}
                disabled={!playSettings.limitFps}
                format={{ maximumFractionDigits: 0 }}
                className="w-32 justify-between"
                inputProps={{ className: "min-w-0 flex-1" }}
                onValueChange={(value) => {
                  if (
                    value !== null &&
                    Number.isInteger(value) &&
                    value >= MIN_PLAY_FPS_LIMIT &&
                    value <= MAX_PLAY_FPS_LIMIT
                  ) {
                    setPlaySettings({ fpsLimit: value });
                  }
                }}
              />
            </label>
          </div>
          <p className="text-xs text-secondary">
            FPS is limited by your display’s refresh rate.
          </p>
        </fieldset>
      </div>
    </div>
  );
}

function PlayKeyField({
  label,
  value,
  onChange,
}: {
  label: string;
  value: string;
  onChange: (value: string) => void;
}) {
  const [isCapturing, setIsCapturing] = useState(false);
  const id = useId();

  return (
    <div className="flex items-center justify-between gap-2">
      <label htmlFor={id} className="text-sm">
        {label}
      </label>
      <div className="relative w-32 shrink-0">
        <Input
          id={id}
          type="text"
          readOnly
          placeholder="Unassigned"
          value={
            isCapturing ? "Press key…" : value ? formatShortcutCode(value) : ""
          }
          onFocus={() => setIsCapturing(true)}
          onBlur={() => setIsCapturing(false)}
          onClick={() => setIsCapturing(true)}
          onKeyDown={(event) => {
            if (event.code === "Tab") return;
            event.preventDefault();
            event.stopPropagation();
            if (event.code !== "Escape") onChange(event.code);
            setIsCapturing(false);
            event.currentTarget.blur();
          }}
          className={cn(
            "w-full",
            value && "pr-8",
            isCapturing && "border-blue-400 bg-blue-500/10",
          )}
        />
        {value && (
          <Button
            type="button"
            size="sm"
            iconBefore={<XIcon />}
            aria-label={`Clear ${label} shortcut`}
            title={`Clear ${label} shortcut`}
            className="absolute top-0 right-0"
            onClick={() => onChange("")}
          />
        )}
      </div>
    </div>
  );
}

function LevelPresetPreview({
  preset,
  customLevel,
}: {
  preset: DefaultLevelPreset;
  customLevel?: EditorLevel | null;
}) {
  const lgrAssets = useLgrAssets();
  const wrapperRef = useRef<HTMLDivElement>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const engineRef = useRef<EditorEngine | null>(null);
  const resizeFrameRef = useRef<number | null>(null);
  const initializeFrameRef = useRef<number | null>(null);
  const lastSizeRef = useRef<{ width: number; height: number }>({
    width: 0,
    height: 0,
  });

  useEffect(
    function initializeLevelPresetPreview() {
      const canvas = canvasRef.current;
      const wrapper = wrapperRef.current;
      if (!canvas || !wrapper) return;

      const applyResize = () => {
        const rect = wrapper.getBoundingClientRect();
        const width = Math.floor(rect.width);
        const height = Math.floor(rect.height);
        if (
          width <= 0 ||
          height <= 0 ||
          (lastSizeRef.current.width === width &&
            lastSizeRef.current.height === height)
        ) {
          return;
        }

        canvas.width = width;
        canvas.height = height;
        lastSizeRef.current = { width, height };
        engineRef.current?.fitToView();
      };

      const scheduleResize = () => {
        if (resizeFrameRef.current !== null) return;
        resizeFrameRef.current = requestAnimationFrame(() => {
          resizeFrameRef.current = null;
          applyResize();
        });
      };

      applyResize();

      const resizeObserver = new ResizeObserver(() => {
        scheduleResize();
      });
      resizeObserver.observe(wrapper);

      // Defer heavy preview initialization until after the tab switch has painted.
      initializeFrameRef.current = requestAnimationFrame(() => {
        initializeFrameRef.current = null;
        engineRef.current = new EditorEngine(canvas, {
          readOnly: true,
          lgrAssets: lgrAssets.lgr ?? undefined,
          store: createEditorStore({
            initialPreferences: {
              defaultLevelTitle: DEFAULT_LEVEL_TITLE,
              checkTopologyOnSave: false,
              customShapes: [],
              shapeAnchors: {},
              animateSprites: false,
              fadeLockedLayers: true,
              isUIVisible: true,
              levelVisibility: {
                ...defaultLevelVisibility,
                showObjectAnimations: false,
              },
              playModeZoom: DEFAULT_PLAY_MODE_ZOOM,
              playSettings: defaultPlaySettings,
              vertexEdgeClickBehavior: "default",
              pictureSelectionMode: "default",
              experimentalPolygonTools: false,
              autoGrassOptions: defaultAutoGrassOptions,
              artworkAnchor: "center",
              fillSpill: "none",
              grid: defaultGridSettings,
              cameraNavigation: defaultCameraNavigation,
            },
          }),
          initialDocument: {
            level: getDefaultLevel(preset, customLevel),
            origin: { kind: "default", label: "Preview", canOverwrite: false },
            displayName: "Preview",
            hasExternalHandle: false,
          },
        });
      });

      return () => {
        if (initializeFrameRef.current !== null) {
          cancelAnimationFrame(initializeFrameRef.current);
          initializeFrameRef.current = null;
        }
        if (resizeFrameRef.current !== null) {
          cancelAnimationFrame(resizeFrameRef.current);
          resizeFrameRef.current = null;
        }
        resizeObserver.disconnect();
        engineRef.current?.destroy();
        engineRef.current = null;
        lastSizeRef.current = { width: 0, height: 0 };
      };
    },
    [customLevel, lgrAssets.lgr, preset],
  );

  return (
    <div
      ref={wrapperRef}
      className="relative aspect-[16/7] min-h-[84px] w-full bg-[#0f1720]"
    >
      <canvas
        ref={canvasRef}
        className="pointer-events-none absolute inset-0 block h-full w-full"
        aria-hidden="true"
      />
    </div>
  );
}
