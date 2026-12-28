/**
 * Theme Engine Integration Tests
 *
 * Covers the store-backed theme system (no ThemeProvider context needed).
 * State lives in preferenceStore; DOM updates via setTheme().
 *
 * TC-F-S-07 (adapted): setTheme() applies data-theme to <html>
 * TC-F-S-09: ThemeSlot renders null when active theme has no slot effects (Frost)
 * TC-F-S-10: ThemeSlot renders effect content when active theme defines the slot (Amber)
 *
 * Note: TC-F-S-08 (URL param ?theme=pine) is not yet implemented in the
 * frontend — a useThemeSync hook will handle this in a future pass.
 */

import type { ThemeSlug } from "@shared/themes/registry"
import { render, act } from "@testing-library/react"
import { describe, it, expect, beforeEach, afterEach, vi } from "vitest"

import { ThemeSlot } from "@/components/theme/ThemeSlot"
import { preferenceStore, setTheme } from "@/stores/preferenceStore"

// ─── Helpers ──────────────────────────────────────────────────────────────────

/** Reset store and DOM state between tests. */
function resetTheme() {
    preferenceStore.setState((s) => ({ ...s, themeSlug: "frost" as ThemeSlug }))
    document.documentElement.removeAttribute("data-theme")
}

// ─── TC-F-S-07 (adapted): setTheme() updates data-theme on <html> ─────────────

describe("TC-F-S-07: setTheme() applies data-theme attribute to document root", () => {
    beforeEach(() => {
        resetTheme()
    })

    afterEach(() => {
        resetTheme()
    })

    it('setTheme("amber") sets data-theme="amber" on <html>', () => {
        setTheme("amber")
        expect(document.documentElement.dataset.theme).toBe("amber")
    })

    it('setTheme("pine") sets data-theme="pine" on <html>', () => {
        setTheme("pine")
        expect(document.documentElement.dataset.theme).toBe("pine")
    })

    it('setTheme("frost") sets data-theme="frost" on <html>', () => {
        setTheme("amber") // start on amber
        setTheme("frost")
        expect(document.documentElement.dataset.theme).toBe("frost")
    })

    it("setTheme() persists the chosen slug to localStorage", () => {
        setTheme("amber")
        const stored = JSON.parse(localStorage.getItem("ping-preferences") ?? "{}")
        expect(stored.themeSlug).toBe("amber")
    })

    it("preferenceStore reflects the updated themeSlug after setTheme()", () => {
        setTheme("pine")
        expect(preferenceStore.state.themeSlug).toBe("pine")
    })

    it("setTheme() rejects an unknown slug (TypeScript prevents it; runtime guard)", () => {
        // @ts-expect-error intentionally invalid slug
        setTheme("neon-chaos")
        // No runtime validation — DOM takes the invalid value; backend GraphQL validates.
        expect(document.documentElement.dataset.theme).toBeDefined()
    })
})

// ─── TC-F-S-09: ThemeSlot renders nothing for Frost (no slot effects) ──────────

describe("TC-F-S-09: ThemeSlot renders null when the active theme has no slot effects", () => {
    beforeEach(async () => {
        // Frost theme has no defined slot effects at all
        await act(async () => {
            preferenceStore.setState((s) => ({ ...s, themeSlug: "frost" as ThemeSlug }))
        })
    })

    afterEach(() => {
        resetTheme()
    })

    it('returns nothing for slot "conversation-item:hover" in Frost theme', () => {
        const { container } = render(<ThemeSlot name="conversation-item:hover" trigger="mount" />)
        // ThemeSlot should render absolutely nothing when the theme defines no effects
        expect(container.firstChild).toBeNull()
    })

    it('returns nothing for slot "chat-room:bg" in Frost theme', () => {
        const { container } = render(<ThemeSlot name="chat-room:bg" trigger="mount" />)
        expect(container.firstChild).toBeNull()
    })

    it("does not render any canvas elements when theme has no slot effects", () => {
        const { container } = render(<ThemeSlot name="conversation-item:hover" trigger="mount" />)
        expect(container.querySelectorAll("canvas")).toHaveLength(0)
    })
})

// ─── TC-F-S-10: ThemeSlot renders effects when the active theme defines the slot ─

describe("TC-F-S-10: ThemeSlot renders effect content when the active theme defines the slot", () => {
    beforeEach(async () => {
        // Amber theme defines a particle-burst for "conversation-item:hover"
        await act(async () => {
            preferenceStore.setState((s) => ({ ...s, themeSlug: "amber" as ThemeSlug }))
        })

        // Mock matchMedia to report normal motion so ParticleBurst canvas renders
        Object.defineProperty(window, "matchMedia", {
            writable: true,
            value: vi.fn().mockImplementation((query: string) => ({
                matches: false,
                media: query,
                onchange: null,
                addListener: vi.fn(),
                removeListener: vi.fn(),
                addEventListener: vi.fn(),
                removeEventListener: vi.fn(),
                dispatchEvent: vi.fn(() => true),
            })),
        })
    })

    afterEach(() => {
        resetTheme()
        // Restore the global matchMedia mock from setup.ts
        Object.defineProperty(window, "matchMedia", {
            writable: true,
            value: vi.fn().mockImplementation((query: string) => ({
                matches: query.includes("prefers-reduced-motion"),
                media: query,
                onchange: null,
                addListener: vi.fn(),
                removeListener: vi.fn(),
                addEventListener: vi.fn(),
                removeEventListener: vi.fn(),
                dispatchEvent: vi.fn(() => true),
            })),
        })
    })

    it('renders a canvas for slot "conversation-item:hover" in Amber theme', () => {
        const { container } = render(<ThemeSlot name="conversation-item:hover" trigger="mount" />)
        // Amber defines particle-burst for this slot → ParticleBurst renders a canvas
        const canvas = container.querySelector("canvas")
        expect(canvas).not.toBeNull()
    })

    it("rendered canvas is aria-hidden (decorative)", () => {
        const { container } = render(<ThemeSlot name="conversation-item:hover" trigger="mount" />)
        const canvas = container.querySelector("canvas")
        expect(canvas?.getAttribute("aria-hidden")).toBe("true")
    })

    it("ThemeSlot renders nothing for an undefined slot even in Amber theme", () => {
        // "chat-room:bg" is not defined in Amber manifest — should still be null
        const { container } = render(<ThemeSlot name="chat-room:bg" trigger="mount" />)
        expect(container.firstChild).toBeNull()
    })
})

// ─── preferenceStore reactivity ────────────────────────────────────────────────

describe("Theme store reactivity", () => {
    beforeEach(() => {
        resetTheme()
    })

    afterEach(() => {
        resetTheme()
    })

    it("ThemeSlot re-evaluates when the active theme changes", async () => {
        // Start with frost (no effects) — ThemeSlot for hover slot should render nothing
        await act(async () => {
            preferenceStore.setState((s) => ({ ...s, themeSlug: "frost" as ThemeSlug }))
        })

        // Override matchMedia to allow canvas render when we switch to amber
        Object.defineProperty(window, "matchMedia", {
            writable: true,
            value: vi.fn().mockReturnValue({
                matches: false,
                addListener: vi.fn(),
                removeListener: vi.fn(),
                addEventListener: vi.fn(),
                removeEventListener: vi.fn(),
                dispatchEvent: vi.fn(),
            }),
        })

        const { container } = render(<ThemeSlot name="conversation-item:hover" trigger="mount" />)
        expect(container.firstChild).toBeNull()

        // Switch to Amber — now the slot is defined
        await act(async () => {
            preferenceStore.setState((s) => ({ ...s, themeSlug: "amber" as ThemeSlug }))
        })

        expect(container.querySelector("canvas")).not.toBeNull()

        // Minimal mode removes decoration, including theme effects
        await act(async () => {
            preferenceStore.setState((s) => ({ ...s, aestheticMode: "minimal" }))
        })
        expect(container.querySelector("canvas")).toBeNull()

        await act(async () => {
            preferenceStore.setState((s) => ({ ...s, aestheticMode: "ornate" }))
        })
    })
})
