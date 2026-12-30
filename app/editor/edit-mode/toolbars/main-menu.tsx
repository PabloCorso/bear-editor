import { CaretDownIcon } from "@phosphor-icons/react/dist/ssr";
import { Logo } from "~/components/logo";
import { Icon } from "~/components/ui/icon";
import { ToolbarButton } from "~/components/ui/toolbar";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuTrigger,
} from "~/components/ui/dropdown-menu";
import {
  Tooltip,
  TooltipContent,
  TooltipTrigger,
} from "~/components/ui/tooltip";

export const HEADER_DROPDOWN_COLLISION_PADDING = 16;

export function MainMenu({ children }: { children: React.ReactNode }) {
  return (
    <DropdownMenu>
      <Tooltip>
        <TooltipTrigger>
          <DropdownMenuTrigger>
            <ToolbarButton
              className="relative w-14 gap-0"
              aria-label="Main menu"
            >
              <Logo className="isolate h-8 w-8" />
              <Icon size="xs">
                <CaretDownIcon />
              </Icon>
            </ToolbarButton>
          </DropdownMenuTrigger>
        </TooltipTrigger>
        <TooltipContent side="bottom">Main menu</TooltipContent>
      </Tooltip>
      <DropdownMenuContent collisionPadding={HEADER_DROPDOWN_COLLISION_PADDING}>
        {children}
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
