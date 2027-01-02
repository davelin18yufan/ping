/**
 * PinnedMessageBanner (TC-W-A-01, docs/architecture/Feature-1.3.3-Mobile-TDD-Tests.md)
 * The query cache is real; requests never answer, so only seeded data shows.
 */

import { applyUnpinned } from "@shared/chat/cache"
import type { Message } from "@shared/chat/types"
import { QueryClient, QueryClientProvider } from "@tanstack/react-query"
import { act, render, screen, waitFor } from "@testing-library/react"
import type React from "react"
import { beforeEach, describe, expect, it, vi } from "vitest"

import { PinnedMessageBanner } from "@/components/chats/PinnedMessageBanner"
import { conversationQueryOptions, messagesInfiniteOptions } from "@/graphql/options/conversations"

import { makeConversation, makeMessage } from "../unit/chat/fixtures"

vi.mock("motion/react", () => ({
    motion: {
        div: ({ children, ...props }: React.HTMLAttributes<HTMLDivElement>) => (
            <div {...props}>{children}</div>
        ),
        button: ({ children, ...props }: React.ButtonHTMLAttributes<HTMLButtonElement>) => (
            <button {...props}>{children}</button>
        ),
    },
    AnimatePresence: ({ children }: { children: React.ReactNode }) => <>{children}</>,
}))
vi.mock("@/lib/graphql-client", () => ({ graphqlFetch: () => new Promise(() => {}) }))

const messagesKey = messagesInfiniteOptions("c1").queryKey

function seed(queryClient: QueryClient, messages: Message[]) {
    queryClient.setQueryData(messagesKey, {
        pages: [{ messages, nextCursor: null, prevCursor: null }],
        pageParams: [undefined],
    })
}

describe("PinnedMessageBanner (TC-W-A-01)", () => {
    let queryClient: QueryClient

    beforeEach(() => {
        queryClient = new QueryClient({ defaultOptions: { queries: { staleTime: Infinity } } })
        queryClient.setQueryData(
            conversationQueryOptions("c1").queryKey,
            makeConversation({
                pinnedMessage: {
                    id: "m1",
                    content: null,
                    messageType: "STICKER",
                    createdAt: "2026-03-05T10:00:00.000Z",
                    sender: { id: "bob", name: "Bob Lin" },
                },
            })
        )
    })

    const show = () =>
        render(
            <QueryClientProvider client={queryClient}>
                <PinnedMessageBanner conversationId="c1" />
            </QueryClientProvider>
        )

    it("shows a pinned sticker as [Sticker]", () => {
        seed(queryClient, [
            makeMessage({
                id: "m1",
                content: null,
                messageType: "STICKER",
                pinnedAt: "2026-03-05T11:00:00.000Z",
            }),
        ])
        show()
        expect(screen.getByText("[Sticker]")).toBeDefined()
    })

    it("disappears once the loaded message is unpinned, despite the conversation's copy", async () => {
        seed(queryClient, [
            makeMessage({ id: "m1", content: "hi", pinnedAt: "2026-03-05T11:00:00.000Z" }),
        ])
        show()
        expect(screen.getByRole("button", { name: "Pinned: hi" })).toBeDefined()

        act(() => {
            queryClient.setQueryData(messagesKey, (old) => applyUnpinned(old, "m1"))
        })
        // TanStack Query tells components about cache changes on the next tick
        await waitFor(() => expect(screen.queryByRole("button", { name: /^Pinned:/ })).toBeNull())
    })
})
