import { Toolbar } from "~/components/ui/toolbar";
import { cn } from "~/utils/misc";

export function HeaderToolbarLayout({
  left,
  center,
  right,
  mobile,
}: {
  left: React.ReactNode;
  center?: React.ReactNode;
  right: React.ReactNode;
  mobile?: React.ReactNode;
}) {
  return (
    <>
      {mobile !== undefined && (
        <Toolbar className="pointer-events-auto relative max-w-full min-w-0 gap-2 overflow-x-auto sm:hidden [&>*]:shrink-0">
          {mobile}
        </Toolbar>
      )}
      <div
        className={cn(
          "grid-cols-[auto_minmax(0,1fr)_auto] gap-4",
          mobile === undefined ? "grid" : "hidden sm:grid",
        )}
      >
        <Toolbar className="pointer-events-auto w-fit gap-2">{left}</Toolbar>
        {center && (
          <Toolbar className="pointer-events-auto relative w-fit max-w-full min-w-0 gap-2 justify-self-center">
            {center}
          </Toolbar>
        )}
        <Toolbar className="pointer-events-auto col-start-3 w-fit gap-2">
          {right}
        </Toolbar>
      </div>
    </>
  );
}
