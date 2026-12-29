import { CONVERSATIONS_QUERY } from "@shared/chat/operations"
import type { Conversation } from "@shared/chat/types"
import { queryOptions } from "@tanstack/react-query"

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
