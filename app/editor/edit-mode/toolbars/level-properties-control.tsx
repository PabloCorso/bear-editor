import { InfoIcon, WarningIcon } from "@phosphor-icons/react/dist/ssr";
import { useState, type Ref } from "react";
import { ToolbarButton } from "~/components/ui/toolbar";
import { cn } from "~/utils/misc";
import { useLgrAssets, useTextureSprites } from "~/components/use-lgr-assets";
import { PictureIcon } from "~/components/sprite-icon";
import {
  Tooltip,
  TooltipContent,
  TooltipTrigger,
} from "~/components/ui/tooltip";
import { Button, IconButton } from "~/components/ui/button";
import {
  useEditor,
  useEditorActions,
  useEditorHistory,
} from "~/editor/use-editor-store";
import {
  FloatingToolbar,
  FloatingToolbarAnchor,
  FloatingToolbarContent,
  FloatingToolbarPanel,
  FloatingToolbarTrigger,
} from "./floating-toolbar";
import { LgrSelect } from "~/components/lgr-select";
import { MissingAssetsSwitch } from "./missing-assets-switch";
import { GroundSkyTexturesIcon } from "./ground-sky-textures-icon";
import { formatSpriteTitle } from "./picture-texture-picker";
import { LEVEL_PROPERTIES_SHORTCUT } from "./keyboard-shortcuts";

export function LevelPropertiesControl({
  detailsOpen,
  onOpenDetails,
  triggerRef,
}: {
  triggerRef?: Ref<HTMLButtonElement>;
  detailsOpen: boolean;
  onOpenDetails: () => void;
}) {
  const [open, setOpen] = useState(false);
  const history = useEditorHistory();
  const { setGround, setLgr, setSky } = useEditorActions();
  const lgrAssets = useLgrAssets();

  const [showMissing, setShowMissing] = useState(false);
  const { lgr, isLoaded } = lgrAssets;
  const hasMissingTextures =
    isLoaded &&
    lgr.getTextures(false, true).length > lgr.getTextures(false).length;
  const textureSprites = useTextureSprites(
    false,
    showMissing && hasMissingTextures,
  );
  const groundTexture = useEditor((state) => state.ground);
  const levelLgrName = useEditor((state) => state.lgr);
  const skyTexture = useEditor((state) => state.sky);
  const pictures = useEditor((state) => state.pictures);
  const texturePreviews = new Map(
    textureSprites.map(({ texture, maskedSrc, src }) => [
      texture.texture,
      maskedSrc ?? src,
    ]),
  );
  const grassPreview = lgr.getSpritePreview("qgrass");
  if (grassPreview) texturePreviews.set("qgrass", grassPreview);
  const allTextures = [
    ...new Set([...texturePreviews.keys(), groundTexture, skyTexture]),
  ];
  if (lgrAssets.lgr.hasExtendedTextureAssets()) {
    allTextures.sort((left, right) => left.localeCompare(right));
  }
  const missingAssets = lgrAssets.isLoaded
    ? [
        ...new Set(
          [
            groundTexture,
            skyTexture,
            ...pictures.flatMap((p) => [p.name, p.texture, p.mask]),
          ].filter((name) => name && !lgrAssets.lgr.getSprite(name)),
        ),
      ]
    : [];
  const handleSkyTextureSelect = (nextSky: string) => {
    const previousSky = skyTexture;
    const previousGround = groundTexture;
    if (nextSky === previousSky) return;

    history.execute({ kind: "texture.change-sky" }, () => {
      if (nextSky === previousGround) setGround(previousSky);
      setSky(nextSky);
    });
  };

  const handleGroundTextureSelect = (nextGround: string) => {
    const previousSky = skyTexture;
    const previousGround = groundTexture;
    if (nextGround === previousGround) return;

    history.execute({ kind: "texture.change-ground" }, () => {
      if (nextGround === previousSky) setSky(previousGround);
      setGround(nextGround);
    });
  };

  const skySrc = lgrAssets.lgr.getSpritePreview(skyTexture);
  const groundSrc = lgrAssets.lgr.getSpritePreview(groundTexture);
  const isLoading = !lgrAssets.isLoaded;
  return (
    <FloatingToolbar
      open={open}
      onOpenChange={(nextOpen, eventDetails) => {
        if (!nextOpen && detailsOpen) {
          eventDetails.cancel();
          return;
        }
        setOpen(nextOpen);
      }}
    >
      <FloatingToolbarAnchor>
        <Tooltip>
          <TooltipTrigger>
            <FloatingToolbarTrigger>
              <ToolbarButton
                ref={triggerRef}
                aria-label="Level properties"
                aria-keyshortcuts={LEVEL_PROPERTIES_SHORTCUT}
                aria-expanded={open}
                isLoading={isLoading}
                disabled={isLoading}
              >
                <GroundSkyTexturesIcon skySrc={skySrc} groundSrc={groundSrc} />
              </ToolbarButton>
            </FloatingToolbarTrigger>
          </TooltipTrigger>
          <TooltipContent side="bottom" className="flex items-center gap-2">
            Level properties
            <span className="text-secondary">{LEVEL_PROPERTIES_SHORTCUT}</span>
          </TooltipContent>
        </Tooltip>
      </FloatingToolbarAnchor>
      <FloatingToolbarContent side="bottom" align="center">
        <FloatingToolbarPanel
          orientation="vertical"
          className="w-max max-w-[calc(100vw-2rem)] flex-col items-stretch gap-2 pl-4"
        >
          <div className="flex items-center justify-between gap-3 pb-1">
            <h2 className="text-sm font-semibold">Level properties</h2>
            <Button
              type="button"
              size="sm"
              iconBefore={<InfoIcon />}
              onClick={onOpenDetails}
            >
              Details
            </Button>
          </div>
          {hasMissingTextures && (
            <MissingAssetsSwitch
              checked={showMissing}
              onCheckedChange={setShowMissing}
            />
          )}
          <TexturePickerRow
            label="Sky"
            selectedTexture={skyTexture}
            textures={allTextures}
            texturePreviews={texturePreviews}
            onSelect={handleSkyTextureSelect}
            tooltipSide="top"
          />
          <TexturePickerRow
            label="Ground"
            selectedTexture={groundTexture}
            textures={allTextures}
            texturePreviews={texturePreviews}
            onSelect={handleGroundTextureSelect}
          />
          <div className="flex min-w-0 items-center justify-between gap-3 pt-2">
            <div className="w-12 text-xs font-semibold">LGR</div>
            <LgrSelect
              value={levelLgrName}
              onValueChange={setLgr}
              aria-label="Level LGR"
              className="ml-auto h-8 w-44 min-w-0 shrink text-xs"
            />
          </div>
          {lgrAssets.error ? (
            <p className="max-w-64 pl-15 text-xs text-red-300">
              {lgrAssets.error}
            </p>
          ) : null}
          {lgrAssets.status && (
            <p
              role="status"
              className="flex max-w-72 items-start gap-1.5 text-xs text-amber-400"
            >
              <WarningIcon aria-hidden="true" className="size-4 shrink-0" />
              {lgrAssets.status}
            </p>
          )}
          {missingAssets.length > 0 && (
            <p
              className="max-w-72 text-xs text-secondary"
              title={missingAssets.join(", ")}
            >
              {missingAssets.length} missing{" "}
              {missingAssets.length === 1 ? "asset" : "assets"} in preview.
              References are kept.
            </p>
          )}
        </FloatingToolbarPanel>
      </FloatingToolbarContent>
    </FloatingToolbar>
  );
}

type TexturePickerRowProps = {
  label: string;
  selectedTexture: string;
  textures: string[];
  texturePreviews: Map<string, string | undefined>;
  onSelect: (texture: string) => void;
  tooltipSide?: "top" | "bottom";
};

function TexturePickerRow({
  label,
  selectedTexture,
  textures,
  texturePreviews,
  onSelect,
  tooltipSide = "bottom",
}: TexturePickerRowProps) {
  return (
    <div className="flex min-w-0 items-start gap-3">
      <div className="w-12 shrink-0 self-center text-xs font-semibold">
        {label}
      </div>
      <div className="flex min-w-0 gap-2 overflow-x-auto p-1">
        {textures.map((textureName) => {
          const textureLabel = formatSpriteTitle(textureName);
          const selected = selectedTexture === textureName;
          return (
            <Tooltip key={textureName}>
              <TooltipTrigger>
                <IconButton
                  type="button"
                  aria-label={`${label}: ${textureLabel}`}
                  aria-pressed={selected}
                  onClick={() => onSelect(textureName)}
                  className={cn("overflow-clip p-0 hover:opacity-90", {
                    "outline-2 outline-offset-2 outline-blue-400": selected,
                  })}
                >
                  <PictureIcon
                    className="h-full w-full bg-cover bg-center"
                    src={texturePreviews.get(textureName)}
                  />
                </IconButton>
              </TooltipTrigger>
              <TooltipContent side={tooltipSide}>{textureLabel}</TooltipContent>
            </Tooltip>
          );
        })}
      </div>
    </div>
  );
}
