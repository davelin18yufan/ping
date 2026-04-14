/**
 * ParticleSystem Component Tests
 *
 * TC-F-S-12: prefers-reduced-motion: reduce → no canvas mounted, no rAF calls
 * TC-F-S-13: normal motion → canvas mounted with correct layout properties
 * TC-F-S-14: visibilitychange hidden → rAF loop pauses; visible → resumes
 *
 * Notes on test environment:
 * - The global setup.ts matchMedia mock returns `matches: true` for any query
 *   containing "prefers-reduced-motion". TC-F-S-12 relies on this default.
 * - TC-F-S-13 and TC-F-S-14 override matchMedia to return false (normal motion).
 * - jsdom does not load images, so we mock `global.Image` to trigger onload
 *   synchronously so the animation loop can start in TC-F-S-14.
 */

import { render, act, waitFor } from "@testing-library/react"
import { describe, it, expect, vi, beforeEach, afterEach } from "vitest"

import { ParticleSystem } from "@/components/theme/effects/ParticleSystem"

// ─── Helpers ──────────────────────────────────────────────────────────────────

/** Override matchMedia to simulate normal motion (reduced-motion = false). */
function mockNormalMotion() {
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
}

/** Override matchMedia to simulate reduced-motion = true. */
function mockReducedMotion() {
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
}

// Default props matching amber theme config
const defaultProps = {
    type: "particle-system" as const,
    mode: "rise" as const,
    asset: "/themes/amber/ember.svg",
    density: 8,
    speed: [0.5, 1.8] as [number, number],
    sway: 20,
    opacity: 0.7,
}

// ─── TC-F-S-12: prefers-reduced-motion: reduce ────────────────────────────────

describe("TC-F-S-12: prefers-reduced-motion: reduce", () => {
    beforeEach(() => {
        mockReducedMotion()
    })

    it("returns null — no canvas element mounted in the DOM", () => {
        const { container } = render(<ParticleSystem {...defaultProps} />)
        const canvas = container.querySelector("canvas")
        expect(canvas).toBeNull()
    })

    it("does not call requestAnimationFrame", async () => {
        const rafSpy = vi.spyOn(window, "requestAnimationFrame")
        render(<ParticleSystem {...defaultProps} />)

        // Allow any async effects to settle
        await act(async () => {})

        expect(rafSpy).not.toHaveBeenCalled()
        rafSpy.mockRestore()
    })
})

// ─── TC-F-S-13: canvas layout properties ─────────────────────────────────────

describe("TC-F-S-13: canvas is absolutely positioned and pointer-events-none", () => {
    beforeEach(() => {
        mockNormalMotion()
    })

    it("mounts a canvas element when motion is allowed", () => {
        const { container } = render(<ParticleSystem {...defaultProps} />)
        const canvas = container.querySelector("canvas")
        expect(canvas).not.toBeNull()
    })

    it("canvas has aria-hidden (decorative, not exposed to screen readers)", () => {
        const { container } = render(<ParticleSystem {...defaultProps} />)
        const canvas = container.querySelector("canvas")
        expect(canvas?.getAttribute("aria-hidden")).toBe("true")
    })

    it("canvas has Tailwind classes that produce pointer-events:none and fixed positioning", () => {
        const { container } = render(<ParticleSystem {...defaultProps} />)
        const canvas = container.querySelector("canvas")
        // These class names map to: position: fixed; pointer-events: none; inset: 0;
        expect(canvas?.classList.contains("pointer-events-none")).toBe(true)
        expect(canvas?.classList.contains("fixed")).toBe(true)
        expect(canvas?.classList.contains("inset-0")).toBe(true)
    })

    it("canvas has the correct zIndex from props", () => {
        const { container } = render(<ParticleSystem {...defaultProps} zIndex={-1} />)
        const canvas = container.querySelector("canvas")
        expect(canvas?.style.zIndex).toBe("-1")
    })
})

// ─── TC-F-S-14: visibilitychange pauses/resumes animation ─────────────────────

describe("TC-F-S-14: rAF loop pauses on tab hidden, resumes on visible", () => {
    let originalImage: typeof Image
    let rafSpy: ReturnType<typeof vi.spyOn>
    let ctxSpy: ReturnType<typeof vi.spyOn>

    beforeEach(() => {
        mockNormalMotion()

        // jsdom does not implement canvas.getContext("2d") — mock it with
        // a minimal context so the animation useEffect can proceed past the
        // `if (!ctx) return` guard and actually call requestAnimationFrame.
        const mockCtx = {
            clearRect: vi.fn(),
            drawImage: vi.fn(),
            globalAlpha: 1,
        }
        ctxSpy = vi
            .spyOn(HTMLCanvasElement.prototype, "getContext")
            .mockReturnValue(mockCtx as unknown as CanvasRenderingContext2D)

        // Spy on requestAnimationFrame — capture calls but don't invoke callbacks
        // (we're only counting loop initiations, not running the full animation).
        rafSpy = vi.spyOn(window, "requestAnimationFrame").mockImplementation((_cb) => 1)
        vi.spyOn(window, "cancelAnimationFrame").mockImplementation(() => undefined)

        // Mock HTMLImageElement to fire onload after a microtask so the animation
        // loop starts without needing a real HTTP request.
        // IMPORTANT: img.src is set BEFORE img.onload in ParticleSystem, so the
        // Promise microtask fires after onload has been assigned — timing is correct.
        originalImage = global.Image
        class SyncImage {
            private _src = ""
            onload: (() => void) | null = null
            width = 100
            height = 100

            get src() {
                return this._src
            }
            set src(val: string) {
                this._src = val
                // Fire onload in the next microtask (mirrors real image behavior)
                Promise.resolve().then(() => this.onload?.())
            }
        }
        global.Image = SyncImage as unknown as typeof Image
    })

    afterEach(() => {
        global.Image = originalImage
        ctxSpy.mockRestore()
        rafSpy.mockRestore()
        vi.restoreAllMocks()
    })

    it("rAF is called after image loads (loop starts)", async () => {
        render(<ParticleSystem {...defaultProps} />)

        await waitFor(() => {
            expect(rafSpy).toHaveBeenCalled()
        })
    })

    it("rAF loop pauses when document becomes hidden", async () => {
        render(<ParticleSystem {...defaultProps} />)

        // Wait for animation loop to start
        await waitFor(() => expect(rafSpy).toHaveBeenCalled())

        // Simulate tab becoming hidden
        Object.defineProperty(document, "visibilityState", {
            writable: true,
            value: "hidden",
        })
        rafSpy.mockClear()

        await act(async () => {
            document.dispatchEvent(new Event("visibilitychange"))
        })

        // After going hidden, rAF should not be called again by the loop
        expect(rafSpy).not.toHaveBeenCalled()
    })

    it("rAF loop resumes when document becomes visible again", async () => {
        render(<ParticleSystem {...defaultProps} />)

        // Wait for animation to start, then hide
        await waitFor(() => expect(rafSpy).toHaveBeenCalled())
        Object.defineProperty(document, "visibilityState", {
            writable: true,
            value: "hidden",
        })
        await act(async () => {
            document.dispatchEvent(new Event("visibilitychange"))
        })

        rafSpy.mockClear()

        // Make tab visible again
        Object.defineProperty(document, "visibilityState", {
            writable: true,
            value: "visible",
        })
        await act(async () => {
            document.dispatchEvent(new Event("visibilitychange"))
        })

        // Animation should have resumed (tick() was called → rAF called again)
        expect(rafSpy).toHaveBeenCalled()
    })
})
