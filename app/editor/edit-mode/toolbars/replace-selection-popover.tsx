import { Fragment, useEffect, useMemo, useRef, useState } from "react";
import { SpriteIcon } from "~/components/sprite-icon";
import { isColorSpriteName } from "~/components/standard-sprites";
import { Button } from "~/components/ui/button";
import { SelectionPreviewPopover } from "./selection-preview-popover";
import {
  SegmentedControl,
  SegmentedControlItem,
} from "~/components/ui/segmented-control";
import {
  Toolbar,
  ToolbarButton,
  ToolbarSeparator,
} from "~/components/ui/toolbar";
import { cn } from "~/utils/misc";
import {
  usePictureSprites,
  useTextureMaskSprites,
  useLgrAssets,
  useLgrSprite,
} from "~/components/use-lgr-assets";
import type { Picture } from "~/editor/elma-types";
import { useEditor } from "~/editor/use-editor-store";
import {
  getConvertibleSelectedObjects,
  type SelectTool,
  type ReplacementSource,
} from "../tools/select-tool";
import type { SelectionClipboard } from "../tools/selection-clipboard";
import { AppleToolbar } from "./apple-tool-control";
import { MissingAssetsSwitch } from "./missing-assets-switch";
import { ColorPaletteSwitch } from "./color-palette-switch";
import {
  PictureTexturePicker,
  formatMaskTitle,
  formatSpriteTitle,
  getTextureFillPreviewProps,
  getTexturePreviewClassName,
} from "./picture-texture-picker";
import { PicturePropertiesToolbar } from "./picture-properties-toolbar";
import { defaultAppleState } from "../tools/apple-tools";
import { getColorPalette } from "./color-palette";

type ObjectKind = "apples" | "killers" | "flowers";
type ReplacementKind = "object" | "pictures" | "textures" | "colors" | "copied";
const replacementKinds = [
  { value: "object", label: "Object" },
  { value: "pictures", label: "Picture" },
  { value: "textures", label: "Texture" },
  { value: "colors", label: "Color" },
  { value: "copied", label: "Clipboard" },
] as const;

type AssetChoice = {
  key: string;
  label: string;
  title?: string;
  previewSrc?: string;
  previewClassName?: string;
  previewStyle?: React.CSSProperties;
  width?: number;
  height?: number;
  group?: string;
  picture: Omit<Picture, "position">;
  keepMasks?: boolean;
};

function getInitialChoice(source: ReplacementSource | null) {
  const pictures =
    source?.pictures.filter(({ position }) =>
      source.selectedPictures.includes(position),
    ) ?? [];
  const pictureKind = (picture: Picture): ReplacementKind =>
    picture.texture
      ? "textures"
      : isColorSpriteName(picture.name)
        ? "colors"
        : "pictures";
  const first = pictures[0];
  const selectedObjects = source ? getConvertibleSelectedObjects(source) : [];
  const kind =
    first &&
    !selectedObjects.length &&
    !source?.selectedVertices.length &&
    pictures.every((picture) => pictureKind(picture) === pictureKind(first))
      ? pictureKind(first)
      : "object";
  const apple = source?.apples.find(({ position }) =>
    selectedObjects.includes(position),
  );
  const objectKind: ObjectKind =
    selectedObjects.length &&
    selectedObjects.every((position) => source?.killers.includes(position))
      ? "killers"
      : selectedObjects.length &&
          selectedObjects.every((position) =>
            source?.flowers.includes(position),
          )
        ? "flowers"
        : "apples";
  return {
    kind,
    objectKind,
    apple: apple
      ? { animation: apple.animation, gravity: apple.gravity }
      : defaultAppleState,
    picture: kind !== "object" ? first : undefined,
    hasTextures: pictures.some(({ texture }) => !!texture),
  };
}

export function ReplaceSelectionPopover({
  tool,
  anchor,
  onClose,
}: {
  tool: SelectTool;
  anchor: { getBoundingClientRect: () => DOMRect };
  onClose: () => void;
}) {
  const [source] = useState(() => tool.getReplacementSource());
  const [initial] = useState(() => getInitialChoice(source));
  const [kind, setKind] = useState<ReplacementKind>(initial.kind);
  const [objectKind, setObjectKind] = useState(initial.objectKind);
  const [apple, setApple] = useState(initial.apple);
  const [selection, setSelection] = useState<string | null>(null);
  const [overrides, setOverrides] = useState<
    Partial<Pick<Picture, "distance" | "clip">>
  >({});
  const [clipboard, setClipboard] = useState<SelectionClipboard | null>(null);
  const [clipboardError, setClipboardError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const request = useRef(0);
  const current = useEditor(
    () => !!source && tool.isReplacementSourceCurrent(source),
  );
  const { lgr, isLoaded } = useLgrAssets();
  const [showMissingPictures, setShowMissingPictures] = useState(false);
  const [showMissingTextures, setShowMissingTextures] = useState(false);
  const [showAllColors, setShowAllColors] = useState(false);
  const hasMissingPictures =
    isLoaded && lgr.getPictures(true).length > lgr.getPictures().length;
  const hasMissingTextures =
    isLoaded &&
    (lgr.getTextures(true, true).length > lgr.getTextures().length ||
      lgr.getTextureMasks(true).length > lgr.getTextureMasks().length);
  const pictureSprites = usePictureSprites(
    kind === "pictures",
    showMissingPictures,
  );
  const textureSprites = useTextureMaskSprites(
    kind === "textures",
    showMissingTextures,
  );
  const killerIcon = useLgrSprite("qkiller");
  const flowerIcon = useLgrSprite("qexit");
  const { ordered, baseNames } = useMemo(
    () => getColorPalette(lgr.getColorSprites()),
    // Assets load into the same LGR instance.
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [lgr, isLoaded],
  );
  const needsPicture =
    kind === "pictures" || kind === "textures" || kind === "colors";

  const choices = useMemo<AssetChoice[]>(() => {
    if (kind === "textures") {
      const groups = new Set<string>();
      return textureSprites.flatMap(({ texture, mask, ...sprite }) => {
        const group = texture.texture;
        const first = !groups.has(group);
        groups.add(group);
        const choice: AssetChoice = {
          key: JSON.stringify([group, mask]),
          group,
          label: formatMaskTitle(mask),
          title: `${formatSpriteTitle(group)} ${formatMaskTitle(mask)}`,
          previewSrc: sprite.maskedSrc ?? sprite.src,
          previewClassName: getTexturePreviewClassName(mask),
          width: sprite.width,
          height: sprite.height,
          picture: { name: "", ...texture, mask },
        };
        if (!first || !initial.hasTextures) return [choice];
        const preview = lgr.getSprite(group);
        const width = preview?.width;
        const height = preview?.height;
        return [
          {
            key: JSON.stringify([group]),
            group,
            label: "Keep masks",
            title: `${formatSpriteTitle(group)} · Keep masks`,
            previewSrc: lgr.getSpritePreview(group),
            ...getTextureFillPreviewProps(width, height),
            width,
            height,
            picture: { name: "", ...texture, mask },
            keepMasks: true,
          },
          choice,
        ];
      });
    }
    if (kind === "colors")
      return ordered.map(({ picture, rgb, width, height }) => ({
        key: picture.name,
        label: picture.name,
        title: `#${rgb
          .map((v) => v.toString(16).padStart(2, "0"))
          .join("")
          .toUpperCase()}`,
        previewSrc: lgr.getSpritePreview(picture.name),
        width,
        height,
        picture: { ...picture, texture: "", mask: "" },
      }));
    if (kind === "pictures")
      return pictureSprites.map(({ picture, src, width, height }) => ({
        key: picture.name,
        label: formatSpriteTitle(picture.name),
        previewSrc: src,
        width,
        height,
        picture: { ...picture, texture: "", mask: "" },
      }));
    return [];
  }, [kind, initial.hasTextures, lgr, ordered, pictureSprites, textureSprites]);

  const initialKey =
    initial.picture && kind === initial.kind
      ? kind === "textures"
        ? JSON.stringify([initial.picture.texture])
        : initial.picture.name
      : null;
  const preferredKey = selection ?? initialKey;
  const choice = preferredKey
    ? choices.find(({ key }) => key === preferredKey)
    : choices[0];
  const picture = choice?.picture;
  const visibleChoices =
    kind === "colors" && !showAllColors
      ? choices.filter(({ key }) => baseNames.has(key) || key === choice?.key)
      : choices;
  const properties = picture
    ? { ...tool.getReplacementPictureDefaults(picture), ...overrides }
    : undefined;
  const rowHeaders: Record<string, React.ReactNode> = {};
  let previousGroup: string | undefined;
  for (const item of visibleChoices) {
    if (item.group && item.group !== previousGroup) {
      rowHeaders[item.key] = (
        <span className="text-xs font-medium text-primary">
          {formatSpriteTitle(item.group)}
        </span>
      );
      previousGroup = item.group;
    }
  }

  const plan = useMemo(() => {
    if (!source || !current) return null;
    if (kind === "copied")
      return clipboard ? tool.planReplacement(source, clipboard) : null;
    const origin = { x: 0, y: 0 };
    const content: SelectionClipboard = {
      polygons: [],
      apples: [],
      killers: [],
      flowers: [],
      pictures: [],
    };
    if (kind === "object") {
      if (objectKind === "apples")
        content.apples.push({ ...apple, position: origin });
      else content[objectKind].push(origin);
      return tool.planReplacement(source, content);
    }
    if (!picture || !isLoaded) return null;
    content.pictures.push({ ...picture, position: origin });
    return tool.planReplacement(source, content, {
      ...overrides,
      keepMasks: choice.keepMasks,
    });
  }, [
    source,
    current,
    kind,
    clipboard,
    tool,
    objectKind,
    apple,
    picture,
    isLoaded,
    overrides,
    choice,
  ]);

  useEffect(() => {
    tool.setReplacementDraft(
      plan && typeof plan !== "string" ? plan : undefined,
    );
    return () => tool.setReplacementDraft();
  }, [tool, plan]);
  useEffect(() => {
    if (!current) onClose();
  }, [current, onClose]);
  useEffect(
    () => () => {
      request.current++;
    },
    [],
  );

  function apply() {
    if (plan && typeof plan !== "string" && tool.applyReplacement(plan))
      onClose();
  }

  async function readClipboard() {
    const id = ++request.current;
    setBusy(true);
    setClipboard(null);
    setClipboardError(null);
    try {
      const result = await tool.readReplacementClipboard();
      if (id !== request.current) return;
      setClipboard(result);
      if (!result) setClipboardError("Copy level elements in Bear first.");
    } catch {
      if (id === request.current)
        setClipboardError("Could not read the clipboard. Try again.");
    } finally {
      if (id === request.current) setBusy(false);
    }
  }
  function changeKind(value: ReplacementKind | null) {
    if (!value || value === kind) return;
    request.current++;
    setBusy(false);
    setKind(value);
    setSelection(null);
    setOverrides({});
    if (value === "copied") void readClipboard();
  }

  return (
    <SelectionPreviewPopover
      title="Convert to"
      anchor={anchor}
      onClose={onClose}
      onApply={apply}
    >
      <SegmentedControl<ReplacementKind>
        aria-label="Type"
        value={kind}
        onValueChange={changeKind}
      >
        {replacementKinds.map(({ value, label }) => (
          <SegmentedControlItem
            key={value}
            value={value}
            className="h-7 px-1.5 text-xs"
          >
            {label}
          </SegmentedControlItem>
        ))}
      </SegmentedControl>
      {kind === "object" && (
        <Toolbar aria-label="Objects" className="flex-wrap self-start">
          <AppleToolbar
            orientation="horizontal"
            withShortcuts={false}
            className="flex-wrap border-0 bg-transparent p-0 shadow-none"
            isSelected={objectKind === "apples"}
            currentAnimation={apple.animation}
            currentGravity={apple.gravity}
            onAnimationChange={(animation) => {
              setObjectKind("apples");
              setApple((current) => ({ ...current, animation }));
            }}
            onGravityChange={(gravity) => {
              setObjectKind("apples");
              setApple((current) => ({ ...current, gravity }));
            }}
          />
          {(
            [
              { kind: "killers", label: "Killer", src: killerIcon.src },
              { kind: "flowers", label: "Flower", src: flowerIcon.src },
            ] as const
          ).map(({ kind, label, src }) => (
            <Fragment key={kind}>
              <ToolbarSeparator />
              <ToolbarButton
                size="sm"
                aria-label={label}
                aria-pressed={objectKind === kind}
                isLoading={!src}
                className={cn(objectKind === kind && "bg-primary-hover/50")}
                onClick={() => setObjectKind(kind)}
              >
                <SpriteIcon src={src} />
              </ToolbarButton>
            </Fragment>
          ))}
        </Toolbar>
      )}
      {needsPicture && (
        <>
          <div className="flex flex-wrap items-center gap-2">
            {kind === "pictures" && hasMissingPictures && (
              <MissingAssetsSwitch
                checked={showMissingPictures}
                onCheckedChange={setShowMissingPictures}
              />
            )}
            {kind === "textures" && hasMissingTextures && (
              <MissingAssetsSwitch
                checked={showMissingTextures}
                onCheckedChange={setShowMissingTextures}
              />
            )}
            {kind === "colors" && ordered.length > baseNames.size && (
              <ColorPaletteSwitch
                count={ordered.length}
                checked={showAllColors}
                onCheckedChange={setShowAllColors}
              />
            )}
            {properties && (
              <PicturePropertiesToolbar
                className="ml-auto w-auto"
                variant="compact-inline"
                distance={properties.distance}
                clip={properties.clip}
                onDistanceChange={(distance) =>
                  setOverrides((current) => ({ ...current, distance }))
                }
                onClipChange={(clip) =>
                  setOverrides((current) => ({ ...current, clip }))
                }
              />
            )}
          </div>
          <div className="max-h-64 overflow-y-auto">
            <PictureTexturePicker
              embedded
              compact
              maxColumns={showAllColors && kind === "colors" ? 6 : 4}
              rowHeaders={kind === "textures" ? rowHeaders : undefined}
              items={visibleChoices.map((item) => ({
                ...item,
                isSelected: item.key === choice?.key,
                onActivate: () => setSelection(item.key),
              }))}
              maxSpriteDimension={Math.max(
                1,
                ...visibleChoices.map(({ width, height }) =>
                  Math.max(width ?? 0, height ?? 0),
                ),
              )}
            />
            {!visibleChoices.length && (
              <p className="text-xs text-secondary">
                No assets available in this LGR.
              </p>
            )}
          </div>
        </>
      )}
      {busy && (
        <span role="status" className="text-xs text-secondary">
          Reading clipboard…
        </span>
      )}
      {(typeof plan === "string" || clipboardError) && (
        <span role="status" className="text-xs text-secondary">
          {typeof plan === "string" ? plan : clipboardError}
        </span>
      )}
      <div className="flex justify-end gap-2">
        {kind === "copied" && clipboardError && (
          <Button size="sm" onClick={() => void readClipboard()}>
            Read clipboard
          </Button>
        )}
        <Button
          variant="accent"
          size="sm"
          disabled={!plan || typeof plan === "string" || busy}
          onClick={apply}
        >
          Apply
        </Button>
      </div>
    </SelectionPreviewPopover>
  );
}
