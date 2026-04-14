/**
 * useReducedMotion — reactive hook for prefers-reduced-motion.
 *
 * Returns true when the OS accessibility setting "Reduce Motion" is active,
 * and updates reactively if the user changes the setting mid-session.
 *
 * Use this hook in components that run their own animation loops (canvas,
 * requestAnimationFrame). For one-shot imperative checks outside a component,
 * use the exported `prefersReducedMotion()` utility instead.
 *
 * Replaces the non-reactive `usePrefersReducedMotion()` in animated-card.tsx
 * and the inline matchMedia patterns scattered across the codebase.
 */

import { useEffect, useState } from "react"

const MQ = "(prefers-reduced-motion: reduce)"

/**
 * Synchronous snapshot — use in imperative/non-hook contexts (animation
 * callbacks, one-shot effects). Returns current value; does not track changes.
 */
export function prefersReducedMotion(): boolean {
    if (typeof window === "undefined") return false
    return window.matchMedia(MQ).matches
}

/**
 * Reactive hook — re-renders when the OS motion preference changes.
 */
export function useReducedMotion(): boolean {
    const [reduced, setReduced] = useState<boolean>(() => {
        if (typeof window === "undefined") return false
        return window.matchMedia(MQ).matches
    })

    useEffect(() => {
        const mq = window.matchMedia(MQ)
        const onChange = (e: MediaQueryListEvent) => setReduced(e.matches)
        mq.addEventListener("change", onChange)
        return () => mq.removeEventListener("change", onChange)
    }, [])

    return reduced
}
