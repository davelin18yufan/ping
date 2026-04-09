/**
 * useTheme — resolves the active ThemeManifest from preferenceStore.
 *
 * Returns both the slug (for CSS/data-attribute logic) and the full
 * ThemeManifest (for effect rendering in AmbientLayer / ThemeSlot).
 */

import { useStore } from "@tanstack/react-store"

import { preferenceStore } from "@stores/preferenceStore"
import { THEMES } from "@shared/themes/registry"
import type { ThemeManifest } from "@shared/themes/engine/types"
import type { ThemeSlug } from "@shared/themes/registry"

export function useTheme(): { slug: ThemeSlug; manifest: ThemeManifest } {
    const themeSlug = useStore(preferenceStore, (s) => s.themeSlug)
    const manifest = THEMES.find((t) => t.slug === themeSlug) ?? THEMES[0]!
    return { slug: themeSlug, manifest }
}
