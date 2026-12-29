/**
 * useMarkAsRead — marks the open conversation as read
 *
 * Runs when the conversation opens and whenever someone else's message arrives
 * while it is open. A hidden tab waits until the user comes back to it.
 */

import type { Conversation } from "@shared/chat/types"
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query"
import { useEffect, useRef } from "react"

import { MARK_READ_MUTATION, conversationsQueryOptions } from "@/graphql/options/conversations"
import { graphqlFetch } from "@/lib/graphql-client"

export function useMarkAsRead(conversationId: string, currentUserId: string) {
    const queryClient = useQueryClient()
    const lastMarkedRef = useRef<string | null>(null)

    const { mutate: markAsRead } = useMutation({
        mutationFn: (id: string) =>
            graphqlFetch<{ markMessagesAsRead: boolean }>(MARK_READ_MUTATION, {
                conversationId: id,
            }),
        onSuccess: (_data, id) => {
            // Zero out unread badge for this conversation in the list cache.
            queryClient.setQueryData(
                conversationsQueryOptions.queryKey,
                (old: Conversation[] | undefined) =>
                    old?.map((c) => (c.id === id ? { ...c, unreadCount: 0 } : c))
            )
        },
    })

    const { data } = useQuery({
        ...conversationsQueryOptions,
        select: (conversations) => {
            const conversation = conversations.find((c) => c.id === conversationId)
            const last = conversation?.lastMessage
            return {
                incomingId: last && last.sender.id !== currentUserId ? last.id : null,
                hasUnread: (conversation?.unreadCount ?? 0) > 0,
            }
        },
    })
    const incomingId = data?.incomingId ?? null
    // Also covers a refetch that brings back an outdated count from the server.
    const hasUnread = data?.hasUnread ?? false

    useEffect(() => {
        const isNew = incomingId !== null && incomingId !== lastMarkedRef.current
        if (!isNew && !hasUnread) return

        const markIfVisible = () => {
            if (document.visibilityState !== "visible") return
            document.removeEventListener("visibilitychange", markIfVisible)
            lastMarkedRef.current = incomingId
            markAsRead(conversationId)
        }
        document.addEventListener("visibilitychange", markIfVisible)
        markIfVisible()
        return () => document.removeEventListener("visibilitychange", markIfVisible)
    }, [conversationId, incomingId, hasUnread, markAsRead])
}
