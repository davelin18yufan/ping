import { useEffect, useState } from "react"

import { emitIfConnected } from "@/lib/socket"

const STOP_AFTER_MS = 3000
/** The server forgets after 8 seconds, so repeat while the user keeps typing */
const REPEAT_AFTER_MS = 5000

function createTypingReporter(conversationId: string) {
    let reportedAt: number | null = null
    let timer: ReturnType<typeof setTimeout> | undefined

    const stop = () => {
        clearTimeout(timer)
        if (reportedAt === null) return
        reportedAt = null
        emitIfConnected("typing:stop", { conversationId })
    }
    const type = () => {
        clearTimeout(timer)
        timer = setTimeout(stop, STOP_AFTER_MS)
        const now = Date.now()
        if (reportedAt !== null && now - reportedAt < REPEAT_AFTER_MS) return
        reportedAt = now
        emitIfConnected("typing:start", { conversationId })
    }
    return { type, stop }
}

/** Tell the others in a conversation when the user types and stops */
export function useTyping(conversationId: string) {
    const [reporter] = useState(() => createTypingReporter(conversationId))
    useEffect(() => reporter.stop, [reporter])
    return reporter
}
