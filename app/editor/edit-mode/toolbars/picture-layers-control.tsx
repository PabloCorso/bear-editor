import {
  ArrowRightIcon,
  CaretRightIcon,
  StackIcon,
} from "@phosphor-icons/react/dist/ssr";
import { useMemo, useRef, useState } from "react";
import { useLgrAssets } from "~/components/use-lgr-assets";
import { Button } from "~/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuCheckboxItem,
  DropdownMenuContent,
  DropdownMenuGroup,
  DropdownMenuItem,
  DropdownMenuSub,
  DropdownMenuSubContent,
  DropdownMenuSubTrigger,
  DropdownMenuTrigger,
} from "~/components/ui/dropdown-menu";
import {
  Tooltip,
  TooltipContent,
  TooltipTrigger,
} from "~/components/ui/tooltip";
import type { Picture } from "~/editor/elma-types";
import {
  getPictureLayerAssetKey,
  isPictureLayerAssetVisible,
} from "~/editor/picture-layer-visibility";
import {
  useEditor,
  useEditorActions,
  useEditorStore,
} from "~/editor/use-editor-store";
import type { SelectTool } from "../tools/select-tool";
import { isPictureSelectable } from "../tools/selection-visibility";
import { FilterCheck } from "./filter-check";
import {
  getPictureFilterLabel,
  PictureFilterPreview,
} from "./picture-filter-asset";

type LayerAsset = {
  key: string;
  picture: Picture;
  label: string;
  count: number;
};
type PictureLayer = {
  distance: number;
  count: number;
  assets: Map<string, LayerAsset>;
};

const rowActionClassName =
  "h-8 w-8 shrink-0 justify-center p-0 text-secondary data-highlighted:bg-primary-hover";

export function PictureLayersControl() {
  const [openDistance, setOpenDistance] = useState<number | null>(null);
  const selectionAnchor = useRef<number | null>(null);
  const pictures = useEditor((state) => state.pictures);
  const pictureLayerVisibility = useEditor(
    (state) => state.pictureLayerVisibility,
  );
  const levelVisibility = useEditor((state) => state.levelVisibility);
  const store = useEditorStore();
  const assets = useLgrAssets();
  const {
    setPictureLayerVisible,
    setPictureLayerAssetVisible,
    setAllPictureLayersVisible,
  } = useEditorActions();

  const layers = useMemo(() => getLayers(pictures), [pictures]);
  const visibility = layers.map((layer) => {
    const visible = [...layer.assets.keys()].filter((key) =>
      isPictureLayerAssetVisible(pictureLayerVisibility, layer.distance, key),
    );
    return getCheckedState(visible.length, layer.assets.size);
  });
  const allChecked = visibility.every((checked) => checked === true)
    ? Boolean(layers.length)
    : visibility.some((checked) => checked !== false)
      ? "mixed"
      : false;
  const hasHidden = layers.length > 0 && allChecked !== true;
  const selectableDistances = useMemo(
    () =>
      new Set(
        pictures
          .filter((picture) =>
            isPictureSelectable(
              { levelVisibility, pictureLayerVisibility },
              picture,
            ),
          )
          .map(({ distance }) => distance),
      ),
    [pictures, levelVisibility, pictureLayerVisibility],
  );

  function selectLayer(distance: number, extend = false, asset?: string) {
    const { activeToolId, actions } = store.getState();
    const select = actions.getTool<SelectTool>("select");
    if (!select) return;
    const anchor = extend ? (selectionAnchor.current ?? distance) : distance;
    const distances = new Set(
      layers
        .filter(
          (layer) =>
            layer.distance >= Math.min(anchor, distance) &&
            layer.distance <= Math.max(anchor, distance),
        )
        .map((layer) => layer.distance),
    );
    if (activeToolId !== "select") actions.activateTool("select");
    if (select.selectPictureLayer(distances, asset) && !extend) {
      selectionAnchor.current = distance;
    }
  }

  return (
    <DropdownMenu
      modal={false}
      onOpenChange={(open) => {
        if (!open) {
          setOpenDistance(null);
          selectionAnchor.current = null;
        }
      }}
    >
      <Tooltip>
        <TooltipTrigger>
          <DropdownMenuTrigger>
            <Button
              type="button"
              aria-label={hasHidden ? "Layers, some hidden" : "Layers"}
              iconBefore={<StackIcon />}
              iconSize="md"
              className="gap-1.5 px-2"
              variant={hasHidden ? "accent" : "default"}
            >
              Layers
            </Button>
          </DropdownMenuTrigger>
        </TooltipTrigger>
        <TooltipContent side="bottom">Layers</TooltipContent>
      </Tooltip>
      <DropdownMenuContent align="start" collisionPadding={16} className="w-64">
        {layers.length > 0 ? (
          <>
            <div className="sticky -top-1 z-10 bg-screen p-0.5">
              <VisibilityCheckbox
                checked={allChecked}
                onCheckedChange={() =>
                  setAllPictureLayersVisible(allChecked !== true)
                }
              >
                All layers
              </VisibilityCheckbox>
            </div>
            <DropdownMenuGroup aria-label="Layers by distance, front to back">
              {layers.map(({ distance, count, assets: layerAssets }, index) => {
                const checked = visibility[index];
                const canSelect = selectableDistances.has(distance);
                const selectLabel = `Select distance ${distance}`;
                const preview = [...layerAssets.values()].reduce(
                  (mostUsed, asset) =>
                    asset.count > mostUsed.count ? asset : mostUsed,
                );
                return (
                  <div
                    key={distance}
                    className="flex items-center gap-0.5 p-0.5"
                  >
                    <VisibilityCheckbox
                      checked={checked}
                      onCheckedChange={() =>
                        setPictureLayerVisible(distance, checked !== true)
                      }
                    >
                      <PictureFilterPreview
                        picture={preview.picture}
                        assets={assets}
                      />
                      <span className="min-w-0 flex-1 truncate">
                        Distance {distance}
                      </span>
                      <span className="text-xs text-secondary">{count}</span>
                    </VisibilityCheckbox>
                    <DropdownMenuItem
                      aria-label={selectLabel}
                      title={`${selectLabel} (Shift-click to select a range)`}
                      className={rowActionClassName}
                      closeOnClick={false}
                      disabled={!canSelect}
                      onClick={(event) => selectLayer(distance, event.shiftKey)}
                      iconBefore={<ArrowRightIcon weight="bold" />}
                    />
                    {layerAssets.size > 1 && (
                      <DropdownMenuSub
                        open={openDistance === distance}
                        onOpenChange={(open) =>
                          setOpenDistance((current) =>
                            open
                              ? distance
                              : current === distance
                                ? null
                                : current,
                          )
                        }
                      >
                        <DropdownMenuSubTrigger
                          openOnHover={false}
                          className={rowActionClassName}
                          iconAfter={<CaretRightIcon weight="bold" />}
                          aria-label={`Filter distance ${distance}`}
                        />
                        <DropdownMenuSubContent className="w-56" sideOffset={4}>
                          <DropdownMenuGroup>
                            {[...layerAssets.values()]
                              .sort((a, b) =>
                                a.label.localeCompare(b.label, undefined, {
                                  numeric: true,
                                }),
                              )
                              .map(
                                ({
                                  key,
                                  picture,
                                  label,
                                  count: assetCount,
                                }) => {
                                  const visible = isPictureLayerAssetVisible(
                                    pictureLayerVisibility,
                                    distance,
                                    key,
                                  );
                                  return (
                                    <div
                                      key={key}
                                      className="flex items-center gap-0.5"
                                    >
                                      <VisibilityCheckbox
                                        checked={visible}
                                        onCheckedChange={(nextVisible) =>
                                          setPictureLayerAssetVisible(
                                            distance,
                                            key,
                                            nextVisible,
                                          )
                                        }
                                      >
                                        <PictureFilterPreview
                                          picture={picture}
                                          assets={assets}
                                        />
                                        <span className="min-w-0 flex-1 truncate">
                                          {label}
                                        </span>
                                        <span className="text-xs text-secondary">
                                          {assetCount}
                                        </span>
                                      </VisibilityCheckbox>
                                      <DropdownMenuItem
                                        aria-label={`Select ${label} at distance ${distance}`}
                                        title={`Select ${label}`}
                                        className={rowActionClassName}
                                        disabled={
                                          !visible ||
                                          !isPictureSelectable(
                                            {
                                              levelVisibility,
                                              pictureLayerVisibility,
                                            },
                                            picture,
                                          )
                                        }
                                        onClick={() =>
                                          selectLayer(distance, false, key)
                                        }
                                        iconBefore={
                                          <ArrowRightIcon weight="bold" />
                                        }
                                      />
                                    </div>
                                  );
                                },
                              )}
                          </DropdownMenuGroup>
                        </DropdownMenuSubContent>
                      </DropdownMenuSub>
                    )}
                  </div>
                );
              })}
            </DropdownMenuGroup>
          </>
        ) : (
          <p className="px-2 py-2 text-xs text-secondary">
            Add a picture, texture, or color to create a layer.
          </p>
        )}
      </DropdownMenuContent>
    </DropdownMenu>
  );
}

function VisibilityCheckbox({
  checked,
  onCheckedChange,
  children,
}: {
  checked: boolean | "mixed";
  onCheckedChange: (checked: boolean) => void;
  children: React.ReactNode;
}) {
  return (
    <DropdownMenuCheckboxItem
      checked={checked === true}
      aria-checked={checked}
      indicator={<FilterCheck checked={checked} />}
      onCheckedChange={onCheckedChange}
      className="h-8 min-w-0 flex-1 gap-1.5 px-1.5 py-0 data-highlighted:bg-primary-hover"
    >
      {children}
    </DropdownMenuCheckboxItem>
  );
}

function getCheckedState(visible: number, total: number) {
  if (!visible) return false;
  return visible === total ? true : "mixed";
}

function getLayers(pictures: Picture[]) {
  const layers = new Map<number, PictureLayer>();
  for (const picture of pictures) {
    const { distance } = picture;
    let layer = layers.get(distance);
    if (!layer) {
      layer = { distance, count: 0, assets: new Map() };
      layers.set(distance, layer);
    }
    layer.count++;
    const key = getPictureLayerAssetKey(picture);
    const existing = layer.assets.get(key);
    if (existing) existing.count++;
    else {
      layer.assets.set(key, {
        key,
        picture,
        label: getPictureFilterLabel(picture),
        count: 1,
      });
    }
  }
  return [...layers.values()].sort((a, b) => a.distance - b.distance);
}
