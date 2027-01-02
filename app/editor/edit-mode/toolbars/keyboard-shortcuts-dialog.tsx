import { POLYGON_ORDER_SHORTCUT } from "../tools/polygon-order";
import type { DialogProps } from "~/components/ui/dialog";
import {
  CursorIcon,
  EyeIcon,
  LockKeyIcon,
  HandIcon,
  TextTIcon,
  SparkleIcon,
} from "@phosphor-icons/react/dist/ssr";
import {
  Dialog,
  DialogBody,
  DialogContent,
  DialogHeader,
  DialogTitle,
} from "~/components/ui/dialog";
import {
  Collapsible,
  CollapsiblePanel,
  CollapsibleTrigger,
} from "~/components/ui/collapsible";
import { Icon } from "~/components/ui/icon";
import { PictureIcon, SpriteIcon } from "~/components/sprite-icon";
import { useLgrToolIcons, useLgrSprite } from "~/components/use-lgr-assets";
import {
  defaultTools,
  objectToolGroup,
  polygonOperationToolIds,
} from "~/editor/edit-mode/tools/default-tools";
import { PolygonOperationIcon } from "./polygon-operation-icon";
import { ColorToolIcon } from "./color-tool-control";
import {
  useEditor,
  usePlaySettings,
  useVertexEdgeClickPreference,
} from "~/editor/use-editor-store";
import { cn, useAlternateModifier, useModifier } from "~/utils/misc";
import { VertexIcon, getVertexIconProps } from "./vertex-tool-control";
import {
  getNewLevelShortcut,
  PREVIOUS_LEVEL_SHORTCUT,
  NEXT_LEVEL_SHORTCUT,
  TOPOLOGY_CHECK_SHORTCUT,
  LEVEL_PROPERTIES_SHORTCUT,
  formatShortcutCode,
  FIT_TO_VIEW_SHORTCUT,
  TOGGLE_BOUNDS_SHORTCUT,
  getGoToPlayStartShortcut,
  AI_GUIDE_SHORTCUT,
  OPEN_KEYBOARD_SHORTCUTS_SHORTCUT,
  getAdjustmentShortcutKeys,
  getLevelGrassShortcut,
} from "./keyboard-shortcuts";

type ShortcutGroup = {
  title: string;
  items: ShortcutItem[];
};

type ShortcutItem = {
  shortcut: Shortcut;
  label: string;
  icon?: React.ReactNode;
  subItems?: ShortcutSubItem[];
};

type ShortcutSubItem = {
  shortcut: Shortcut;
  label: string;
  icon?: React.ReactNode;
};

type Shortcut = string | string[];

export function KeyboardShortcutsDialog(props: DialogProps) {
  const modifier = useModifier();
  const alternateModifier = useAlternateModifier() || "Alt";
  const killerSprite = useLgrSprite("qkiller");
  const flowerSprite = useLgrSprite("qexit");
  const icons = useLgrToolIcons();
  const playSettings = usePlaySettings();
  const vertexEdgeClickBehavior = useVertexEdgeClickPreference();
  const showPolygonOrder = useEditor((state) => state.experimentalPolygonTools);
  const appleSprite = icons.apple;
  const pictureSprite = icons.picture;
  const textureSprite = icons.texture;
  const shortcutGroups = getShortcutGroups(
    { modifier, alternateModifier },
    {
      appleSprite,
      killerSprite: killerSprite.src,
      flowerSprite: flowerSprite.src,
      pictureSprite,
      textureSprite,
      playKeyBindings: playSettings.keyBindings,
      showPolygonOrder,
      showVertexInternalEdgeClickHint: vertexEdgeClickBehavior === "internal",
      showDesktopDevelopmentShortcuts:
        typeof window !== "undefined" &&
        (window.bearDesktop?.development ?? false),
    },
  );

  return (
    <Dialog {...props}>
      <DialogContent className="grid-rows-[auto_minmax(0,1fr)] overflow-hidden sm:max-w-xl">
        <DialogHeader showCloseButton>
          <DialogTitle className="text-2xl">Shortcuts</DialogTitle>
        </DialogHeader>

        <DialogBody className="min-h-0 gap-8 overflow-y-auto px-2 pb-6 sm:px-6">
          {shortcutGroups.map((group) => (
            <ShortcutGroupSection key={group.title} group={group} />
          ))}
        </DialogBody>
      </DialogContent>
    </Dialog>
  );
}

function ShortcutGroupSection({ group }: { group: ShortcutGroup }) {
  return (
    <section className="flex flex-col gap-4">
      <h2 className="pl-16 text-lg font-bold tracking-tight sm:pl-[84px] sm:text-xl">
        {group.title}
      </h2>

      <div>
        {group.items.map((item, index) =>
          item.subItems?.length ? (
            <Collapsible key={item.label}>
              <ShortcutRow item={item} isFirst={index === 0} expandable />
              <CollapsiblePanel className="ml-4 sm:ml-9">
                {item.subItems.map((subItem) => (
                  <ShortcutRow
                    key={subItem.label}
                    item={subItem}
                    isFirst={false}
                    nested
                  />
                ))}
              </CollapsiblePanel>
            </Collapsible>
          ) : (
            <ShortcutRow key={item.label} item={item} isFirst={index === 0} />
          ),
        )}
      </div>
    </section>
  );
}

function ShortcutRow({
  item,
  isFirst,
  expandable = false,
  nested = false,
}: {
  item: ShortcutItem | ShortcutSubItem;
  isFirst: boolean;
  expandable?: boolean;
  nested?: boolean;
}) {
  const Content = expandable ? CollapsibleTrigger : "div";
  return (
    <div
      className={cn(
        "min-h-10",
        nested
          ? "flex pr-2 pl-12 sm:pr-6 sm:pl-[84px]"
          : "grid grid-cols-[2rem_minmax(4.75rem,7rem)_1fr] items-center gap-x-2 px-2 sm:grid-cols-[2.5rem_minmax(6rem,8rem)_1fr] sm:gap-x-5 sm:px-6",
      )}
    >
      {!nested ? (
        <div className="flex h-8 w-8 items-center justify-center text-primary/85">
          {item.icon ? <Icon size="lg">{item.icon}</Icon> : null}
        </div>
      ) : null}
      <Content
        className={cn(
          "min-h-10 w-full",
          nested
            ? "flex items-stretch gap-x-2 border-x px-2 sm:gap-x-3"
            : "col-span-2 col-start-2 grid h-full items-center gap-x-4 sm:gap-x-5",
          !nested &&
            (expandable
              ? "grid-cols-[minmax(4.75rem,7rem)_1fr_auto] hover:bg-primary-hover/50 sm:grid-cols-[minmax(6rem,8rem)_1fr_auto]"
              : "grid-cols-[minmax(4.75rem,7rem)_1fr] sm:grid-cols-[minmax(6rem,8rem)_1fr]"),
          isFirst && "border-t border-separator",
          "border-b border-separator",
        )}
      >
        <div
          className={cn(
            "flex min-w-0 items-center",
            nested ? "max-w-[7rem] shrink-0 sm:max-w-[9rem]" : "h-full",
          )}
        >
          <ShortcutKeys shortcut={item.shortcut} />
          {nested ? (
            <span
              aria-hidden
              className="ml-2 w-px shrink-0 self-stretch bg-separator"
            />
          ) : null}
        </div>
        <span className="self-center text-sm leading-5 text-primary/85">
          {item.label}
        </span>
      </Content>
    </div>
  );
}

function ShortcutKeys({ shortcut }: { shortcut: Shortcut }) {
  if (typeof shortcut === "string") {
    return (
      <span className="font-mono text-sm leading-5 font-bold tracking-tight">
        {shortcut}
      </span>
    );
  }

  const hasSeparators = shortcut.join("") !== "←↑→↓";
  const hasFixedKeyCells = shortcut.every((key) => key.length === 1);

  return (
    <span className="flex h-full min-w-0 items-center gap-x-2 font-mono text-sm leading-5 font-bold tracking-tight">
      {shortcut.map((key, index) => (
        <span key={`${key}-${index}`} className="contents">
          {index > 0 && hasSeparators ? (
            <span aria-hidden className="h-full w-px bg-separator" />
          ) : null}
          <span
            className={cn("shrink-0", hasFixedKeyCells && "w-4 text-center")}
          >
            {key}
          </span>
        </span>
      ))}
    </span>
  );
}

function formatPlayShortcut(primary: string, alias: string): string {
  const keys = [...new Set([primary, alias].filter(Boolean))].map((key) =>
    key === "Escape" ? "Esc" : formatShortcutCode(key),
  );
  return keys.join(" / ") || formatShortcutCode("");
}

function getShortcutGroups(
  {
    modifier,
    alternateModifier,
  }: {
    modifier: string;
    alternateModifier: string;
  },
  toolIcons: {
    appleSprite?: string;
    killerSprite?: string;
    flowerSprite?: string;
    pictureSprite?: string;
    textureSprite?: string;
    playKeyBindings: ReturnType<typeof usePlaySettings>["keyBindings"];
    showVertexInternalEdgeClickHint?: boolean;
    showPolygonOrder?: boolean;
    showDesktopDevelopmentShortcuts: boolean;
  },
): ShortcutGroup[] {
  const artworkPickerShortcuts: ShortcutSubItem[] = [
    {
      shortcut: "1–5",
      label: "Placement anchor (Single / Line / Draw)",
    },
    {
      shortcut: `${modifier} + Click`,
      label: "Toggle asset in picker (Line / Draw)",
    },
    {
      shortcut: "Shift + Click",
      label: "Select asset range in picker (Line / Draw)",
    },
  ];
  const pipeAppleShortcuts: ShortcutSubItem[] = [
    {
      shortcut: getAdjustmentShortcutKeys("secondary"),
      label: "Adjust apple distance or count",
    },
    { shortcut: "Space", label: "Cycle apple mode (none / distance / count)" },
    {
      shortcut: "0–9",
      label: "Type apple count (0–250; pause between counts)",
    },
  ];
  const pipeEndpointShortcuts: ShortcutSubItem[] = [
    { shortcut: "S", label: "Toggle start chamber and player" },
    { shortcut: "F", label: "Toggle end flower" },
  ];

  return [
    {
      title: "General",
      items: [
        {
          shortcut: `${modifier} + Z`,
          label: "Undo",
        },
        {
          shortcut: `${modifier} + Y / ${modifier} + Shift + Z`,
          label: "Redo",
        },
        {
          shortcut: getNewLevelShortcut(modifier === "⌘"),
          label: "New level",
        },
        {
          shortcut: `${modifier} + O`,
          label: "Open",
        },
        {
          shortcut: formatShortcutCode(PREVIOUS_LEVEL_SHORTCUT),
          label: "Open previous level",
        },
        {
          shortcut: formatShortcutCode(NEXT_LEVEL_SHORTCUT),
          label: "Open next level",
        },
        {
          shortcut: `${modifier} + S`,
          label: "Save",
        },
        {
          shortcut: LEVEL_PROPERTIES_SHORTCUT,
          label: "Level properties",
        },
        {
          shortcut: TOPOLOGY_CHECK_SHORTCUT,
          label: "Topology check",
        },
        {
          shortcut: `${modifier} + ,`,
          label: "Settings",
        },
        {
          shortcut: OPEN_KEYBOARD_SHORTCUTS_SHORTCUT,
          label: "Open keyboard shortcuts",
        },
        ...(toolIcons.showDesktopDevelopmentShortcuts
          ? [
              {
                shortcut: modifier === "⌘" ? "⌘ + ⌥ + I" : "Ctrl + Shift + I",
                label: "Toggle developer tools",
              },
            ]
          : []),
      ],
    },
    {
      title: "Canvas",
      items: [
        {
          shortcut: "Right-drag or middle-drag",
          label: "Pan canvas",
        },
        {
          shortcut: `${modifier} + right-drag or middle-drag`,
          label: "Move visible grid",
        },
        {
          shortcut: "Mouse wheel",
          label: "Zoom or pan (depending on Preferences)",
        },
        {
          shortcut: `${modifier} + Mouse wheel`,
          label: "Zoom around the pointer",
        },
        {
          shortcut: getAdjustmentShortcutKeys("primary").reverse(),
          label: "Zoom in / out",
        },
        {
          shortcut: FIT_TO_VIEW_SHORTCUT,
          label: "Fit to view",
        },
        {
          shortcut: ["←", "↑", "→", "↓"],
          label: "Pan when nothing is selected",
        },
        {
          shortcut: TOGGLE_BOUNDS_SHORTCUT,
          label: "Toggle bounds and outlines",
        },
        {
          shortcut: "Alt",
          label: "Hold to bypass grid snapping",
        },
        {
          shortcut: "Esc",
          label: "Stop following participant",
        },
      ],
    },
    {
      title: "Tools",
      items: [
        {
          shortcut: defaultTools.select.shortcut,
          label: "Select",
          icon: <CursorIcon weight="light" />,
          subItems: [
            {
              shortcut: `${modifier} + A`,
              label: "Select all visible",
            },
            {
              shortcut: `${modifier} + Click`,
              label: "Add to or remove from selection",
            },
            {
              shortcut: "Shift + Click",
              label: "Select object behind images",
            },
            {
              shortcut: `${alternateModifier} + Click`,
              label: "Select polygon and its contents",
            },
            {
              shortcut: `${modifier} + ${alternateModifier} + Click`,
              label: "Add polygon and its contents to selection",
            },
            {
              shortcut: `${alternateModifier} + [`,
              label: "Select behind",
            },
            {
              shortcut: `${alternateModifier} + ]`,
              label: "Select above",
            },
            {
              shortcut: "Right click",
              label: "Open selection context menu",
            },
            {
              shortcut: "Right click",
              label: "Complete area selection",
            },
            { shortcut: "Enter", label: "Apply fill or conversion" },
            { shortcut: "Esc", label: "Cancel fill or conversion" },
            {
              shortcut: `${modifier} + C`,
              label: "Copy selection (excluding starts and session artifacts)",
            },
            {
              shortcut: `${modifier} + V`,
              label: "Paste selection",
            },
            {
              shortcut: `${modifier} + D`,
              label:
                "Duplicate selection (excluding starts and session artifacts)",
            },
            {
              shortcut: "Delete / Backspace",
              label: "Delete selection (including test players)",
            },
            {
              shortcut: ["←", "↑", "→", "↓"],
              label: "Move selection by 0.1 units or one grid step",
            },
            {
              shortcut: "Shift + ← ↑ → ↓",
              label: "Move selection by 1 unit or 10 grid steps",
            },
            {
              shortcut: "Shift + Drag",
              label: "Move selected vertices along an edge",
            },
            ...polygonOperationToolIds.map((operation) => ({
              shortcut: defaultTools[operation].shortcut,
              label:
                operation === "subtract"
                  ? "Subtract second selected polygon from first"
                  : `${defaultTools[operation].name} two selected polygons`,
            })),
            ...(toolIcons.showPolygonOrder
              ? [
                  {
                    shortcut: POLYGON_ORDER_SHORTCUT,
                    label: "Toggle polygon order",
                  },
                  {
                    shortcut: "← / →",
                    label: "Change first edge while ordering",
                  },
                  {
                    shortcut: "↑ / ↓",
                    label: "Change polygon position while ordering",
                  },
                ]
              : []),
            {
              shortcut: "R",
              label: "Toggle resize & rotate",
            },
            {
              shortcut: `${modifier} + Drag`,
              label: "Resize proportionally",
            },
            {
              shortcut: "Corner + Drag",
              label: "Rotate just outside a corner",
            },
            {
              shortcut: `${modifier} + Drag`,
              label: "Snap rotation to 45°",
            },
            {
              shortcut: "M",
              label: "Mirror horizontally",
            },
            {
              shortcut: "Shift + M",
              label: "Mirror vertically",
            },
            {
              shortcut: `${modifier} + ]`,
              label: "Bring picture forward",
            },
            {
              shortcut: `${modifier} + [`,
              label: "Send picture backward",
            },
            {
              shortcut: `${modifier} + Shift + ]`,
              label: "Bring picture to front",
            },
            {
              shortcut: `${modifier} + Shift + [`,
              label: "Send picture to back",
            },
          ],
        },
        {
          shortcut: defaultTools.hand.shortcut,
          label: "Hand",
          icon: <HandIcon weight="light" />,
        },
        {
          shortcut: defaultTools.vertex.shortcut,
          label: defaultTools.vertex.name,
          icon: (
            <VertexIcon {...getVertexIconProps("normal")} className="h-6 w-6" />
          ),
          subItems: [
            ...(toolIcons.showVertexInternalEdgeClickHint
              ? [
                  {
                    shortcut: `${modifier} + Click`,
                    label: "Edit polygon edge in internal mode",
                  },
                ]
              : []),
            {
              shortcut: "Space",
              label: "Flip direction",
            },
          ],
        },
        {
          shortcut: defaultTools.vertex.variants.grass.shortcut,
          label: defaultTools.vertex.variants.grass.name,
          icon: (
            <VertexIcon {...getVertexIconProps("grass")} className="h-6 w-6" />
          ),
          subItems: [{ shortcut: "Space", label: "Flip direction" }],
        },
        {
          shortcut: defaultTools.vertex.variants.autoGrass.shortcut,
          label: defaultTools.vertex.variants.autoGrass.name,
          icon: (
            <VertexIcon
              {...getVertexIconProps("autoGrass")}
              className="h-6 w-6"
            />
          ),
          subItems: [
            {
              shortcut: `${modifier} + Click`,
              label: "Apply to one continuous surface",
            },
            {
              shortcut: getAdjustmentShortcutKeys("primary"),
              label: "Adjust height",
            },
            {
              shortcut: getAdjustmentShortcutKeys("secondary"),
              label: "Adjust end inset",
            },
          ],
        },
        {
          shortcut: getLevelGrassShortcut(alternateModifier),
          label: "QuickGrass",
          icon: (
            <VertexIcon
              {...getVertexIconProps("quickGrass")}
              className="h-6 w-6"
            />
          ),
        },
        {
          shortcut: getLevelGrassShortcut(alternateModifier, true),
          label: "Clear grass",
          icon: (
            <VertexIcon
              {...getVertexIconProps("clearGrass")}
              className="h-6 w-6"
            />
          ),
        },
        {
          shortcut: defaultTools.vertex.variants.pipe.shortcut,
          label: defaultTools.vertex.variants.pipe.name,
          icon: (
            <VertexIcon {...getVertexIconProps("pipe")} className="h-6 w-6" />
          ),
          subItems: [
            {
              shortcut: getAdjustmentShortcutKeys("primary"),
              label: "Adjust width",
            },
            ...pipeAppleShortcuts,
            ...pipeEndpointShortcuts,
            {
              shortcut: `${alternateModifier} + Click`,
              label: "Bypass pipe end snapping",
            },
          ],
        },
        {
          shortcut: defaultTools.vertex.variants.rollerCoaster.shortcut,
          label: defaultTools.vertex.variants.rollerCoaster.name,
          icon: (
            <VertexIcon
              {...getVertexIconProps("rollerCoaster")}
              className="h-6 w-6"
            />
          ),
          subItems: [
            {
              shortcut: getAdjustmentShortcutKeys("primary"),
              label: "Adjust width",
            },
            {
              shortcut: getAdjustmentShortcutKeys("secondary"),
              label: "Adjust frame thickness",
            },
          ],
        },
        {
          shortcut: defaultTools.vertex.variants.draw.shortcut,
          label: defaultTools.vertex.variants.draw.name,
          icon: (
            <VertexIcon {...getVertexIconProps("draw")} className="h-6 w-6" />
          ),
          subItems: [
            {
              shortcut: getAdjustmentShortcutKeys("primary"),
              label: "Adjust edge length",
            },
          ],
        },
        {
          shortcut: defaultTools.vertex.variants.brush.shortcut,
          label: defaultTools.vertex.variants.brush.name,
          icon: (
            <VertexIcon {...getVertexIconProps("brush")} className="h-6 w-6" />
          ),
          subItems: [
            {
              shortcut: getAdjustmentShortcutKeys("primary"),
              label: "Adjust width",
            },
            ...pipeAppleShortcuts,
            {
              shortcut: getAdjustmentShortcutKeys("tertiary"),
              label: "Adjust centerline edge length",
            },
            ...pipeEndpointShortcuts,
          ],
        },
        {
          shortcut: defaultTools.vertex.variants.cutConnect.shortcut,
          label: defaultTools.vertex.variants.cutConnect.name,
          icon: (
            <VertexIcon
              {...getVertexIconProps("cutConnect")}
              className="h-6 w-6"
            />
          ),
          subItems: [
            {
              shortcut: getAdjustmentShortcutKeys("primary"),
              label: "Adjust width",
            },
            { shortcut: "Enter", label: "Apply at cursor" },
          ],
        },
        {
          shortcut: defaultTools.vertex.variants.smooth.shortcut,
          label: "Smooth polygon or selection",
          icon: (
            <VertexIcon {...getVertexIconProps("smooth")} className="h-6 w-6" />
          ),
          subItems: [
            {
              shortcut: getAdjustmentShortcutKeys("primary"),
              label:
                "Adjust amount: negative simplifies, positive rounds corners",
            },
            {
              shortcut: getAdjustmentShortcutKeys("secondary"),
              label: "Adjust offset",
            },
            { shortcut: "Enter", label: "Apply to selection" },
          ],
        },
        {
          shortcut: defaultTools.vertex.variants.frame.shortcut,
          label: defaultTools.vertex.variants.frame.name,
          icon: (
            <VertexIcon {...getVertexIconProps("frame")} className="h-6 w-6" />
          ),
          subItems: [
            {
              shortcut: getAdjustmentShortcutKeys("primary"),
              label: "Adjust frame width",
            },
            {
              shortcut: "Space",
              label: "Cycle mode: Inside / Outside / Centered",
            },
          ],
        },
        ...polygonOperationToolIds.map((operation) => ({
          shortcut: defaultTools[operation].shortcut,
          label: defaultTools[operation].name,
          icon: <PolygonOperationIcon operation={operation} />,
        })),
        {
          shortcut: objectToolGroup.shortcut,
          label: objectToolGroup.name,
          icon: <SpriteIcon className="h-5 w-5" src={toolIcons.appleSprite} />,
          subItems: [
            { shortcut: "Space", label: "Cycle Apple / Killer / Flower" },
            {
              shortcut: defaultTools.apple.shortcut,
              label: defaultTools.apple.name,
              icon: (
                <SpriteIcon className="h-5 w-5" src={toolIcons.appleSprite} />
              ),
            },
            {
              shortcut: defaultTools.killer.shortcut,
              label: defaultTools.killer.name,
              icon: (
                <SpriteIcon className="h-5 w-5" src={toolIcons.killerSprite} />
              ),
            },
            {
              shortcut: defaultTools.flower.shortcut,
              label: defaultTools.flower.name,
              icon: (
                <SpriteIcon className="h-5 w-5" src={toolIcons.flowerSprite} />
              ),
            },
            {
              shortcut: "1-9",
              label: "Change apple animation",
            },
            {
              shortcut: "N",
              label: "Set no gravity",
            },
            {
              shortcut: "Shift + arrows",
              label: "Set directional gravity",
            },
          ],
        },
        {
          shortcut: defaultTools.picture.shortcut,
          label: defaultTools.picture.name,
          icon: (
            <PictureIcon
              className="h-5 w-5 bg-contain bg-center bg-no-repeat"
              src={toolIcons.pictureSprite}
            />
          ),
          subItems: [
            {
              shortcut: getAdjustmentShortcutKeys("primary"),
              label: "Adjust distance",
            },
            { shortcut: "Space", label: "Change clipping" },
            {
              shortcut: getAdjustmentShortcutKeys("secondary"),
              label: "Adjust spacing (Line / Draw)",
            },
            {
              shortcut: getAdjustmentShortcutKeys("tertiary"),
              label: "Adjust offset (Line / Draw)",
            },
            ...artworkPickerShortcuts,
            { shortcut: "Enter", label: "Apply stroke" },
            { shortcut: "Esc", label: "Cancel stroke" },
          ],
        },
        {
          shortcut: defaultTools.texture.shortcut,
          label: defaultTools.texture.name,
          icon: (
            <PictureIcon
              className="h-5 w-5 bg-contain bg-center bg-no-repeat"
              src={toolIcons.textureSprite}
            />
          ),
          subItems: [
            {
              shortcut: getAdjustmentShortcutKeys("primary"),
              label: "Adjust distance",
            },
            {
              shortcut: "Space",
              label: "Change clipping (Single / Line / Draw)",
            },
            {
              shortcut: getAdjustmentShortcutKeys("secondary"),
              label: "Adjust spacing (Line / Draw)",
            },
            {
              shortcut: getAdjustmentShortcutKeys("tertiary"),
              label: "Adjust offset (Line / Draw)",
            },
            ...artworkPickerShortcuts,
            { shortcut: "Enter", label: "Apply stroke" },
            { shortcut: "Esc", label: "Cancel stroke" },
            { shortcut: "Space", label: "Cycle overflow options (Fill)" },
            {
              shortcut: getAdjustmentShortcutKeys("secondary"),
              label: "Adjust height (Grass)",
            },
            {
              shortcut: getAdjustmentShortcutKeys("tertiary"),
              label: "Adjust end inset (Grass)",
            },
          ],
        },
        {
          shortcut: defaultTools.color.shortcut,
          label: defaultTools.color.name,
          icon: <ColorToolIcon className="h-5 w-5" />,
          subItems: [
            {
              shortcut: getAdjustmentShortcutKeys("primary"),
              label: "Adjust distance",
            },
            {
              shortcut: "Space",
              label: "Change clipping (Single / Line / Draw)",
            },
            {
              shortcut: getAdjustmentShortcutKeys("secondary"),
              label: "Adjust spacing (Line / Draw)",
            },
            {
              shortcut: getAdjustmentShortcutKeys("tertiary"),
              label: "Adjust offset (Line / Draw)",
            },
            ...artworkPickerShortcuts,
            { shortcut: "Enter", label: "Apply stroke" },
            { shortcut: "Esc", label: "Cancel stroke" },
            { shortcut: "Space", label: "Cycle overflow options (Fill)" },
            {
              shortcut: getAdjustmentShortcutKeys("secondary"),
              label: "Adjust height (Grass)",
            },
            {
              shortcut: getAdjustmentShortcutKeys("tertiary"),
              label: "Adjust end inset (Grass)",
            },
          ],
        },
        {
          shortcut: defaultTools.text.shortcut,
          label: defaultTools.text.name,
          icon: <TextTIcon className="h-5 w-5" />,
        },
        {
          shortcut: defaultTools.shape.shortcut,
          label: defaultTools.shape.name,
          subItems: [
            {
              shortcut: "Shift",
              label:
                "Constrain proportions (saved polygons keep their original ratio)",
            },
            {
              shortcut: `${modifier} + Drag`,
              label: "Keep proportions or snap rotation (shape handles)",
            },
            {
              shortcut: getAdjustmentShortcutKeys("primary"),
              label: "Ellipse vertices / star points",
            },
            {
              shortcut: getAdjustmentShortcutKeys("secondary"),
              label: "Star inner radius (%)",
            },
          ],
        },
        {
          shortcut: AI_GUIDE_SHORTCUT,
          label: "Create with AI",
          icon: <SparkleIcon />,
        },
      ],
    },
    {
      title: "Play mode",
      items: [
        {
          shortcut: "Enter",
          label: "Enter play mode (use a single selected Kuski as start)",
        },
        {
          shortcut: formatPlayShortcut(
            "Escape",
            toolIcons.playKeyBindings.escapeAlias,
          ),
          label: "Exit play mode",
        },
        {
          shortcut: formatShortcutCode(toolIcons.playKeyBindings.restart),
          label: "Restart run",
        },
        {
          shortcut: formatShortcutCode(toolIcons.playKeyBindings.throttle),
          label: "Throttle",
        },
        {
          shortcut: formatPlayShortcut(
            toolIcons.playKeyBindings.brake,
            toolIcons.playKeyBindings.brakeAlias,
          ),
          label: "Brake",
        },
        {
          shortcut: formatShortcutCode(toolIcons.playKeyBindings.turn),
          label: "Turn",
        },
        {
          shortcut: formatShortcutCode(toolIcons.playKeyBindings.voltLeft),
          label: "Rotate left",
        },
        {
          shortcut: formatShortcutCode(toolIcons.playKeyBindings.voltRight),
          label: "Rotate right",
        },
        {
          shortcut: formatShortcutCode(toolIcons.playKeyBindings.aloVolt),
          label: "Alo volt",
        },
        {
          shortcut: formatShortcutCode(toolIcons.playKeyBindings.rewind),
          label: "Hold to rewind",
        },
        {
          shortcut: formatShortcutCode(toolIcons.playKeyBindings.captureStart),
          label: "Capture test start",
        },
        {
          shortcut: getGoToPlayStartShortcut(toolIcons.playKeyBindings),
          label: "Go to active play start (in edit mode)",
        },
        {
          shortcut: `${formatShortcutCode(toolIcons.playKeyBindings.zoomIn)} / ${formatShortcutCode(toolIcons.playKeyBindings.zoomOut)}`,
          label: "Zoom in / out",
        },
      ],
    },
    {
      title: "Layers",
      items: [
        {
          shortcut: `${alternateModifier} + Click`,
          label: "Isolate within group / restore",
          icon: <EyeIcon />,
        },
        {
          shortcut: `${alternateModifier} + Click`,
          label: "Lock other layers in group / restore",
          icon: <LockKeyIcon />,
        },
      ],
    },
  ];
}
