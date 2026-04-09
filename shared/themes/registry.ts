/**
 * Theme Registry — Single source of truth for all available themes.
 *
 * ThemeSlug is derived from the THEME_SLUGS const array so adding a new
 * theme in one place automatically widens the union type.
 */

import { frostManifest } from "./frost/manifest"
import { amberManifest } from "./amber/manifest"
import { pineManifest } from "./pine/manifest"
import type { ThemeManifest } from "./engine/types"

export const THEMES: ThemeManifest[] = [frostManifest, amberManifest, pineManifest]

export const THEME_SLUGS = ["frost", "amber", "pine"] as const
export type ThemeSlug = (typeof THEME_SLUGS)[number]
export const DEFAULT_THEME_SLUG: ThemeSlug = "frost"

/**
 * Type-guard — returns true if the given string is a valid ThemeSlug.
 * Used by preferenceStore to validate persisted values.
 */
export function isValidThemeSlug(s: string): s is ThemeSlug {
    return (THEME_SLUGS as readonly string[]).includes(s)
}
