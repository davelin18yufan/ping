/**
 * useTheme — resolves the active ThemeManifest from preferenceStore.
 *
 * Returns both the slug (for CSS/data-attribute logic) and the full
 * ThemeManifest (for effect rendering in AmbientLayer / ThemeSlot).
 *
 * The server cannot read localStorage, so the first client render uses the
 * default as well. Otherwise hydration fails for anyone with a saved choice.
 */

import type { ThemeManifest } from "@shared/themes/engine/types"
import { DEFAULT_THEME_SLUG, THEMES } from "@shared/themes/registry"
import type { ThemeSlug } from "@shared/themes/registry"
import { preferenceStore } from "@stores/preferenceStore"
import { useStore } from "@tanstack/react-store"

import { useHydrated } from "@/hooks/useHydrated"

export function useTheme(): { slug: ThemeSlug; manifest: ThemeManifest } {
    const isHydrated = useHydrated()
    const storedSlug = useStore(preferenceStore, (s) => s.themeSlug)
    const themeSlug = isHydrated ? storedSlug : DEFAULT_THEME_SLUG
    const manifest = THEMES.find((t) => t.slug === themeSlug) ?? THEMES[0]!
    return { slug: themeSlug, manifest }
}
