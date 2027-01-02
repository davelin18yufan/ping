/**
 * Pure updates for cached conversations and messages.
 *
 * Web and mobile apply these inside their own query cache, so new messages
 * behave the same on both.
 */

import type {
    Conversation,
    ConversationUser,
    Message,
    MessagePage,
    PinnedMessagePreview,
} from "./types"

/** Same shape as TanStack Query's InfiniteData, without depending on it */
export interface MessagePages {
    pages: MessagePage[]
    pageParams: unknown[]
}

/** Message as broadcast by "message:new", which carries senderId only */
export type MessagePayload = Omit<Message, "sender" | "replyTo"> & {
    senderId?: string
    sender?: { id: string }
}

const time = (iso: string) => new Date(iso).getTime()

function compareMessages(a: Message, b: Message): number {
    return time(a.createdAt) - time(b.createdAt) || (a.id < b.id ? -1 : a.id > b.id ? 1 : 0)
}

/** All loaded messages, oldest first */
export function flattenMessages(data: MessagePages | undefined): Message[] {
    return data?.pages.flatMap((page) => page.messages).sort(compareMessages) ?? []
}

/** Build a full message from a socket payload, looking up the sender in the conversation list */
export function toMessage(
    payload: MessagePayload,
    conversations: Conversation[] | undefined
): Message {
    const senderId = payload.sender?.id ?? payload.senderId ?? ""
    const sender = conversations
        ?.find((conversation) => conversation.id === payload.conversationId)
        ?.participants.find((participant) => participant.user.id === senderId)?.user

    return {
        id: payload.id,
        conversationId: payload.conversationId,
        content: payload.content,
        messageType: payload.messageType,
        imageUrl: payload.imageUrl,
        sticker: payload.sticker ?? null,
        createdAt: payload.createdAt,
        status: payload.status,
        sender: sender ?? {
            id: senderId,
            name: "Unknown",
            email: "",
            image: null,
            isOnline: false,
        },
    }
}

// ─── Pending messages ─────────────────────────────────────────────────────────

/** Message shown while it is being sent */
export function createPendingMessage(options: {
    key: string
    conversationId: string
    sender: ConversationUser
    content: string
    createdAt: string
}): Message {
    const { key, ...message } = options
    return {
        ...message,
        id: `pending:${key}`,
        messageType: "TEXT",
        imageUrl: null,
        status: "SENT",
    }
}

/**
 * Whether a message from the server is the given pending one. The server
 * broadcasts a message before it answers the sender, so content is all there is
 * to go by.
 */
export function isDeliveryOf(pending: Message, message: Message): boolean {
    return (
        pending.conversationId === message.conversationId &&
        pending.sender.id === message.sender.id &&
        pending.messageType === message.messageType &&
        pending.content === message.content
    )
}

// ─── Message pages ────────────────────────────────────────────────────────────

/** Add a new message to the first page, which holds the newest. Repeats are ignored. */
export function addMessage<T extends MessagePages>(data: T, message: Message): T
export function addMessage<T extends MessagePages>(
    data: T | undefined,
    message: Message
): T | undefined
export function addMessage(
    data: MessagePages | undefined,
    message: Message
): MessagePages | undefined {
    if (!data) return data
    const [newest, ...older] = data.pages
    if (!newest || flattenMessages(data).some(({ id }) => id === message.id)) return data
    return { ...data, pages: [{ ...newest, messages: [message, ...newest.messages] }, ...older] }
}

// ─── Conversation list ────────────────────────────────────────────────────────

/**
 * Apply a new message to the conversation list.
 * Returns null when the conversation is missing, so the caller can reload the list.
 */
export function updateConversationsWithMessage(
    conversations: Conversation[],
    message: Message,
    options: { currentUserId: string; activeConversationId: string | null }
): Conversation[] | null {
    if (!conversations.some(({ id }) => id === message.conversationId)) return null

    const isUnread =
        message.sender.id !== options.currentUserId &&
        message.conversationId !== options.activeConversationId

    return conversations.map((conversation) =>
        conversation.id !== message.conversationId || conversation.lastMessage?.id === message.id
            ? conversation
            : {
                  ...conversation,
                  lastMessage: message,
                  unreadCount: conversation.unreadCount + (isUnread ? 1 : 0),
              }
    )
}

/** Pinned first (oldest pin on top), then by latest activity */
export function sortConversations(conversations: Conversation[]): Conversation[] {
    return [...conversations].sort((a, b) => {
        if (a.pinnedAt && b.pinnedAt) return time(a.pinnedAt) - time(b.pinnedAt)
        if (a.pinnedAt) return -1
        if (b.pinnedAt) return 1
        return (
            time(b.lastMessage?.createdAt ?? b.createdAt) -
            time(a.lastMessage?.createdAt ?? a.createdAt)
        )
    })
}

/** Update whether a user is online everywhere they appear in the list */
export function updatePresence(
    conversations: Conversation[],
    userId: string,
    isOnline: boolean
): Conversation[] {
    return conversations.map((conversation) =>
        conversation.participants.some(
            ({ user }) => user.id === userId && user.isOnline !== isOnline
        )
            ? {
                  ...conversation,
                  participants: conversation.participants.map((participant) =>
                      participant.user.id === userId
                          ? { ...participant, user: { ...participant.user, isOnline } }
                          : participant
                  ),
              }
            : conversation
    )
}

// ─── Pins, retractions and hidden messages ───────────────────────────────────

/**
 * Apply `change` to every loaded message. Returns the same data when no
 * message changed, so the cache does not re-render for unrelated events.
 */
function mapMessages<T extends MessagePages>(
    data: T | undefined,
    change: (message: Message) => Message
): T | undefined {
    if (!data) return data
    let changed = false
    const pages = data.pages.map((page) => {
        let pageChanged = false
        const messages = page.messages.map((message) => {
            const next = change(message)
            if (next !== message) pageChanged = true
            return next
        })
        if (!pageChanged) return page
        changed = true
        return { ...page, messages }
    })
    return changed ? { ...data, pages } : data
}

/** Pin a message. A conversation has one pin, so every other message is unpinned. */
export function applyPinned<T extends MessagePages>(
    data: T | undefined,
    messageId: string,
    pinnedAt: string
): T | undefined {
    return mapMessages(data, (message) => {
        if (message.id === messageId) {
            return message.pinnedAt === pinnedAt ? message : { ...message, pinnedAt }
        }
        return message.pinnedAt ? { ...message, pinnedAt: null } : message
    })
}

export function applyUnpinned<T extends MessagePages>(
    data: T | undefined,
    messageId: string
): T | undefined {
    return mapMessages(data, (message) =>
        message.id === messageId && message.pinnedAt ? { ...message, pinnedAt: null } : message
    )
}

/** A message retracted for everyone loses its content and its pin, also where it is quoted. */
export function applyRetracted<T extends MessagePages>(
    data: T | undefined,
    messageId: string,
    deletedAt: string
): T | undefined {
    return mapMessages(data, (message) => {
        if (message.id === messageId) {
            return message.deletedAt
                ? message
                : { ...message, content: null, deletedAt, pinnedAt: null }
        }
        if (message.replyTo?.id === messageId && !message.replyTo.deletedAt) {
            return { ...message, replyTo: { ...message.replyTo, content: null, deletedAt } }
        }
        return message
    })
}

/**
 * Remove a message the user hid for themselves. Emptied pages stay, because
 * their cursors are how the next page is found.
 */
export function removeMessage<T extends MessagePages>(
    data: T | undefined,
    messageId: string
): T | undefined {
    if (!data?.pages.some((page) => page.messages.some(({ id }) => id === messageId))) {
        return data
    }
    return {
        ...data,
        pages: data.pages.map((page) =>
            page.messages.some(({ id }) => id === messageId)
                ? { ...page, messages: page.messages.filter(({ id }) => id !== messageId) }
                : page
        ),
    }
}

export function toPinnedPreview(message: Message): PinnedMessagePreview {
    return {
        id: message.id,
        content: message.content,
        messageType: message.messageType,
        createdAt: message.createdAt,
        sender: { id: message.sender.id, name: message.sender.name },
    }
}

/**
 * The message to show as pinned. Loaded messages are the most recent truth;
 * the conversation's pin is only used when that message is not loaded.
 */
export function findPinnedMessage(
    messages: Message[],
    conversation: Pick<Conversation, "pinnedMessage"> | null | undefined
): PinnedMessagePreview | null {
    const pinned = messages
        .filter((message) => message.pinnedAt && !message.deletedAt)
        .sort((a, b) => time(b.pinnedAt ?? "") - time(a.pinnedAt ?? ""))[0]
    if (pinned) return toPinnedPreview(pinned)

    const fallback = conversation?.pinnedMessage
    if (!fallback || messages.some(({ id }) => id === fallback.id)) return null
    return fallback
}

/**
 * Set or clear a conversation's pin. With `onlyIfPinned`, the pin is cleared
 * only when it is that message, so unpinning an older message keeps the current one.
 */
export function updateConversationPin<T extends Pick<Conversation, "pinnedMessage">>(
    conversation: T,
    pin: PinnedMessagePreview | null,
    options: { onlyIfPinned?: string } = {}
): T {
    const current = conversation.pinnedMessage ?? null
    if (options.onlyIfPinned !== undefined && current?.id !== options.onlyIfPinned) {
        return conversation
    }
    if (current?.id === pin?.id && current === pin) return conversation
    return { ...conversation, pinnedMessage: pin }
}
