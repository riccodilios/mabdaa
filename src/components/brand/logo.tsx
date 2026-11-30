import Image from "next/image";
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

  if (desktop === size) {
    return (
      <Image
        src={MABDAA_LOGO_SRC}
        alt={alt}
        width={size}
        height={size}
        priority={priority}
        className={cn("shrink-0 bg-transparent object-contain", className)}
        style={{ width: size, height: size, background: "transparent" }}
      />
    );
  }

  return (
    <>
      <Image
        src={MABDAA_LOGO_SRC}
        alt={alt}
        width={size}
        height={size}
        priority={priority}
        className={cn(
          "shrink-0 bg-transparent object-contain sm:hidden",
          className,
        )}
        style={{ width: size, height: size, background: "transparent" }}
      />
      <Image
        src={MABDAA_LOGO_SRC}
        alt=""
        width={desktop}
        height={desktop}
        priority={priority}
        aria-hidden
        className={cn(
          "hidden shrink-0 bg-transparent object-contain sm:inline-block",
          className,
        )}
        style={{ width: desktop, height: desktop, background: "transparent" }}
      />
    </>
  );
}
