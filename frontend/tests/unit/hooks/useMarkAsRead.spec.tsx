/**
 * useMarkAsRead — tells the server which messages the user has seen.
 * Uses the real query cache; only the network request is faked.
 */

import type { Message } from "@shared/chat/types"
import { QueryClient, QueryClientProvider } from "@tanstack/react-query"
import { act, renderHook, waitFor } from "@testing-library/react"
import type { ReactNode } from "react"
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"

import { conversationsQueryOptions } from "@/graphql/options/conversations"
import { useMarkAsRead } from "@/hooks/useMarkAsRead"
import { graphqlFetch } from "@/lib/graphql-client"

import { alice, makeConversation, makeMessage } from "../chat/fixtures"

vi.mock("@/lib/graphql-client", () => ({ graphqlFetch: vi.fn() }))

describe("useMarkAsRead", () => {
    let queryClient: QueryClient
    const { queryKey } = conversationsQueryOptions
    const settle = () => act(() => new Promise((resolve) => setTimeout(resolve, 20)))

    const setConversation = (lastMessage: Message | null, unreadCount = 0) =>
        act(() => {
            queryClient.setQueryData(queryKey, [makeConversation({ lastMessage, unreadCount })])
        })
    const setVisibility = (state: DocumentVisibilityState) => {
        vi.spyOn(document, "visibilityState", "get").mockReturnValue(state)
        act(() => void document.dispatchEvent(new Event("visibilitychange")))
    }
    const open = () =>
        renderHook(() => useMarkAsRead("c1", "alice"), {
            wrapper: ({ children }: { children: ReactNode }) => (
                <QueryClientProvider client={queryClient}>{children}</QueryClientProvider>
            ),
        })

    beforeEach(() => {
        vi.mocked(graphqlFetch).mockReset().mockResolvedValue({ markMessagesAsRead: true })
        queryClient = new QueryClient({ defaultOptions: { queries: { staleTime: Infinity } } })
        setConversation(makeMessage({ id: "old" }))
    })

    afterEach(() => vi.restoreAllMocks())

    it("marks unread messages when the conversation opens", async () => {
        setConversation(makeMessage({ id: "old" }), 2)
        open()
        await waitFor(() => expect(queryClient.getQueryData(queryKey)?.[0]?.unreadCount).toBe(0))
        await settle()
        expect(graphqlFetch).toHaveBeenCalledTimes(1)
    })

    it("marks a message that arrives while the conversation is open", async () => {
        open()
        await settle()
        vi.mocked(graphqlFetch).mockClear()

        setConversation(makeMessage({ id: "live" }))
        await settle()
        expect(graphqlFetch).toHaveBeenCalledTimes(1)
    })

    it("does nothing for own messages", async () => {
        open()
        await settle()
        vi.mocked(graphqlFetch).mockClear()

        setConversation(makeMessage({ id: "mine", sender: alice }))
        await settle()
        expect(graphqlFetch).not.toHaveBeenCalled()
    })

    it("waits until a hidden tab is visible again", async () => {
        open()
        await settle()
        vi.mocked(graphqlFetch).mockClear()

        setVisibility("hidden")
        setConversation(makeMessage({ id: "live-1" }))
        setConversation(makeMessage({ id: "live-2" }))
        await settle()
        expect(graphqlFetch).not.toHaveBeenCalled()

        setVisibility("visible")
        await settle()
        expect(graphqlFetch).toHaveBeenCalledTimes(1)
    })
})
