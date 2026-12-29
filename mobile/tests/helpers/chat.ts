/** Conversations and messages as the fake server returns them */

import type {
    Conversation,
    ConversationUser,
    Message,
} from "@shared/chat/types"

import { json, server, users, type UserId } from "./app"

/** Minutes after 10:00 on a day in the past */
export const at = (minute: number, day = 5) =>
    new Date(2026, 2, day, 10, minute).toISOString()

export const chatUser = (
    id: UserId,
    overrides: Partial<ConversationUser> = {}
): ConversationUser => ({
    ...users[id],
    image: null,
    isOnline: false,
    ...overrides,
})

export const makeMessage = (overrides: Partial<Message> = {}): Message => ({
    id: "m1",
    conversationId: "c1",
    sender: chatUser("bob"),
    content: "hello",
    messageType: "TEXT",
    imageUrl: null,
    createdAt: at(0),
    status: "SENT",
    ...overrides,
})

export const makeConversation = (
    overrides: Partial<Conversation> = {}
): Conversation => ({
    id: "c1",
    type: "ONE_TO_ONE",
    name: null,
    participants: (["alice", "bob"] as const).map((id) => ({
        user: chatUser(id),
        role: "MEMBER",
        isFriend: true,
        joinedAt: at(0, 1),
    })),
    lastMessage: null,
    unreadCount: 0,
    pinnedAt: null,
    settings: null,
    createdAt: at(0, 1),
    allowRituals: true,
    ritualLabels: [],
    ...overrides,
})

export const serveConversations = (...conversations: Conversation[]) => {
    server.graphql.Conversations = () => json({ data: { conversations } })
}

/** Messages oldest first; the server returns them newest first */
export const messagePage = (
    messages: Message[],
    nextCursor: string | null = null
) =>
    json({
        data: {
            messages: {
                messages: [...messages].reverse(),
                nextCursor,
                prevCursor: null,
            },
        },
    })

export const serveMessages = (...messages: Message[]) => {
    server.graphql.Messages = () => messagePage(messages)
}

/** "message:new" carries the id of the sender only */
export function broadcast(message: Message) {
    const { sender, ...payload } = message
    return {
        conversationId: message.conversationId,
        message: { ...payload, senderId: sender.id },
    }
}
