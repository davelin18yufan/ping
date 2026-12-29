/**
 * Chat cache updates (TC-S-M-01 to TC-S-M-03)
 */

import {
    addMessage,
    createPendingMessage,
    flattenMessages,
    isPendingMessage,
    replacePendingMessage,
    sortConversations,
    toMessage,
    updateConversationsWithMessage,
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
    const pending = (key: string, content = "hi") =>
        createPendingMessage({
            key,
            conversationId: "c1",
            sender: alice,
            content,
            createdAt: at(10),
        })
    const sent = (id: string, content = "hi") =>
        makeMessage({ id, content, sender: alice, createdAt: at(11) })

    it("marks only unsent messages as pending", () => {
        expect(isPendingMessage(pending("1"))).toBe(true)
        expect(isPendingMessage(sent("s1"))).toBe(false)
    })

    it("gives the same result whichever arrives first", () => {
        const start = addMessage(pages([]), pending("1"))
        const id = pending("1").id

        const responseFirst = addMessage(replacePendingMessage(start, id, sent("s1")), sent("s1"))
        const broadcast = addMessage(start, sent("s1"))
        const broadcastFirst = replacePendingMessage(broadcast, id, sent("s1"))

        // The broadcast alone must not show the message twice
        expect(ids(broadcast)).toEqual(["s1"])
        expect(ids(responseFirst)).toEqual(["s1"])
        expect(broadcastFirst).toEqual(responseFirst)
    })

    it("keeps both messages when the same text is sent twice", () => {
        let data = addMessage(addMessage(pages([]), pending("1")), pending("2"))
        data = addMessage(data, sent("s2"))
        data = replacePendingMessage(data, pending("1").id, sent("s1"))
        data = replacePendingMessage(data, pending("2").id, sent("s2"))
        expect(ids(data)).toEqual(["s1", "s2"])
    })

    it("does not replace a pending message with someone else's", () => {
        const start = addMessage(pages([]), pending("1"))
        const next = addMessage(start, { ...sent("s1"), sender: bob })
        expect(ids(next)).toHaveLength(2)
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
