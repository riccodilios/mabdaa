import { cn } from "@/lib/utils";

export const MABDAA_LOGO_SRC = "/brand/mabdaa-logo.png";

/** Official Mabdaa mark — white glyph, transparent background. Larger on desktop. */
export function MabdaaLogo({
  className,
  size = 28,
  /** Desktop (sm+) size — defaults to ~1.5× mobile. */
  sizeLg,
  alt = "Mabdaa",
  priority = false,
}: {
  className?: string;
  size?: number;
  sizeLg?: number;
  alt?: string;
  priority?: boolean;
}) {
  const desktop = sizeLg ?? Math.round(size * 1.5);

  // Plain <img> avoids next/image letterboxing that can look like a dark plate.
  if (desktop === size) {
    return (
      // eslint-disable-next-line @next/next/no-img-element
      <img
        src={MABDAA_LOGO_SRC}
        alt={alt}
        width={size}
        height={size}
        decoding="async"
        fetchPriority={priority ? "high" : "auto"}
        className={cn("shrink-0 object-contain", className)}
        style={{
          width: size,
          height: size,
          backgroundColor: "transparent",
          background: "none",
        }}
      />
    );
  }

  return (
    <>
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img
        src={MABDAA_LOGO_SRC}
        alt={alt}
        width={size}
        height={size}
        decoding="async"
        fetchPriority={priority ? "high" : "auto"}
        className={cn("shrink-0 object-contain sm:hidden", className)}
        style={{
          width: size,
          height: size,
          backgroundColor: "transparent",
          background: "none",
        }}
      />
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img
        src={MABDAA_LOGO_SRC}
        alt=""
        width={desktop}
        height={desktop}
        decoding="async"
        aria-hidden
        className={cn("hidden shrink-0 object-contain sm:inline-block", className)}
        style={{
          width: desktop,
          height: desktop,
          backgroundColor: "transparent",
          background: "none",
        }}
      />
    </>
  );
}
