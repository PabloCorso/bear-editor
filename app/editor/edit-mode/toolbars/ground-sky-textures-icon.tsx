export function GroundSkyTexturesIcon({
  groundSrc,
  skySrc,
}: {
  groundSrc?: string;
  skySrc?: string;
}) {
  return (
    <span
      aria-hidden="true"
      className="relative inline-block size-full overflow-hidden rounded-[4px]"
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
