/**
 * Text shown in the conversation list on web and mobile.
 */

import { RITUAL_TEXTS } from "./rituals"
import type { Message, MessageType } from "./types"

const PREVIEW_LABELS = new Map<string, string>([
    ["IMAGE", "[Image]"],
    ["STICKER", "[Sticker]"],
    ...RITUAL_TEXTS.map((ritual) => [ritual.id, ritual.previewLabel] as const),
])

/** One-line preview of a message. Only blank when there is no message. */
export function getMessagePreview(
    message: Message | null,
    options: { currentUserId: string; isGroup: boolean }
): string {
    if (!message) return ""

    const showSender = options.isGroup && message.sender.id !== options.currentUserId
    const prefix = showSender ? `${message.sender.name.split(" ")[0]}: ` : ""
    const text = message.deletedAt
        ? "Message deleted"
        : (PREVIEW_LABELS.get(message.messageType) ?? (message.content || "[Message]"))

    return `${prefix}${text}`
}

const pad = (value: number) => String(value).padStart(2, "0")

/** "HH:mm" in local time */
export function formatMessageTime(iso: string): string {
    const date = new Date(iso)
    return `${pad(date.getHours())}:${pad(date.getMinutes())}`
}

/** "HH:mm" today, "Yesterday", or "M/D", in local time */
export function formatConversationTime(iso: string, now: Date = new Date()): string {
    const date = new Date(iso)
    const yesterday = new Date(now.getFullYear(), now.getMonth(), now.getDate() - 1)

    if (date.toDateString() === now.toDateString()) return formatMessageTime(iso)
    if (date.toDateString() === yesterday.toDateString()) return "Yesterday"
    return `${date.getMonth() + 1}/${date.getDate()}`
}

/** Heading above the messages of one day: "Today", "Yesterday", "M/D" or "YYYY/M/D" */
export function formatMessageDate(iso: string, now: Date = new Date()): string {
    const date = new Date(iso)
    if (date.toDateString() === now.toDateString()) return "Today"
    const day = formatConversationTime(iso, now)
    const isOtherYear = date.getFullYear() !== now.getFullYear()
    return isOtherYear && day !== "Yesterday" ? `${date.getFullYear()}/${day}` : day
}

const REPLY_PREVIEW_LENGTH = 80

/**
 * One-line preview of a quoted or pinned message, at most 80 characters.
 * Counts code points, so an emoji is never cut in half.
 */
export function getReplyPreview(quote: {
    content: string | null
    messageType: MessageType
    deletedAt?: string | null
}): string {
    if (quote.deletedAt) return "Message deleted"

    const label = PREVIEW_LABELS.get(quote.messageType)
    if (label) return label

    const text = (quote.content ?? "").replace(/\s+/g, " ").trim()
    if (!text) return "[Message]"

    const characters = Array.from(text)
    if (characters.length <= REPLY_PREVIEW_LENGTH) return text
    return `${characters.slice(0, REPLY_PREVIEW_LENGTH - 1).join("")}…`
}
