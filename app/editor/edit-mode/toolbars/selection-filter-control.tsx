import {
  ArrowRightIcon,
  CaretDownIcon,
  FunnelIcon,
} from "@phosphor-icons/react/dist/ssr";
import { ToolbarButton } from "~/components/ui/toolbar";
import {
  DropdownMenu,
  DropdownMenuCheckboxItem,
  DropdownMenuContent,
  DropdownMenuGroup,
  DropdownMenuItem,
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

const labels: Record<SelectSelectionKind, string> = {
  groundVertices: "Ground polygons",
  grassVertices: "Grass polygons",
  apples: "Apples",
  killers: "Killers",
  flowers: "Flowers",
  start: "Start",
  sessionArtifacts: "Session items",
  referenceImages: "Images",
  pictures: "Pictures",
  colors: "Colors",
  textures: "Textures",
};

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

  return (
    <>
      <DropdownMenuGroup className="w-56">
        <DropdownMenuItem
          closeOnClick={false}
          disabled={kinds.length === selectionKinds.length}
          onClick={() => setSelectionKinds(selectionKinds)}
        >
          Enable all
        </DropdownMenuItem>
        <DropdownMenuItem
          closeOnClick={false}
          disabled={!kinds.length}
          onClick={() => setSelectionKinds([])}
        >
          Disable all
        </DropdownMenuItem>
      </DropdownMenuGroup>
      <DropdownMenuSeparator />
      <DropdownMenuGroup>
        {selectionKinds.map((kind) => (
          <div
            key={kind}
            className="flex items-center gap-0.5 rounded-xs p-0.5"
          >
            <DropdownMenuCheckboxItem
              checked={kinds.includes(kind)}
              indicator={
                <SelectionFilterCheck checked={kinds.includes(kind)} />
              }
              onCheckedChange={(checked) =>
                setSelectionKinds(
                  checked
                    ? [...kinds, kind]
                    : kinds.filter((item) => item !== kind),
                )
              }
              className="flex h-8 min-w-0 flex-1 cursor-pointer items-center gap-1.5 px-1.5 py-0 text-left data-highlighted:bg-primary-hover"
            >
              <Icon size="sm" className="opacity-75">
                {icons[kind]}
              </Icon>
              <span className="min-w-0 flex-1 truncate">{labels[kind]}</span>
            </DropdownMenuCheckboxItem>
            <Tooltip>
              <TooltipTrigger>
                <DropdownMenuItem
                  aria-label={`Select only ${labels[kind].toLowerCase()}`}
                  onClick={() => setSelectionKinds([kind])}
                  className="flex h-8 w-8 shrink-0 cursor-pointer items-center justify-center rounded-xs p-0 text-secondary data-highlighted:bg-primary-hover data-highlighted:text-primary"
                >
                  <Icon size="sm">
                    <ArrowRightIcon weight="bold" />
                  </Icon>
                </DropdownMenuItem>
              </TooltipTrigger>
              <TooltipContent side="right">
                Select only {labels[kind].toLowerCase()}
              </TooltipContent>
            </Tooltip>
          </div>
        ))}
      </DropdownMenuGroup>
    </>
  );
}
