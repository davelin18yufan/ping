interface CssOverlayProps {
    className: string
}

/**
 * CssOverlay — a fixed, full-screen div that applies a CSS class.
 *
 * Used by themes that inject visual effects purely via CSS
 * (e.g. gradient washes, texture overlays).
 */
export function CssOverlay({ className }: CssOverlayProps) {
    return (
        <div
            aria-hidden
            className={`pointer-events-none fixed inset-0 ${className}`}
        />
    )
}
