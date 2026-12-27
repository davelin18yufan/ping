/**
 * Preference Store — TanStack Store
 *
 * Owns themeSlug + aestheticMode as a single persisted slice.
 * Replaces the old AestheticModeProvider React context.
 *
 * Consumers:
 *   - aesthetic-mode-context.tsx (useAestheticMode hook)
 *   - hooks/useTheme.ts
 *   - routes/__root.tsx (PreferenceHtmlManager)
 */

import { isValidThemeSlug, DEFAULT_THEME_SLUG, type ThemeSlug } from "@shared/themes/registry"
import { Store } from "@tanstack/store"

// ============================================================================
// TYPES
// ============================================================================

export type AestheticMode = "ornate" | "minimal"

export interface PreferenceState {
    themeSlug: ThemeSlug
    aestheticMode: AestheticMode
}

// ============================================================================
// PERSISTENCE
// ============================================================================

const STORAGE_KEY = "ping-preferences"
const DEFAULT: PreferenceState = {
    themeSlug: DEFAULT_THEME_SLUG,
    aestheticMode: "ornate",
}

function readPreferences(): PreferenceState {
    if (typeof window === "undefined") return DEFAULT
    try {
        const raw = localStorage.getItem(STORAGE_KEY)
        if (raw) {
            const parsed = JSON.parse(raw) as Record<string, unknown>
            return {
                themeSlug: isValidThemeSlug(parsed.themeSlug as string)
                    ? (parsed.themeSlug as ThemeSlug)
                    : DEFAULT_THEME_SLUG,
                aestheticMode: parsed.aestheticMode === "minimal" ? "minimal" : "ornate",
            }
        }

        // Legacy key migration: older versions stored only the aesthetic mode
        const legacyMode = localStorage.getItem("ping-aesthetic-mode")
        if (legacyMode === "minimal" || legacyMode === "ornate") {
            return { themeSlug: DEFAULT_THEME_SLUG, aestheticMode: legacyMode }
        }

        return DEFAULT
    } catch {
        return DEFAULT
    }
}

// ============================================================================
// STORE
// ============================================================================

export const preferenceStore = new Store<PreferenceState>(readPreferences())

/**
 * Re-reads preferences from localStorage and updates the store.
 *
 * Only triggers a state update (and therefore subscriber re-renders) when
 * the values actually differ from the current store state. This prevents
 * spurious re-renders in tests that run syncFromStorage() when localStorage
 * already matches the current state.
 *
 * Useful for responding to storage events from other tabs, or to re-sync
 * after localStorage is cleared in test environments.
 */
export function syncFromStorage(): void {
    const fresh = readPreferences()
    const current = preferenceStore.state
    if (fresh.themeSlug !== current.themeSlug || fresh.aestheticMode !== current.aestheticMode) {
        preferenceStore.setState(() => fresh)
    }
}

// ============================================================================
// ACTIONS
// ============================================================================

function persist(): void {
    if (typeof window === "undefined") return
    try {
        localStorage.setItem(STORAGE_KEY, JSON.stringify(preferenceStore.state))
    } catch {
        // Storage blocked (private browsing, storage quota exceeded, etc.)
    }
}

/**
 * Write the legacy "ping-aesthetic-mode" key so that existing tests and
 * any code that still reads the old key continue to work during the migration.
 */
function persistLegacyAestheticKey(mode: AestheticMode): void {
    if (typeof window === "undefined") return
    try {
        localStorage.setItem("ping-aesthetic-mode", mode)
    } catch {
        // Storage blocked
    }
}

export function setTheme(slug: ThemeSlug): void {
    preferenceStore.setState((s) => ({ ...s, themeSlug: slug }))
    persist()
    if (typeof window !== "undefined") {
        document.documentElement.dataset.theme = slug
    }
}

export function setAestheticMode(mode: AestheticMode): void {
    preferenceStore.setState((s) => ({ ...s, aestheticMode: mode }))
    persist()
    persistLegacyAestheticKey(mode)
    if (typeof window !== "undefined") {
        document.documentElement.dataset.aesthetic = mode
        document.documentElement.classList.toggle("minimal", mode === "minimal")
    }
}
