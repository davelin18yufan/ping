/**
 * Chat preview and time formatting (TC-S-M-04, TC-S-M-05)
 */

import {
    formatConversationTime,
    formatMessageDate,
    getMessagePreview,
    getReplyPreview,
} from "@shared/chat/format"
import type { MessageType } from "@shared/chat/types"
import { afterEach, describe, expect, it, vi } from "vitest"

import { alice, makeMessage } from "./fixtures"

describe("getMessagePreview (TC-S-M-04)", () => {
    const direct = { currentUserId: "alice", isGroup: false }
    const group = { currentUserId: "alice", isGroup: true }

    it.each([
        ["TEXT", "hello"],
        ["IMAGE", "[Image]"],
        ["STICKER", "[Sticker]"],
        ["SONIC_PING", "[Sonic Ping]"],
        ["APOLOGY", "[Apology]"],
        ["CELEBRATE", "[Celebrate]"],
        ["TAUNT", "[Taunt]"],
        ["LONGING", "[Miss you]"],
        ["QUESTION", "[Hey?]"],
        ["REJECTION", "[Rejected]"],
    ] satisfies [MessageType, string][])("previews %s as %s", (messageType, expected) => {
        expect(getMessagePreview(makeMessage({ messageType }), direct)).toBe(expected)
    })

    it("adds the sender's first name in groups, except for own messages", () => {
        expect(getMessagePreview(makeMessage(), group)).toBe("Bob: hello")
        expect(getMessagePreview(makeMessage({ sender: alice }), group)).toBe("hello")
    })

    it.each([
        ["deleted", { deletedAt: "2026-03-05T10:00:00.000Z" }, "Message deleted"],
        ["without content", { content: null }, "[Message]"],
        ["of an unknown type", { messageType: "VIDEO" as MessageType, content: null }, "[Message]"],
    ])("never leaves a message %s blank", (_name, overrides, expected) => {
        expect(getMessagePreview(makeMessage(overrides), direct)).toBe(expected)
    })

    it("is empty only when there is no message", () => {
        expect(getMessagePreview(null, direct)).toBe("")
    })
})

describe("formatConversationTime (TC-S-M-05)", () => {
    const local = (...args: [number, number, number, number, number]) => new Date(...args)

    afterEach(() => vi.unstubAllEnvs())

    it.each(["UTC", "Asia/Taipei", "America/Los_Angeles"])("uses local days in %s", (zone) => {
        vi.stubEnv("TZ", zone)
        const now = local(2026, 0, 1, 0, 10)
        const format = (date: Date) => formatConversationTime(date.toISOString(), now)

        expect(format(local(2026, 0, 1, 0, 5))).toBe("00:05")
        expect(format(local(2025, 11, 31, 23, 59))).toBe("Yesterday")
        expect(format(local(2025, 11, 30, 23, 59))).toBe("12/30")
    })
})

describe("formatMessageDate (TC-M-C-05)", () => {
    it.each([
        ["Today", [2026, 0, 2, 0, 0]],
        ["Yesterday", [2026, 0, 1, 23, 59]],
        ["2025/12/30", [2025, 11, 30, 0, 0]],
        ["1/3", [2026, 0, 3, 0, 0]],
    ] as const)("shows %s", (expected, [year, month, day, hour, minute]) => {
        const date = new Date(year, month, day, hour, minute)
        expect(formatMessageDate(date.toISOString(), new Date(2026, 0, 2, 9))).toBe(expected)
    })
})

describe("getReplyPreview (TC-S-A-06)", () => {
    const quote = (overrides: Partial<Parameters<typeof getReplyPreview>[0]> = {}) => ({
        content: "hello",
        messageType: "TEXT" as MessageType,
        deletedAt: null,
        ...overrides,
    })

    it.each([
        ["TEXT", "hello", "hello"],
        ["STICKER", null, "[Sticker]"],
        ["IMAGE", null, "[Image]"],
        ["APOLOGY", null, "[Apology]"],
        ["SONIC_PING", null, "[Sonic Ping]"],
    ] as const)("%s reads as %j", (messageType, content, expected) => {
        expect(getReplyPreview(quote({ messageType, content }))).toBe(expected)
    })

    it("says a retracted message was deleted", () => {
        expect(getReplyPreview(quote({ content: null, deletedAt: "2026-03-05T10:00:00Z" }))).toBe(
            "Message deleted"
        )
    })

    it("keeps quotes to one line", () => {
        expect(getReplyPreview(quote({ content: "first\n\nsecond  line" }))).toBe(
            "first second line"
        )
    })

    it("shortens long text to 80 characters, ending with an ellipsis", () => {
        const preview = getReplyPreview(quote({ content: "a".repeat(100) }))
        expect(preview).toHaveLength(80)
        expect(preview.endsWith("…")).toBe(true)
    })

    it("does not cut an emoji in half", () => {
        const preview = getReplyPreview(quote({ content: "😀".repeat(100) }))
        const characters = Array.from(preview)
        expect(characters).toHaveLength(80)
        expect(characters.slice(0, -1).every((c) => c === "😀")).toBe(true)
    })

    it("shows a placeholder for an empty text", () => {
        expect(getReplyPreview(quote({ content: "" }))).toBe("[Message]")
    })
})
