import { cn } from "~/utils/misc";

export function GroundSkyTexturesIcon({
  groundSrc,
  skySrc,
  className = "size-6 shrink-0",
}: {
  groundSrc?: string;
  skySrc?: string;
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
        className="absolute inset-0 bg-repeat"
        style={{
          backgroundImage: groundSrc ? `url(${groundSrc})` : undefined,
          backgroundSize: "8px 8px",
        }}
      />
      <span
        className="absolute inset-0 bg-cover bg-center"
        style={{
          backgroundImage: skySrc ? `url(${skySrc})` : undefined,
          clipPath: "polygon(0 0, 100% 0, 0 100%)",
        }}
      />
    </span>
  );
}
