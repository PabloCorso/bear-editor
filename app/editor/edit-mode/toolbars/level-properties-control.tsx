import { useState } from "react";
import { ToolbarButton } from "~/components/ui/toolbar";
import { cn } from "~/utils/misc";
import { useLgrAssets, useTextureSprites } from "~/components/use-lgr-assets";
import { PictureIcon } from "~/components/sprite-icon";
import {
  Tooltip,
  TooltipContent,
  TooltipTrigger,
} from "~/components/ui/tooltip";
import { IconButton } from "~/components/ui/button";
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

export function LevelPropertiesControl() {
  const [open, setOpen] = useState(false);
  const history = useEditorHistory();
  const { setGround, setLgr, setSky } = useEditorActions();
  const lgrAssets = useLgrAssets();

  const textureSprites = useTextureSprites();
  const groundTexture = useEditor((state) => state.ground);
  const levelLgrName = useEditor((state) => state.lgr);
  const skyTexture = useEditor((state) => state.sky);
  const pictures = useEditor((state) => state.pictures);
  const grassSrc = lgrAssets.lgr.getSpritePreview("qgrass");
  const allTextures = [
    ...new Set([
      ...textureSprites.map(({ texture }) => texture.texture),
      groundTexture,
      skyTexture,
    ]),
  ].filter((name) => name.toLowerCase() !== "qgrass");
  if (
    grassSrc ||
    groundTexture.toLowerCase() === "qgrass" ||
    skyTexture.toLowerCase() === "qgrass"
  ) {
    allTextures.push("qgrass");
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
  const groundTextureSprite = textureSprites.find(
    ({ texture }) => texture.texture === groundTexture,
  );
  const skyTextureSprite = textureSprites.find(
    ({ texture }) => texture.texture === skyTexture,
  );

  const handleSkyTextureSelect = (nextSky: string) => {
    const previousSky = skyTexture;
    const previousGround = groundTexture;
    if (nextSky.toLowerCase() === previousSky.toLowerCase()) return;

    history.execute({ kind: "texture.change-sky" }, () => {
      if (nextSky.toLowerCase() === previousGround.toLowerCase())
        setGround(previousSky);
      setSky(nextSky);
    });
  };

  const handleGroundTextureSelect = (nextGround: string) => {
    const previousSky = skyTexture;
    const previousGround = groundTexture;
    if (nextGround.toLowerCase() === previousGround.toLowerCase()) return;

    history.execute({ kind: "texture.change-ground" }, () => {
      if (nextGround.toLowerCase() === previousSky.toLowerCase())
        setSky(previousGround);
      setGround(nextGround);
    });
  };

  const skySrc =
    skyTexture.toLowerCase() === "qgrass"
      ? grassSrc
      : (skyTextureSprite?.maskedSrc ?? skyTextureSprite?.src);
  const groundSrc =
    groundTexture.toLowerCase() === "qgrass"
      ? grassSrc
      : (groundTextureSprite?.maskedSrc ?? groundTextureSprite?.src);
  const isLoading = !lgrAssets.isLoaded;
  return (
    <FloatingToolbar open={open} onOpenChange={setOpen}>
      <FloatingToolbarAnchor>
        <Tooltip>
          <TooltipTrigger>
            <FloatingToolbarTrigger>
              <ToolbarButton
                aria-label="Level properties"
                aria-expanded={open}
                isLoading={isLoading}
                disabled={isLoading}
              >
                <LevelTextureIcon skySrc={skySrc} groundSrc={groundSrc} />
              </ToolbarButton>
            </FloatingToolbarTrigger>
          </TooltipTrigger>
          <TooltipContent side="bottom">Level properties</TooltipContent>
        </Tooltip>
      </FloatingToolbarAnchor>
      <FloatingToolbarContent side="bottom" align="center">
        <FloatingToolbarPanel
          orientation="vertical"
          className="w-max max-w-[calc(100vw-2rem)] flex-col items-stretch gap-2 pl-4"
        >
          <TexturePickerRow
            label="Sky"
            selectedTexture={skyTexture}
            textures={allTextures}
            textureSprites={textureSprites}
            grassSrc={grassSrc}
            onSelect={handleSkyTextureSelect}
            tooltipSide="top"
          />
          <TexturePickerRow
            label="Ground"
            selectedTexture={groundTexture}
            textures={allTextures}
            textureSprites={textureSprites}
            grassSrc={grassSrc}
            onSelect={handleGroundTextureSelect}
          />
          <div className="flex min-w-0 items-center justify-between gap-3 border-t border-separator pt-2">
            <div className="w-12 text-xs font-semibold">LGR</div>
            <LgrSelect
              value={levelLgrName}
              onValueChange={setLgr}
              aria-label="Level LGR"
              className="ml-auto h-8 w-fit min-w-0 text-xs"
            />
          </div>
          {lgrAssets.error ? (
            <p className="max-w-64 pl-15 text-xs text-red-300">
              {lgrAssets.error}
            </p>
          ) : null}
          {lgrAssets.status && (
            <p role="status" className="max-w-72 text-xs text-secondary">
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

function LevelTextureIcon({
  skySrc,
  groundSrc,
}: {
  skySrc?: string;
  groundSrc?: string;
}) {
  if (!skySrc || !groundSrc) {
    return <span aria-hidden="true" className="h-6 w-6" />;
  }

  return (
    <span className="relative h-6 w-6 overflow-hidden rounded-sm bg-screen">
      <PictureIcon
        className="absolute inset-0 h-full w-full bg-cover bg-center bg-no-repeat"
        src={skySrc}
        style={{ clipPath: "polygon(0 0, 100% 0, 0 100%)" }}
      />
      <PictureIcon
        className="absolute inset-0 h-full w-full bg-cover bg-center bg-no-repeat"
        src={groundSrc}
        style={{ clipPath: "polygon(100% 0, 100% 100%, 0 100%)" }}
      />
    </span>
  );
}

type TexturePickerRowProps = {
  label: string;
  selectedTexture: string;
  textures: string[];
  textureSprites: ReturnType<typeof useTextureSprites>;
  grassSrc?: string;
  onSelect: (texture: string) => void;
  tooltipSide?: "top" | "bottom";
};

function TexturePickerRow({
  label,
  selectedTexture,
  textures,
  textureSprites,
  grassSrc,
  onSelect,
  tooltipSide = "bottom",
}: TexturePickerRowProps) {
  return (
    <div className="flex min-w-0 items-start gap-3">
      <div className="w-12 shrink-0 self-center text-xs font-semibold">{label}</div>
      <div className="flex min-w-0 gap-2 overflow-x-auto p-1">
        {textures.map((textureName) => {
          const textureSprite = textureSprites.find(
            ({ texture }) => texture.texture === textureName,
          );
          const textureLabel = textureName === "qgrass" ? "Grass" : textureName;
          const selected =
            selectedTexture.toLowerCase() === textureName.toLowerCase();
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
                    src={
                      textureName === "qgrass"
                        ? grassSrc
                        : (textureSprite?.maskedSrc ?? textureSprite?.src)
                    }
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
