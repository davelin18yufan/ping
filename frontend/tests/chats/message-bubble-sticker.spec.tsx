/**
 * Sticker message Tests — Feature 1.4.2 (TC-F-S-05, TC-F-S-06)
 */

import { QueryClient, QueryClientProvider } from "@tanstack/react-query"
import { fireEvent, render, screen } from "@testing-library/react"
import React from "react"
import { describe, expect, it, vi } from "vitest"

import { MessageBubbleWrapper } from "@/components/chats/MessageBubbleWrapper"
import type { Message } from "@/types/conversations"

vi.mock("motion/react", () => ({
    motion: {
        div: ({ children }: { children?: React.ReactNode }) => <div>{children}</div>,
        span: ({ children }: { children?: React.ReactNode }) => <span>{children}</span>,
    },
    AnimatePresence: ({ children }: { children: React.ReactNode }) => <>{children}</>,
}))

vi.mock("@/contexts/aesthetic-mode-context", () => ({
    useAestheticMode: () => ({
        mode: "ornate",
        isOrnate: true,
        isMinimal: false,
        setMode: vi.fn(),
    }),
}))

vi.mock("@/lib/graphql-client", () => ({
    graphqlFetch: vi.fn().mockResolvedValue({}),
}))

const stickerMessage: Message = {
    id: "msg-sticker",
    conversationId: "conv-1",
    sender: { id: "alice", name: "Alice", email: "a@test.com", image: null, isOnline: true },
    content: null,
    messageType: "STICKER",
    imageUrl: null,
    sticker: {
        id: "banter-boom",
        packId: "banter",
        name: "Boom",
        url: "/stickers/banter/boom.svg",
        sortOrder: 0,
    },
    createdAt: new Date().toISOString(),
    status: "SENT",
    replyTo: null,
    pinnedAt: null,
    deletedAt: null,
}

function renderSticker() {
    render(
        <QueryClientProvider client={new QueryClient()}>
            <MessageBubbleWrapper
                message={stickerMessage}
                isOwn
                conversationId="conv-1"
                currentUserId="alice"
            />
        </QueryClientProvider>
    )
}

describe("Sticker message", () => {
    it("TC-F-S-05: renders the sticker inline without an overlay", () => {
        renderSticker()
        expect(screen.getByRole("img", { name: "Boom" })).toHaveAttribute(
            "src",
            "/stickers/banter/boom.svg"
        )
        expect(screen.queryByRole("dialog")).not.toBeInTheDocument()
    })

    it("TC-F-S-06: context menu has no Copy action, as there is no text", () => {
        renderSticker()
        fireEvent.contextMenu(screen.getByRole("img", { name: "Boom" }))

        for (const name of [
            "Reply to message",
            "Forward message",
            "Pin message",
            "Delete message",
        ]) {
            expect(screen.getByRole("menuitem", { name })).toBeInTheDocument()
        }
        expect(screen.queryByRole("menuitem", { name: "Copy message text" })).toBeNull()
    })
})
