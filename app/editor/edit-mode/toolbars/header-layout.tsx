import { Toolbar } from "~/components/ui/toolbar";
import { cn } from "~/utils/misc";

export function HeaderToolbarLayout({
  left,
  center,
  right,
  mobile,
  fileName,
  className,
}: {
  left: React.ReactNode;
  center: React.ReactNode;
  right: React.ReactNode;
  mobile?: React.ReactNode;
  fileName?: React.ReactNode;
  className?: string;
}) {
  return (
    <div className={cn("relative z-10 col-span-full", className)}>
      <Toolbar className="pointer-events-auto relative max-w-full min-w-0 gap-2 overflow-x-auto sm:hidden [&>*]:shrink-0">
        {mobile ?? (
          <>
            {left}
            {center}
            {right}
          </>
        )}
      </Toolbar>
      <div className="hidden grid-cols-[auto_minmax(0,1fr)_auto] gap-4 sm:grid">
        <Toolbar className="pointer-events-auto w-fit gap-2">{left}</Toolbar>
        <Toolbar className="pointer-events-auto relative w-fit max-w-full min-w-0 gap-2 justify-self-center">
          {center}
        </Toolbar>
        <Toolbar className="pointer-events-auto w-fit gap-2">{right}</Toolbar>
      </div>
      {fileName}
    </div>
  );
}
