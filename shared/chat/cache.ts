/**
 * Pure updates for cached conversations and messages.
 *
 * Web and mobile apply these inside their own query cache, so new messages
 * behave the same on both.
 */

import type { Conversation, ConversationUser, Message, MessagePage } from "./types"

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

const PENDING_PREFIX = "pending:"

export function isPendingMessage(message: Message): boolean {
    return message.id.startsWith(PENDING_PREFIX)
}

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
        id: `${PENDING_PREFIX}${key}`,
        messageType: "TEXT",
        imageUrl: null,
        status: "SENT",
    }
}

function isSameContent(pending: Message, message: Message): boolean {
    return (
        pending.sender.id === message.sender.id &&
        pending.messageType === message.messageType &&
        pending.content === message.content
    )
}

// ─── Message pages ────────────────────────────────────────────────────────────

function removeMessage(data: MessagePages, id: string): MessagePages {
    return {
        ...data,
        pages: data.pages.map((page) =>
            page.messages.some((message) => message.id === id)
                ? { ...page, messages: page.messages.filter((message) => message.id !== id) }
                : page
        ),
    }
}

/** Insert into the first page, which holds the newest messages */
function insertMessage(data: MessagePages, message: Message): MessagePages {
    const [newest, ...older] = data.pages
    if (!newest || flattenMessages(data).some(({ id }) => id === message.id)) return data
    return { ...data, pages: [{ ...newest, messages: [message, ...newest.messages] }, ...older] }
}

/**
 * Add a new message. Repeated messages are ignored.
 *
 * The server broadcasts a message before it answers the sender, so a broadcast
 * takes the place of the matching pending message instead of showing it twice.
 */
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

    const next = insertMessage(data, message)
    if (next === data || isPendingMessage(message)) return next

    const pending = flattenMessages(data).find(
        (existing) => isPendingMessage(existing) && isSameContent(existing, message)
    )
    return pending ? removeMessage(next, pending.id) : next
}

/** Swap a pending message for the one the server returned */
export function replacePendingMessage<T extends MessagePages>(
    data: T,
    pendingId: string,
    message: Message
): T {
    return insertMessage(removeMessage(data, pendingId), message) as T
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
