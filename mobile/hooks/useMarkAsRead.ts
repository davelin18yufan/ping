import type { Conversation } from "@shared/chat/types"
import { useMutation } from "@tanstack/react-query"
import { useEffect, useRef } from "react"
import { AppState } from "react-native"

import {
    conversationsQueryOptions,
    markMessagesAsRead,
} from "@/graphql/conversations"
import { queryClient } from "@/lib/session"

/**
 * Mark the open conversation as read when it opens and whenever someone else's
 * message arrives. In the background it waits until the user comes back.
 */
export function useMarkAsRead(
    conversation: Conversation | undefined,
    currentUserId: string
): void {
    const { mutate } = useMutation({
        mutationFn: markMessagesAsRead,
        onSuccess: (_data, id) =>
            queryClient.setQueryData(
                conversationsQueryOptions.queryKey,
                (conversations) =>
                    conversations?.map((item) =>
                        item.id === id ? { ...item, unreadCount: 0 } : item
                    )
            ),
    })

    const conversationId = conversation?.id
    const last = conversation?.lastMessage
    const incomingId = last && last.sender.id !== currentUserId ? last.id : null
    // Also covers a reload that brings back an outdated count
    const hasUnread = (conversation?.unreadCount ?? 0) > 0

    // Messages that were already read when the conversation opened
    const lastReadIdRef = useRef<string | null | undefined>(undefined)

    useEffect(() => {
        if (!conversationId) return
        lastReadIdRef.current ??= hasUnread ? null : incomingId
        const isNew =
            incomingId !== null && incomingId !== lastReadIdRef.current
        if (!isNew && !hasUnread) return

        const markIfVisible = () => {
            if (AppState.currentState === "background") return
            subscription.remove()
            lastReadIdRef.current = incomingId
            mutate(conversationId)
        }
        const subscription = AppState.addEventListener("change", markIfVisible)
        markIfVisible()
        return () => subscription.remove()
    }, [conversationId, incomingId, hasUnread, mutate])
}
