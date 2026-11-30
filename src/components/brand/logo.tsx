import Image from "next/image";
import { cn } from "@/lib/utils";

export const MABDAA_LOGO_SRC = "/brand/mabdaa-logo.jpg";

/** Official Mabdaa mark — white organic glyph on deep navy. */
export function MabdaaLogo({
  className,
  size = 28,
  rounded = true,
  alt = "Mabdaa",
  priority = false,
}: {
  className?: string;
  size?: number;
  rounded?: boolean;
  alt?: string;
  priority?: boolean;
}) {
  return (
    <Image
      src={MABDAA_LOGO_SRC}
      alt={alt}
      width={size}
      height={size}
      priority={priority}
      className={cn(
        "shrink-0 object-cover",
        rounded && "rounded-[22%]",
        className,
      )}
    />
  );
}
