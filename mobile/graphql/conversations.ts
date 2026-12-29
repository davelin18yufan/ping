import {
    CONVERSATIONS_QUERY,
    MARK_READ_MUTATION,
    MESSAGES_QUERY,
} from "@shared/chat/operations"
import type { Conversation, MessagePage } from "@shared/chat/types"
import { infiniteQueryOptions, queryOptions } from "@tanstack/react-query"

import { graphqlFetch } from "@/lib/graphqlClient"

export const conversationsQueryOptions = queryOptions({
    queryKey: ["conversations"] as const,
    queryFn: async ({ signal }) => {
        const data = await graphqlFetch<{ conversations: Conversation[] }>(
            CONVERSATIONS_QUERY,
            undefined,
            signal
        )
        return data.conversations
    },
    staleTime: 30_000,
})

/** Message history. The first page holds the newest messages. */
export const messagesQueryOptions = (conversationId: string) =>
    infiniteQueryOptions({
        queryKey: ["messages", conversationId] as const,
        queryFn: async ({ pageParam, signal }) => {
            const data = await graphqlFetch<{ messages: MessagePage }>(
                MESSAGES_QUERY,
                { conversationId, before: pageParam, limit: 30 },
                signal
            )
            return data.messages
        },
        initialPageParam: undefined as string | undefined,
        getNextPageParam: (oldest) => oldest.nextCursor ?? undefined,
    })

export const markMessagesAsRead = (conversationId: string) =>
    graphqlFetch<{ markMessagesAsRead: boolean }>(MARK_READ_MUTATION, {
        conversationId,
    })
