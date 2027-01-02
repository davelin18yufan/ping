/**
 * DeleteMessageModal (TC-W-A-03, docs/architecture/Feature-1.3.3-Mobile-TDD-Tests.md)
 * Only the request is faked; the query cache is real.
 */

import { flattenMessages } from "@shared/chat/cache"
import { QueryClient, QueryClientProvider } from "@tanstack/react-query"
import { fireEvent, render, screen, waitFor } from "@testing-library/react"
import type React from "react"
import { beforeEach, describe, expect, it, vi } from "vitest"

import { DeleteMessageModal } from "@/components/chats/DeleteMessageModal"
import { messagesInfiniteOptions } from "@/graphql/options/conversations"
import { graphqlFetch } from "@/lib/graphql-client"

import { makeMessage } from "../unit/chat/fixtures"

vi.mock("motion/react", () => ({
    motion: {
        div: ({ children, ...props }: React.HTMLAttributes<HTMLDivElement>) => (
            <div {...props}>{children}</div>
        ),
    },
    AnimatePresence: ({ children }: { children: React.ReactNode }) => <>{children}</>,
}))
vi.mock("@/lib/graphql-client", () => ({ graphqlFetch: vi.fn() }))

const messagesKey = messagesInfiniteOptions("c1").queryKey

describe("DeleteMessageModal: remove for me (TC-W-A-03)", () => {
    let queryClient: QueryClient
    const onClose = vi.fn()
    const ids = () => flattenMessages(queryClient.getQueryData(messagesKey)).map((m) => m.id)

    beforeEach(() => {
        vi.mocked(graphqlFetch).mockReset()
        onClose.mockReset()
        queryClient = new QueryClient({ defaultOptions: { mutations: { retry: false } } })
        queryClient.setQueryData(messagesKey, {
            pages: [
                {
                    messages: [makeMessage({ id: "m2" }), makeMessage({ id: "m1" })],
                    nextCursor: null,
                    prevCursor: null,
                },
            ],
            pageParams: [undefined],
        })
        render(
            <QueryClientProvider client={queryClient}>
                <DeleteMessageModal
                    open
                    messageId="m1"
                    conversationId="c1"
                    isOwn={false}
                    onClose={onClose}
                />
            </QueryClientProvider>
        )
    })

    it("removes the message from the screen once the server agrees", async () => {
        vi.mocked(graphqlFetch).mockResolvedValue({ deleteMessage: true })

        fireEvent.click(screen.getByRole("button", { name: "從我這裡移除" }))

        await waitFor(() => expect(ids()).toEqual(["m2"]))
        expect(graphqlFetch).toHaveBeenCalledWith(expect.any(String), {
            messageId: "m1",
            scope: "OWN",
        })
        expect(onClose).toHaveBeenCalled()
    })

    it("keeps the message and explains when it fails", async () => {
        vi.mocked(graphqlFetch).mockRejectedValue(new Error("offline"))

        fireEvent.click(screen.getByRole("button", { name: "從我這裡移除" }))

        await screen.findByRole("alert")
        expect(ids()).toEqual(["m1", "m2"].sort())
        expect(onClose).not.toHaveBeenCalled()
    })
})
