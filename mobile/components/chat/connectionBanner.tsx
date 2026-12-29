import { useStore } from "@tanstack/react-store"
import { Text } from "react-native"

import { socketStore } from "@/stores/socketStore"

/** Shown after losing the connection, not during the first one */
export function ConnectionBanner() {
    const isLost = useStore(
        socketStore,
        (state) => !state.isConnected && state.connectionError !== null
    )
    if (!isLost) return null

    return (
        <Text
            accessibilityLiveRegion="polite"
            className="bg-secondary px-5 py-2 text-center text-sm text-foreground"
        >
            Reconnecting…
        </Text>
    )
}
