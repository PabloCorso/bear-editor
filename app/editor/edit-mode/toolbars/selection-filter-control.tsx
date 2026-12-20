import { CaretDownIcon, FunnelIcon } from "@phosphor-icons/react/dist/ssr";
import { ToolbarButton } from "~/components/ui/toolbar";
import {
  DropdownMenu,
  DropdownMenuCheckboxItem,
  DropdownMenuContent,
  DropdownMenuGroup,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "~/components/ui/dropdown-menu";
import { Icon } from "~/components/ui/icon";
import {
  Tooltip,
  TooltipContent,
  TooltipTrigger,
} from "~/components/ui/tooltip";
import { useEditor, useEditorActions } from "~/editor/use-editor-store";
import {
  selectionKinds,
  type SelectSelectionKind,
} from "../tools/selection-visibility";
import {
  SelectionFilterCheck,
  useSelectionGroupIcons,
} from "./selection-filter-items";

// Session starts and imported reference images follow the corresponding
// Start/Pictures filter. They remain distinct in post-selection actions.
const groups: {
  label: string;
  kinds: [SelectSelectionKind, ...SelectSelectionKind[]];
}[] = [
  { label: "Ground polygons", kinds: ["groundVertices"] },
  { label: "Grass polygons", kinds: ["grassVertices"] },
  { label: "Apples", kinds: ["apples"] },
  { label: "Killers", kinds: ["killers"] },
  { label: "Flowers", kinds: ["flowers"] },
  { label: "Start", kinds: ["start", "sessionArtifacts"] },
  { label: "Pictures", kinds: ["pictures", "referenceImages"] },
  { label: "Colors", kinds: ["colors"] },
  { label: "Textures", kinds: ["textures"] },
];

const itemClassName =
  "flex h-8 min-w-0 cursor-pointer items-center gap-1.5 px-1.5 py-0 text-left data-highlighted:bg-primary-hover";

export function SelectionFilterControl() {
  const kinds = useEditor((state) => state.selectionKinds);
  const filtered = kinds.length !== selectionKinds.length;
  return (
    <DropdownMenu modal={false}>
      <Tooltip>
        <TooltipTrigger>
          <DropdownMenuTrigger>
            <ToolbarButton
              aria-label={
                filtered ? "Selection filter (active)" : "Selection filter"
              }
              variant={filtered ? "accent" : "default"}
              className="gap-1 p-2"
              iconOnly={false}
              iconBefore={<FunnelIcon weight={filtered ? "fill" : "regular"} />}
              iconAfter={
                <Icon size="xs">
                  <CaretDownIcon />
                </Icon>
              }
            />
          </DropdownMenuTrigger>
        </TooltipTrigger>
        <TooltipContent side="bottom">
          {filtered ? "Selection filter (active)" : "Selection filter"}
        </TooltipContent>
      </Tooltip>
      <DropdownMenuContent side="bottom" align="start" collisionPadding={16}>
        <SelectionFilterItems />
      </DropdownMenuContent>
    </DropdownMenu>
  );
}

function SelectionFilterItems() {
  const kinds = useEditor((state) => state.selectionKinds);
  const { setSelectionKinds } = useEditorActions();
  const icons = useSelectionGroupIcons();

  const allChecked = kinds.length === selectionKinds.length;
  const someChecked = kinds.length > 0 && !allChecked;

  return (
    <>
      <DropdownMenuGroup className="w-56">
        <DropdownMenuCheckboxItem
          checked={allChecked}
          aria-checked={someChecked ? "mixed" : allChecked}
          indicator={
            <SelectionFilterCheck
              checked={allChecked}
              indeterminate={someChecked}
            />
          }
          onCheckedChange={(checked) =>
            setSelectionKinds(checked ? selectionKinds : [])
          }
          className={itemClassName}
        >
          All
        </DropdownMenuCheckboxItem>
      </DropdownMenuGroup>
      <DropdownMenuSeparator />
      <DropdownMenuGroup>
        {groups.map((group) => {
          const checked = group.kinds.every((kind) => kinds.includes(kind));
          const indeterminate =
            !checked && group.kinds.some((kind) => kinds.includes(kind));
          return (
            <DropdownMenuCheckboxItem
              key={group.label}
              checked={checked}
              aria-checked={indeterminate ? "mixed" : checked}
              indicator={
                <SelectionFilterCheck
                  checked={checked}
                  indeterminate={indeterminate}
                />
              }
              onCheckedChange={(nextChecked) =>
                setSelectionKinds(
                  selectionKinds.filter((kind) =>
                    group.kinds.includes(kind)
                      ? nextChecked
                      : kinds.includes(kind),
                  ),
                )
              }
              className={itemClassName}
            >
              <Icon size="sm" className="opacity-75">
                {icons[group.kinds[0]]}
              </Icon>
              <span className="min-w-0 flex-1 truncate">{group.label}</span>
            </DropdownMenuCheckboxItem>
          );
        })}
      </DropdownMenuGroup>
    </>
  );
}
