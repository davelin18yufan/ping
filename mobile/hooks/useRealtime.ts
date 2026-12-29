import { useEffect } from "react"
import { AppState } from "react-native"

import { handleEvents, reloadChats } from "@/lib/realtime"
import { clearSession } from "@/lib/session"
import {
    connectSocket,
    disconnectSocket,
    emitIfConnected,
    ensureConnected,
} from "@/lib/socket"
import { chatStore } from "@/stores/chatStore"

/** The server considers a user offline after 35 seconds without one */
const HEARTBEAT_MS = 30_000

/** Keep the signed-in user connected, and tell the server when they are away */
export function useRealtime(userId: string | undefined): void {
    useEffect(() => {
        if (!userId) return

        void connectSocket({
            onCreated: (socket) => handleEvents(socket, userId),
            onUnauthorized: () => void clearSession(),
        })

        const beat = () => emitIfConnected("heartbeat")
        let heartbeat = setInterval(beat, HEARTBEAT_MS)
        let isAway = false

        const subscription = AppState.addEventListener("change", (state) => {
            // "inactive" is a short interruption, such as the app switcher
            if (state === "background" && !isAway) {
                isAway = true
                clearInterval(heartbeat)
                emitIfConnected("user:away")
            } else if (state === "active" && isAway) {
                isAway = false
                ensureConnected()
                beat()
                heartbeat = setInterval(beat, HEARTBEAT_MS)
                const { currentConversationId } = chatStore.state
                reloadChats(
                    currentConversationId ? [currentConversationId] : []
                )
            }
        })

        return () => {
            clearInterval(heartbeat)
            subscription.remove()
            disconnectSocket()
        }
    }, [userId])
}
