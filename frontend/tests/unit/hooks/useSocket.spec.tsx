/**
 * useSocket — applies "message:new" to the real query cache.
 * Only the socket connection is faked.
 */

import { flattenMessages } from "@shared/chat/cache"
import { QueryClient, QueryClientProvider } from "@tanstack/react-query"
import { renderHook } from "@testing-library/react"
import type { ReactNode } from "react"
import { beforeEach, describe, expect, it, vi } from "vitest"

import { conversationsQueryOptions, messagesInfiniteOptions } from "@/graphql/options/conversations"
import { useSocket } from "@/hooks/useSocket"
import { uiStore } from "@/stores/uiStore"

import { makeConversation, makeMessage } from "../chat/fixtures"

type Handler = (data: unknown) => void

const connection = vi.hoisted(() => ({ current: {} as object }))
vi.mock("@/lib/socket", () => ({
    createSocketClient: () => connection.current,
    getSocketClient: () => connection.current,
}))

describe("useSocket", () => {
    let queryClient: QueryClient
    let handlers: Map<string, Handler>

    const messagesKey = messagesInfiniteOptions("c1").queryKey
    const list = () => queryClient.getQueryData(conversationsQueryOptions.queryKey)
    const receive = (overrides: Record<string, unknown> = {}) => {
        const { sender: _sender, ...message } = makeMessage({ id: "new" })
        const payload = { ...message, senderId: "bob", ...overrides }
        handlers.get("message:new")?.({ message: payload, conversationId: payload.conversationId })
    }

    beforeEach(() => {
        handlers = new Map()
        connection.current = { on: (name: string, fn: Handler) => handlers.set(name, fn) }
        queryClient = new QueryClient()
        queryClient.setQueryData(conversationsQueryOptions.queryKey, [makeConversation()])
        queryClient.setQueryData(messagesKey, {
            pages: [{ messages: [], nextCursor: null, prevCursor: null }],
            pageParams: [undefined],
        })
        renderHook(() => useSocket("alice"), {
            wrapper: ({ children }: { children: ReactNode }) => (
                <QueryClientProvider client={queryClient}>{children}</QueryClientProvider>
            ),
        })
    })

    it("shows a repeated message once, with its sender", () => {
        receive()
        receive()
        expect(flattenMessages(queryClient.getQueryData(messagesKey))).toMatchObject([
            { id: "new", sender: { name: "Bob Lin" } },
        ])
        expect(list()).toMatchObject([{ unreadCount: 1, lastMessage: { id: "new" } }])
    })

    it("does not count own messages as unread", () => {
        receive({ senderId: "alice" })
        expect(list()?.[0]?.unreadCount).toBe(0)
    })

    it("reloads stickers instead of adding an empty bubble", () => {
        receive({ messageType: "STICKER", content: null, stickerId: "s1" })
        expect(flattenMessages(queryClient.getQueryData(messagesKey))).toEqual([])
        expect(queryClient.getQueryState(messagesKey)?.isInvalidated).toBe(true)
    })

    it("reloads the list for a conversation it does not know", () => {
        receive({ conversationId: "c2" })
        const { queryKey } = conversationsQueryOptions
        expect(queryClient.getQueryState(queryKey)?.isInvalidated).toBe(true)
    })

    it("tracks who is typing by user id, as the server sends it", () => {
        const typing = (userId: string, isTyping: boolean) => {
            handlers.get("typing:update")?.({ conversationId: "c1", userId, isTyping })
            return uiStore.state.typingMap.c1
        }
        expect(typing("bob", true)).toEqual(["bob"])
        expect(typing("bob", true)).toEqual(["bob"])
        expect(typing("carol", true)).toEqual(["bob", "carol"])
        expect(typing("bob", false)).toEqual(["carol"])
        expect(typing("carol", false)).toEqual([])
    })
})
