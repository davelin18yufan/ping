/**
 * Chat cache updates (TC-S-M-01 to TC-S-M-03)
 */

import {
    addMessage,
    createPendingMessage,
    flattenMessages,
    isDeliveryOf,
    sortConversations,
    toMessage,
    updateConversationsWithMessage,
    updatePresence,
} from "@shared/chat/cache"
import type { MessagePages } from "@shared/chat/cache"
import { describe, expect, it } from "vitest"

import { alice, bob, makeConversation, makeMessage } from "./fixtures"

const at = (minute: number) => new Date(Date.UTC(2026, 2, 5, 10, minute)).toISOString()

const pages = (...groups: ReturnType<typeof makeMessage>[][]): MessagePages => ({
    pages: groups.map((messages) => ({ messages, nextCursor: null, prevCursor: null })),
    pageParams: groups.map(() => undefined),
})
const ids = (data: MessagePages | undefined) => flattenMessages(data).map((m) => m.id)

describe("addMessage (TC-S-M-01)", () => {
    // The server returns pages newest first
    const loaded = pages(
        [makeMessage({ id: "m4", createdAt: at(4) }), makeMessage({ id: "m3", createdAt: at(3) })],
        [makeMessage({ id: "m2", createdAt: at(2) }), makeMessage({ id: "m1", createdAt: at(1) })]
    )

    it("lists messages oldest first, with the new one last", () => {
        const next = addMessage(loaded, makeMessage({ id: "m5", createdAt: at(5) }))
        expect(ids(next)).toEqual(["m1", "m2", "m3", "m4", "m5"])
    })

    it("ignores a message that is already on any page", () => {
        expect(addMessage(loaded, makeMessage({ id: "m1", content: "again" }))).toBe(loaded)
    })

    it("does nothing when the conversation is not loaded", () => {
        expect(addMessage(undefined, makeMessage())).toBeUndefined()
        expect(flattenMessages(undefined)).toEqual([])
    })

    it("does not modify the previous data", () => {
        const before = structuredClone(loaded)
        addMessage(loaded, makeMessage({ id: "m5" }))
        expect(loaded).toEqual(before)
    })

    it("keeps a stable order for messages sent at the same time", () => {
        const a = makeMessage({ id: "a", createdAt: at(1) })
        const b = makeMessage({ id: "b", createdAt: at(1) })
        expect(ids(pages([a, b]))).toEqual(["a", "b"])
        expect(ids(pages([b, a]))).toEqual(["a", "b"])
    })
})

describe("updateConversationsWithMessage (TC-S-M-02)", () => {
    const options = { currentUserId: "alice", activeConversationId: null }
    const message = makeMessage({ id: "new", createdAt: at(30) })

    it("updates the last message and unread count, and leaves others alone", () => {
        const other = makeConversation({ id: "c2", unreadCount: 3 })
        const next = updateConversationsWithMessage(
            [makeConversation({ unreadCount: 1 }), other],
            message,
            options
        )
        expect(next?.[0]).toMatchObject({ lastMessage: { id: "new" }, unreadCount: 2 })
        expect(next?.[1]).toBe(other)
    })

    it("does not count messages in the open conversation", () => {
        const next = updateConversationsWithMessage([makeConversation()], message, {
            ...options,
            activeConversationId: "c1",
        })
        expect(next?.[0]).toMatchObject({ lastMessage: { id: "new" }, unreadCount: 0 })
    })

    it("does not count own messages", () => {
        const next = updateConversationsWithMessage(
            [makeConversation()],
            { ...message, sender: alice },
            options
        )
        expect(next?.[0]?.unreadCount).toBe(0)
    })

    it("counts a repeated event once", () => {
        const once = updateConversationsWithMessage([makeConversation()], message, options)
        const twice = updateConversationsWithMessage(once ?? [], message, options)
        expect(twice?.[0]?.unreadCount).toBe(1)
    })

    it("returns null when the conversation is not in the list", () => {
        expect(updateConversationsWithMessage([], message, options)).toBeNull()
    })

    it("sorts pinned conversations first, then by latest activity", () => {
        const list = [
            makeConversation({ id: "old" }),
            makeConversation({ id: "pin-late", pinnedAt: at(2) }),
            makeConversation({ id: "recent", lastMessage: message }),
            makeConversation({ id: "pin-early", pinnedAt: at(1) }),
        ]
        expect(sortConversations(list).map((c) => c.id)).toEqual([
            "pin-early",
            "pin-late",
            "recent",
            "old",
        ])
    })
})

describe("pending messages (TC-S-M-03)", () => {
    const pending = createPendingMessage({
        key: "1",
        conversationId: "c1",
        sender: alice,
        content: "hi",
        createdAt: at(10),
    })
    const sent = makeMessage({ id: "s1", content: "hi", sender: alice, createdAt: at(11) })

    it("recognizes the delivered copy of a pending message", () => {
        expect(isDeliveryOf(pending, sent)).toBe(true)
    })

    it.each([
        ["from someone else", { sender: bob }],
        ["with another text", { content: "hello" }],
        ["of another type", { messageType: "APOLOGY" as const }],
        ["in another conversation", { conversationId: "c2" }],
    ])("does not match a message %s", (_name, overrides) => {
        expect(isDeliveryOf(pending, { ...sent, ...overrides })).toBe(false)
    })
})

describe("updatePresence (TC-M-C-04)", () => {
    it("updates the user in each conversation and leaves the rest alone", () => {
        const other = makeConversation({ id: "c2", participants: [] })
        const next = updatePresence([makeConversation(), other], "bob", false)
        expect(next[0]?.participants.map(({ user }) => user.isOnline)).toEqual([true, false])
        expect(next[1]).toBe(other)
    })
})

describe("toMessage", () => {
    const payload = {
        id: "m9",
        conversationId: "c1",
        senderId: "bob",
        content: "hey",
        messageType: "TEXT" as const,
        imageUrl: null,
        createdAt: at(9),
        status: "SENT" as const,
    }

    it("fills in the sender from the conversation", () => {
        expect(toMessage(payload, [makeConversation()]).sender).toEqual(bob)
    })

    it("uses a placeholder for an unknown sender", () => {
        expect(toMessage(payload, undefined).sender).toMatchObject({ id: "bob", name: "Unknown" })
    })
})
