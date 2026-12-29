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
