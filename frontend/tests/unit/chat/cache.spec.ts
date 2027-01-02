/**
 * Chat cache updates (TC-S-M-01 to TC-S-M-03)
 */

import {
    addMessage,
    applyPinned,
    applyRetracted,
    applyUnpinned,
    createPendingMessage,
    findPinnedMessage,
    flattenMessages,
    isDeliveryOf,
    removeMessage,
    sortConversations,
    toMessage,
    updateConversationPin,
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

// ─── Feature 1.3.3 Mobile: pins, retractions and hidden messages ────────────
// Spec: docs/architecture/Feature-1.3.3-Mobile-TDD-Tests.md (section 6)

const pinnedIds = (data: MessagePages | undefined) =>
    flattenMessages(data)
        .filter((m) => m.pinnedAt)
        .map((m) => m.id)

describe("applyPinned (TC-S-A-01)", () => {
    const loaded = pages(
        [makeMessage({ id: "m3", createdAt: at(3) }), makeMessage({ id: "m2", createdAt: at(2) })],
        [makeMessage({ id: "m1", createdAt: at(1), pinnedAt: at(5) })]
    )

    it("pins the message and unpins every other one", () => {
        const next = applyPinned(loaded, "m3", at(9))
        expect(pinnedIds(next)).toEqual(["m3"])
        expect(flattenMessages(next).find((m) => m.id === "m3")?.pinnedAt).toBe(at(9))
    })

    it("still unpins the others when the message is not loaded", () => {
        expect(pinnedIds(applyPinned(loaded, "not-loaded", at(9)))).toEqual([])
    })

    it("does not change the data it was given", () => {
        applyPinned(loaded, "m3", at(9))
        expect(pinnedIds(loaded)).toEqual(["m1"])
    })

    it("passes through when nothing is loaded", () => {
        expect(applyPinned(undefined, "m1", at(9))).toBeUndefined()
    })
})

describe("applyUnpinned (TC-S-A-02)", () => {
    const loaded = pages([
        makeMessage({ id: "m2", createdAt: at(2), pinnedAt: at(5) }),
        makeMessage({ id: "m1", createdAt: at(1), pinnedAt: at(4) }),
    ])

    it("unpins only that message", () => {
        expect(pinnedIds(applyUnpinned(loaded, "m2"))).toEqual(["m1"])
    })

    it("returns the same data when the message is not loaded", () => {
        expect(applyUnpinned(loaded, "other")).toBe(loaded)
    })
})

describe("applyRetracted (TC-S-A-03)", () => {
    const original = makeMessage({ id: "m1", createdAt: at(1), pinnedAt: at(5) })
    const reply = makeMessage({
        id: "m2",
        createdAt: at(2),
        sender: alice,
        content: "re",
        replyTo: {
            id: "m1",
            content: "hello",
            messageType: "TEXT",
            deletedAt: null,
            sender: { id: "bob", name: "Bob Lin", image: null },
        },
    })
    const loaded = pages([reply, original])

    it("clears the content and the pin, and marks it deleted", () => {
        const next = flattenMessages(applyRetracted(loaded, "m1", at(9)))
        expect(next.find((m) => m.id === "m1")).toMatchObject({
            content: null,
            deletedAt: at(9),
            pinnedAt: null,
        })
    })

    it("marks quotes of it as deleted too", () => {
        const next = flattenMessages(applyRetracted(loaded, "m1", at(9)))
        expect(next.find((m) => m.id === "m2")?.replyTo).toMatchObject({
            id: "m1",
            content: null,
            deletedAt: at(9),
        })
    })

    it("returns the same data when neither it nor a quote of it is loaded", () => {
        expect(applyRetracted(loaded, "other", at(9))).toBe(loaded)
    })
})

describe("removeMessage (TC-S-A-04)", () => {
    it("removes the message from whichever page holds it", () => {
        const loaded = pages(
            [makeMessage({ id: "m3", createdAt: at(3) })],
            [
                makeMessage({ id: "m2", createdAt: at(2) }),
                makeMessage({ id: "m1", createdAt: at(1) }),
            ]
        )
        expect(ids(removeMessage(loaded, "m2"))).toEqual(["m1", "m3"])
    })

    it("keeps an emptied page and its cursor, so paging still works", () => {
        const loaded: MessagePages = {
            pages: [
                { messages: [makeMessage({ id: "m2" })], nextCursor: "older", prevCursor: "p" },
                { messages: [makeMessage({ id: "m1" })], nextCursor: null, prevCursor: null },
            ],
            pageParams: [undefined, "older"],
        }
        const next = removeMessage(loaded, "m2")
        expect(next?.pages).toHaveLength(2)
        expect(next?.pages[0]).toEqual({ messages: [], nextCursor: "older", prevCursor: "p" })
        expect(next?.pageParams).toEqual([undefined, "older"])
    })

    it("returns the same data when the message is not loaded", () => {
        const loaded = pages([makeMessage({ id: "m1" })])
        expect(removeMessage(loaded, "other")).toBe(loaded)
    })
})

describe("findPinnedMessage (TC-S-A-05)", () => {
    const stalePin = {
        id: "m1",
        content: "old pin",
        messageType: "TEXT" as const,
        createdAt: at(1),
        sender: { id: "bob", name: "Bob Lin" },
    }

    it("prefers a pinned message among the loaded ones", () => {
        const messages = [
            makeMessage({ id: "m1", createdAt: at(1) }),
            makeMessage({ id: "m2", createdAt: at(2), content: "new pin", pinnedAt: at(8) }),
        ]
        const conversation = makeConversation({ pinnedMessage: stalePin })
        expect(findPinnedMessage(messages, conversation)).toMatchObject({
            id: "m2",
            content: "new pin",
            messageType: "TEXT",
            sender: { id: "bob", name: "Bob Lin" },
        })
    })

    it("uses the conversation's pin when that message is not loaded", () => {
        const messages = [makeMessage({ id: "m5", createdAt: at(5) })]
        const conversation = makeConversation({ pinnedMessage: stalePin })
        expect(findPinnedMessage(messages, conversation)).toEqual(stalePin)
    })

    it("ignores the conversation's pin once the loaded message shows it unpinned", () => {
        const messages = [makeMessage({ id: "m1", createdAt: at(1), pinnedAt: null })]
        const conversation = makeConversation({ pinnedMessage: stalePin })
        expect(findPinnedMessage(messages, conversation)).toBeNull()
    })

    it("is null when nothing is pinned", () => {
        expect(findPinnedMessage([], makeConversation())).toBeNull()
        expect(findPinnedMessage([], undefined)).toBeNull()
    })
})

describe("updateConversationPin (TC-S-A-05)", () => {
    const pin = {
        id: "m1",
        content: "pin",
        messageType: "TEXT" as const,
        createdAt: at(1),
        sender: { id: "bob", name: "Bob Lin" },
    }

    it("sets a new pin", () => {
        expect(updateConversationPin(makeConversation(), pin).pinnedMessage).toEqual(pin)
    })

    it("clears the pin only when it is the given message", () => {
        const conversation = makeConversation({ pinnedMessage: pin })
        expect(
            updateConversationPin(conversation, null, { onlyIfPinned: "m1" }).pinnedMessage
        ).toBeNull()
        expect(updateConversationPin(conversation, null, { onlyIfPinned: "m9" })).toBe(conversation)
    })
})
