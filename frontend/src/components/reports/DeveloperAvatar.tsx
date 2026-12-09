import { useState, type CSSProperties } from "react";
import { resolveApiAssetUrl } from "@/lib/api";
import { avatarTint, cn } from "@/lib/utils";

/**
 * Props accepted by `DeveloperAvatar`.
 */
export interface DeveloperAvatarProps {
  /** Developer display name used for accessible alt text and optional tooltip. */
  name: string;
  /** One- or two-character fallback initials displayed when no avatar image is available. */
  initials: string;
  /** Hex accent colour (`#RRGGBB`) used for the initials fallback badge. */
  color?: string | null;
  /** Optional custom avatar URL or data URI; falls back to initials when null or on load error. */
  avatarUrl?: string | null;
  /** Optional tooltip text applied to the avatar element. */
  title?: string;
  /** Additional Tailwind classes controlling avatar size, typography, and ring styling. */
  className?: string;
  /** Additional inline styles merged onto the outer avatar wrapper (for example, overlap rings). */
  style?: CSSProperties;
}

/**
 * Circular developer avatar displaying an uploaded image when available and falling back to
 * colour-tinted initials when no image exists or image loading fails.
 *
 * @param props - Developer display metadata, optional avatar URL, and sizing classes.
 * @returns Circular avatar badge or image element.
 */
export function DeveloperAvatar({
  name,
  initials,
  color,
  avatarUrl,
  title,
  className,
  style,
}: DeveloperAvatarProps) {
  const resolvedUrl = resolveApiAssetUrl(avatarUrl);
  const [failedUrl, setFailedUrl] = useState<string | null>(null);
  const showImage = Boolean(resolvedUrl && failedUrl !== resolvedUrl);

  const fallbackStyle: CSSProperties = color
    ? {
        backgroundColor: avatarTint(color),
        color,
      }
    : {
        backgroundColor: "var(--container)",
        color: "var(--on-surface-variant)",
      };

  return (
    <span
      title={title}
      aria-label={title ? name : undefined}
      className={cn(
        "inline-flex shrink-0 items-center justify-center overflow-hidden rounded-full font-bold select-none",
        className,
      )}
      style={showImage ? style : { ...fallbackStyle, ...style }}
    >
      {showImage && resolvedUrl ? (
        <img
          src={resolvedUrl}
          alt={name}
          onError={() => setFailedUrl(resolvedUrl)}
          className="h-full w-full object-cover"
        />
      ) : (
        initials
      )}
    </span>
  );
}
