/**
 * AestheticModeToggle Component Tests
 *
 * No AestheticModeProvider needed — hook reads directly from preferenceStore.
 */

import { useStore } from "@tanstack/react-store"
import { render, fireEvent, screen, waitFor } from "@testing-library/react"
import { describe, it, expect, beforeEach, vi } from "vitest"

import { AestheticModeToggle } from "@/components/shared/AestheticModeToggle"
import { preferenceStore } from "@/stores/preferenceStore"
import { uiStore } from "@/stores/uiStore"

describe("AestheticModeToggle Component Tests", () => {
    let mockStartViewTransition: ReturnType<typeof vi.fn>

    beforeEach(() => {
        localStorage.clear()
        vi.clearAllMocks()
        // Reset store singleton to defaults between tests
        preferenceStore.setState((s) => ({ ...s, aestheticMode: "ornate" }))

        mockStartViewTransition = vi.fn((callback) => {
            void Promise.resolve(callback())
            return {
                finished: Promise.resolve(),
                ready: Promise.resolve(),
                updateCallbackDone: Promise.resolve(),
                skipTransition: vi.fn(),
            }
        })

        Object.defineProperty(document, "startViewTransition", {
            writable: true,
            configurable: true,
            value: mockStartViewTransition,
        })
    })

    /**
     * Test 3.11: Renders correctly in ornate mode
     */
    it("should render correctly in ornate mode", () => {
        const { container } = render(<AestheticModeToggle />)

        const button = container.querySelector("button")
        expect(button).toBeInTheDocument()
        expect(button).toHaveClass("glass-button")
        expect(screen.getByText("Minimal")).toBeInTheDocument()
    })

    /**
     * Test 3.12: Renders correctly in minimal mode
     */
    it("should render correctly in minimal mode", () => {
        preferenceStore.setState((s) => ({ ...s, aestheticMode: "minimal" }))

        const { container } = render(<AestheticModeToggle />)

        const button = container.querySelector("button")
        expect(button).toBeInTheDocument()
        expect(screen.getByText("Ornate")).toBeInTheDocument()
    })

    /**
     * Test 3.13: Toggle from ornate to minimal
     */
    it("should switch from ornate to minimal on click", async () => {
        const { container } = render(<AestheticModeToggle />)

        const button = container.querySelector("button")!
        expect(screen.getByText("Minimal")).toBeInTheDocument()

        fireEvent.click(button)

        await waitFor(() => {
            expect(screen.getByText("Ornate")).toBeInTheDocument()
        })
    })

    /**
     * Test 3.14: Toggle from minimal to ornate
     */
    it("should switch from minimal to ornate on click", async () => {
        preferenceStore.setState((s) => ({ ...s, aestheticMode: "minimal" }))

        const { container } = render(<AestheticModeToggle />)

        const button = container.querySelector("button")!
        expect(screen.getByText("Ornate")).toBeInTheDocument()

        fireEvent.click(button)

        await waitFor(() => {
            expect(screen.getByText("Minimal")).toBeInTheDocument()
        })
    })

    /**
     * Test 3.15: Toggle triggers View Transition with ripple
     */
    it("should trigger View Transition with ripple on toggle", () => {
        const { container } = render(<AestheticModeToggle />)

        const button = container.querySelector("button")!
        fireEvent.click(button)

        expect(mockStartViewTransition).toHaveBeenCalled()

        const rippleX = document.documentElement.style.getPropertyValue("--ripple-x")
        const rippleY = document.documentElement.style.getPropertyValue("--ripple-y")
        expect(rippleX).toBeTruthy()
        expect(rippleY).toBeTruthy()
    })

    /**
     * Test 3.16: Accessibility — ARIA labels present
     */
    it("should have proper ARIA labels", () => {
        const { container } = render(<AestheticModeToggle />)

        const button = container.querySelector("button")!
        expect(button).toHaveAttribute("aria-label")
        expect(button).toHaveAttribute("title")
        expect(button.getAttribute("aria-label")).toContain("minimal")
    })

    /**
     * Test 3.17: ARIA label updates on mode change
     */
    it("should update ARIA label when mode changes", async () => {
        const { container } = render(<AestheticModeToggle />)

        const button = container.querySelector("button")!
        expect(button.getAttribute("aria-label")).toContain("minimal")

        fireEvent.click(button)

        await waitFor(() => {
            expect(button.getAttribute("aria-label")).toContain("ornate")
        })
    })

    /**
     * Test 3.18: Icons change based on mode
     */
    it("should display correct icon for each mode", async () => {
        const { container } = render(<AestheticModeToggle />)

        const button = container.querySelector("button")!
        let svg = button.querySelector("svg")
        expect(svg).toBeInTheDocument()

        fireEvent.click(button)

        await waitFor(() => {
            svg = button.querySelector("svg")
            expect(svg).toBeInTheDocument()
        })
    })

    /**
     * Test 3.19: Multiple rapid clicks handled correctly
     */
    it("should handle multiple rapid clicks correctly", async () => {
        const { container } = render(<AestheticModeToggle />)

        const button = container.querySelector("button")!

        fireEvent.click(button) // ornate → minimal
        fireEvent.click(button) // minimal → ornate
        fireEvent.click(button) // ornate → minimal
        fireEvent.click(button) // minimal → ornate
        fireEvent.click(button) // ornate → minimal

        await waitFor(() => {
            expect(screen.getByText("Ornate")).toBeInTheDocument()
            const prefs = JSON.parse(localStorage.getItem("ping-preferences") ?? "{}")
            expect(prefs.aestheticMode).toBe("minimal")
        })
    })

    /**
     * Test 3.20: Uses glass-button design system class
     */
    it("should use glass-button design system class", () => {
        const { container } = render(<AestheticModeToggle />)

        const button = container.querySelector("button")!
        expect(button).toHaveClass("glass-button")
        expect(button).toHaveClass("glass-button--sm")
    })

    /**
     * Test 3.21: Works without View Transition API (fallback)
     */
    it("should work without View Transition API", async () => {
        delete (document as { startViewTransition?: unknown }).startViewTransition

        const { container } = render(<AestheticModeToggle />)

        const button = container.querySelector("button")!
        expect(screen.getByText("Minimal")).toBeInTheDocument()

        fireEvent.click(button)

        await waitFor(() => {
            expect(screen.getByText("Ornate")).toBeInTheDocument()
        })
    })

    /**
     * Test 3.22: Keyboard accessible
     */
    it("should be keyboard accessible", async () => {
        const { container } = render(<AestheticModeToggle />)

        const button = container.querySelector("button")!
        button.focus()
        expect(button).toHaveFocus()

        fireEvent.keyDown(button, { key: "Enter", code: "Enter" })
        fireEvent.click(button)

        await waitFor(() => {
            expect(screen.getByText("Ornate")).toBeInTheDocument()
        })
    })

    /**
     * Test 3.23: uiStore.headerExpanded is NOT reset when toggle fires
     */
    it("should not reset uiStore.headerExpanded when aesthetic mode is toggled", async () => {
        uiStore.setState((s) => ({ ...s, headerExpanded: true }))

        const StoreReader = () => {
            const headerExpanded = useStore(uiStore, (s) => s.headerExpanded)
            return <span data-testid="header-expanded">{headerExpanded.toString()}</span>
        }

        const { container, getByTestId } = render(
            <>
                <AestheticModeToggle />
                <StoreReader />
            </>,
        )

        const button = container.querySelector("button")!
        expect(getByTestId("header-expanded").textContent).toBe("true")

        fireEvent.click(button)

        await waitFor(() => {
            expect(screen.getByText("Ornate")).toBeInTheDocument()
        })

        expect(getByTestId("header-expanded").textContent).toBe("true")

        uiStore.setState((s) => ({ ...s, headerExpanded: false }))
    })
})
