/**
 * useHydrated — false on the server and during hydration, true afterwards.
 *
 * Use it for values only the browser knows (such as localStorage), so the first
 * client render matches the server's HTML.
 */

import { useSyncExternalStore } from "react"

const subscribe = () => () => {}

export function useHydrated(): boolean {
    return useSyncExternalStore(
        subscribe,
        () => true,
        () => false
    )
}
