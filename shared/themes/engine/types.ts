/**
 * Theme Engine — Core Type Definitions
 *
 * Defines the type system for the Ping theme engine:
 * - AmbientEffect: canvas particle systems and CSS/image overlays
 * - SlotEffect: per-interaction-point effects (hover, click, etc.)
 * - ThemeManifest: full theme descriptor consumed by the registry
 */

// ============================================================================
// AMBIENT EFFECTS
// ============================================================================

export type AmbientEffect =
    | {
          type: "particle-system"
          mode: "fall" | "rise" | "swarm" | "float-drift"
          asset: string
          /** Particles per 12,000px² of screen. Default 12 */
          density?: number
          /** [min, max] speed in px/frame */
          speed?: [number, number]
          /** Horizontal sway in pixels */
          sway?: number
          /** Overall opacity multiplier */
          opacity?: number
          /** CSS z-index for the canvas layer */
          zIndex?: number
      }
    | { type: "css-overlay"; className: string; zIndex?: number }
    | { type: "image-overlay"; src: string; opacity?: number; zIndex?: number }

// ============================================================================
// SLOT EFFECTS
// ============================================================================

export type SlotEffect =
    | { type: "particle-burst"; asset: string; count?: number; spread?: number }
    | { type: "css-effect"; className: string }

// ============================================================================
// SLOT NAMES
// ============================================================================

export type ThemeSlotName = "conversation-item:hover" | "chat-room:bg"

// ============================================================================
// THEME MANIFEST
// ============================================================================

export interface ThemeManifest {
    slug: string
    name: string
    description: string
    author: string
    /** OKLCH string used as the swatch color in the theme selector UI */
    previewColor: string
    effects?: {
        ambient?: AmbientEffect[]
        slots?: Partial<Record<ThemeSlotName, SlotEffect[]>>
        /** Hints for native (React Native) ambient rendering */
        nativeHints?: { ambient?: AmbientEffect[] }
    }
}
