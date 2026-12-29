/**
 * useMessages — paginated message history for a single conversation
 *
 * Uses TanStack Query's infinite query backed by messagesInfiniteOptions.
 * Exposes a flat `messages` array (oldest → newest) derived from all loaded
 * pages, plus all standard InfiniteQueryResult fields for controlling
 * pagination (fetchNextPage, hasNextPage, isFetchingNextPage, etc.).
 *
 * Real-time new messages are appended to the cache by useSocket's
 * "message:new" handler, so this hook stays up-to-date without polling.
 *
 * Pagination semantics (dual-cursor):
 *   - fetchNextPage  → loads older messages (scroll up / "load more history")
 *   - fetchPreviousPage → loads newer messages (if user scrolled far up)
 *
 * @param conversationId - The conversation to load messages for.
 */

import { flattenMessages } from "@shared/chat/cache"
import { useInfiniteQuery } from "@tanstack/react-query"
import { useMemo } from "react"

import { messagesInfiniteOptions } from "@/graphql/options/conversations"

export function useMessages(conversationId: string) {
    const query = useInfiniteQuery(messagesInfiniteOptions(conversationId))

    const messages = useMemo(() => flattenMessages(query.data), [query.data])

    return {
        ...query,
        messages,
    }
}
