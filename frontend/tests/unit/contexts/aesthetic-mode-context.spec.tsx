/**
 * Aesthetic Mode Hook Tests
 *
 * Tests for the useAestheticMode hook (store-backed, no Provider needed).
 * State lives in preferenceStore — reset explicitly between tests.
 */

import { useStore } from "@tanstack/react-store"
import { render, waitFor, fireEvent } from "@testing-library/react"
import { useState, useEffect } from "react"
import { describe, it, expect, beforeEach, vi } from "vitest"

import {
    useAestheticMode,
    type AestheticMode,
} from "@/contexts/aesthetic-mode-context"
import { preferenceStore } from "@/stores/preferenceStore"
import { uiStore } from "@/stores/uiStore"

describe("Aesthetic Mode Hook Tests", () => {
    beforeEach(() => {
        localStorage.clear()
        vi.clearAllMocks()
        // Reset store singleton to defaults between tests
        preferenceStore.setState((s) => ({ ...s, aestheticMode: "ornate" }))
    })

    /**
     * Test 3.1: Hook provides correct shape
     */
    it("should provide correct hook values", () => {
        const TestComponent = () => {
            const context = useAestheticMode()
            return (
                <div>
                    <span data-testid="mode">{context.mode}</span>
                    <span data-testid="is-ornate">{context.isOrnate.toString()}</span>
                    <span data-testid="is-minimal">{context.isMinimal.toString()}</span>
                    <span data-testid="has-setmode">
                        {typeof context.setMode === "function" ? "true" : "false"}
                    </span>
                </div>
            )
        }

        const { getByTestId } = render(<TestComponent />)

        expect(getByTestId("mode")).toBeInTheDocument()
        expect(getByTestId("is-ornate")).toBeInTheDocument()
        expect(getByTestId("is-minimal")).toBeInTheDocument()
        expect(getByTestId("has-setmode").textContent).toBe("true")
    })

    /**
     * Test 3.2: Default mode is 'ornate'
     */
    it("should default to ornate mode", () => {
        const TestComponent = () => {
            const { mode, isOrnate, isMinimal } = useAestheticMode()
            return (
                <div>
                    <span data-testid="mode">{mode}</span>
                    <span data-testid="is-ornate">{isOrnate.toString()}</span>
                    <span data-testid="is-minimal">{isMinimal.toString()}</span>
                </div>
            )
        }

        const { getByTestId } = render(<TestComponent />)

        expect(getByTestId("mode").textContent).toBe("ornate")
        expect(getByTestId("is-ornate").textContent).toBe("true")
        expect(getByTestId("is-minimal").textContent).toBe("false")
    })

    /**
     * Test 3.3: Mode switching updates state correctly
     */
    it("should switch mode correctly", async () => {
        const TestComponent = () => {
            const { mode, setMode, isOrnate, isMinimal } = useAestheticMode()
            return (
                <div>
                    <span data-testid="mode">{mode}</span>
                    <span data-testid="is-ornate">{isOrnate.toString()}</span>
                    <span data-testid="is-minimal">{isMinimal.toString()}</span>
                    <button onClick={() => setMode("minimal")}>Switch to Minimal</button>
                    <button onClick={() => setMode("ornate")}>Switch to Ornate</button>
                </div>
            )
        }

        const { getByTestId, getByText } = render(<TestComponent />)

        expect(getByTestId("mode").textContent).toBe("ornate")

        fireEvent.click(getByText("Switch to Minimal"))

        await waitFor(() => {
            expect(getByTestId("mode").textContent).toBe("minimal")
            expect(getByTestId("is-ornate").textContent).toBe("false")
            expect(getByTestId("is-minimal").textContent).toBe("true")
        })

        fireEvent.click(getByText("Switch to Ornate"))

        await waitFor(() => {
            expect(getByTestId("mode").textContent).toBe("ornate")
            expect(getByTestId("is-ornate").textContent).toBe("true")
            expect(getByTestId("is-minimal").textContent).toBe("false")
        })
    })

    /**
     * Test 3.4: Mode preference persists to localStorage (ping-preferences key)
     */
    it("should save mode preference to localStorage", async () => {
        const TestComponent = () => {
            const { setMode } = useAestheticMode()
            return (
                <div>
                    <button onClick={() => setMode("minimal")}>Set Minimal</button>
                    <button onClick={() => setMode("ornate")}>Set Ornate</button>
                </div>
            )
        }

        const { getByText } = render(<TestComponent />)

        fireEvent.click(getByText("Set Minimal"))

        await waitFor(() => {
            const prefs = JSON.parse(localStorage.getItem("ping-preferences") ?? "{}")
            expect(prefs.aestheticMode).toBe("minimal")
        })

        fireEvent.click(getByText("Set Ornate"))

        await waitFor(() => {
            const prefs = JSON.parse(localStorage.getItem("ping-preferences") ?? "{}")
            expect(prefs.aestheticMode).toBe("ornate")
        })
    })

    /**
     * Test 3.5: Store state reflects current mode
     */
    it("should reflect store state correctly", () => {
        preferenceStore.setState((s) => ({ ...s, aestheticMode: "minimal" }))

        const TestComponent = () => {
            const { mode, isOrnate, isMinimal } = useAestheticMode()
            return (
                <div>
                    <span data-testid="mode">{mode}</span>
                    <span data-testid="is-ornate">{isOrnate.toString()}</span>
                    <span data-testid="is-minimal">{isMinimal.toString()}</span>
                </div>
            )
        }

        const { getByTestId } = render(<TestComponent />)

        expect(getByTestId("mode").textContent).toBe("minimal")
        expect(getByTestId("is-ornate").textContent).toBe("false")
        expect(getByTestId("is-minimal").textContent).toBe("true")
    })

    /**
     * Test 3.8: Invalid store state defaults to ornate (store validates on init)
     */
    it("should default to ornate when store has no valid mode", () => {
        // Store defaults to "ornate" when localStorage is empty (cleared in beforeEach)
        const TestComponent = () => {
            const { mode, isOrnate } = useAestheticMode()
            return (
                <div>
                    <span data-testid="mode">{mode}</span>
                    <span data-testid="is-ornate">{isOrnate.toString()}</span>
                </div>
            )
        }

        const { getByTestId } = render(<TestComponent />)

        expect(getByTestId("mode").textContent).toBe("ornate")
        expect(getByTestId("is-ornate").textContent).toBe("true")
    })

    /**
     * Test 3.9: Multiple mode switches preserve consistency
     */
    it("should handle multiple rapid mode switches correctly", async () => {
        const TestComponent = () => {
            const { mode, setMode } = useAestheticMode()
            const [clickCount, setClickCount] = useState(0)

            useEffect(() => {
                if (clickCount > 0) {
                    const modes: AestheticMode[] = [
                        "minimal",
                        "ornate",
                        "minimal",
                        "ornate",
                        "minimal",
                    ]
                    setMode(modes[(clickCount - 1) % modes.length])
                }
            }, [clickCount, setMode])

            return (
                <div>
                    <span data-testid="mode">{mode}</span>
                    <button onClick={() => setClickCount((c) => c + 1)}>Toggle</button>
                </div>
            )
        }

        const { getByTestId, getByText } = render(<TestComponent />)

        for (let i = 0; i < 5; i++) {
            fireEvent.click(getByText("Toggle"))
        }

        await waitFor(() => {
            expect(getByTestId("mode").textContent).toBe("minimal")
            const prefs = JSON.parse(localStorage.getItem("ping-preferences") ?? "{}")
            expect(prefs.aestheticMode).toBe("minimal")
        })
    })

    /**
     * Test 3.11: setMode reference is always stable (module-level function)
     */
    it("should expose a stable setMode function reference", () => {
        const refs: ((...args: unknown[]) => void)[] = []

        const Capture = () => {
            const { setMode } = useAestheticMode()
            refs.push(setMode as (...args: unknown[]) => void)
            return null
        }

        render(<Capture />)
        render(<Capture />)

        expect(refs.length).toBe(2)
        expect(refs[0]).toBe(refs[1])
    })

    /**
     * Test 3.13: uiStore.headerExpanded is NOT reset when aesthetic mode changes
     */
    it("should not reset uiStore.headerExpanded when aesthetic mode switches", async () => {
        uiStore.setState((s) => ({ ...s, headerExpanded: true }))

        const StoreReader = () => {
            const headerExpanded = useStore(uiStore, (s) => s.headerExpanded)
            return <span data-testid="expanded">{headerExpanded.toString()}</span>
        }

        const ModeController = () => {
            const { setMode, mode } = useAestheticMode()
            return (
                <button
                    data-testid="switch"
                    onClick={() => setMode(mode === "ornate" ? "minimal" : "ornate")}
                >
                    switch
                </button>
            )
        }

        const { getByTestId } = render(
            <>
                <ModeController />
                <StoreReader />
            </>,
        )

        expect(getByTestId("expanded").textContent).toBe("true")

        fireEvent.click(getByTestId("switch"))

        await waitFor(() => {
            expect(getByTestId("expanded").textContent).toBe("true")
        })

        uiStore.setState((s) => ({ ...s, headerExpanded: false }))
    })
})
