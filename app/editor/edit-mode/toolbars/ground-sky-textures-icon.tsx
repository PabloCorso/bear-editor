import { cn } from "~/utils/misc";

export function GroundSkyTexturesIcon({
  groundSrc,
  skySrc,
  tileGround = false,
  className = "size-6 shrink-0",
}: {
  groundSrc?: string;
  skySrc?: string;
  tileGround?: boolean;
  className?: string;
}) {
  return (
    <span
      aria-hidden="true"
      className={cn(
        "relative inline-block overflow-hidden rounded-[4px]",
        className,
      )}
    >
      <span
        className={cn(
          "absolute inset-0",
          tileGround ? "bg-repeat" : "bg-cover bg-center bg-no-repeat",
        )}
        style={{
          backgroundImage: groundSrc ? `url(${groundSrc})` : undefined,
          backgroundSize: tileGround ? "8px 8px" : undefined,
          clipPath: tileGround
            ? undefined
            : "polygon(100% 0, 100% 100%, 0 100%)",
        }}
      />
      <span
        className="absolute inset-0 bg-cover bg-center bg-no-repeat"
        style={{
          backgroundImage: skySrc ? `url(${skySrc})` : undefined,
          clipPath: "polygon(0 0, 100% 0, 0 100%)",
        }}
      />
    </span>
  );
}
