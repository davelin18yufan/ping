/**
 * Aesthetic Mode — Store-backed hook
 *
 * Manages UI aesthetic mode: Ornate (華麗) vs Minimal (簡潔)
 *
 * State lives in preferenceStore (TanStack Store + localStorage).
 * No React context or Provider needed.
 *
 * Usage:
 * ```tsx
 * const { mode, setMode, isOrnate, isMinimal } = useAestheticMode()
 * ```
 */

import { useStore } from "@tanstack/react-store"

import { preferenceStore, setAestheticMode, type AestheticMode } from "@stores/preferenceStore"

// ============================================================================
// TYPES
// ============================================================================

export type { AestheticMode }

export interface AestheticModeContextValue {
    mode: AestheticMode
    setMode: (mode: AestheticMode) => void
    isOrnate: boolean
    isMinimal: boolean
}

// ============================================================================
// HOOK
// ============================================================================

export function useAestheticMode(): AestheticModeContextValue {
    const aestheticMode = useStore(preferenceStore, (s) => s.aestheticMode)

    return {
        mode: aestheticMode,
        setMode: setAestheticMode,
        isOrnate: aestheticMode === "ornate",
        isMinimal: aestheticMode === "minimal",
    }
}
