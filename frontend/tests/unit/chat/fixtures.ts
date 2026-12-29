import type { Conversation, ConversationUser, Message } from "@shared/chat/types"

export const alice: ConversationUser = {
    id: "alice",
    name: "Alice Chen",
    email: "",
    image: null,
    isOnline: true,
}
export const bob: ConversationUser = { ...alice, id: "bob", name: "Bob Lin" }

export function makeMessage(overrides: Partial<Message> = {}): Message {
    return {
        id: "m1",
        conversationId: "c1",
        sender: bob,
        content: "hello",
        messageType: "TEXT",
        imageUrl: null,
        createdAt: "2026-03-05T10:00:00.000Z",
        status: "SENT",
        ...overrides,
    }
}

export function makeConversation(overrides: Partial<Conversation> = {}): Conversation {
    return {
        id: "c1",
        type: "ONE_TO_ONE",
        name: null,
        participants: [alice, bob].map((user) => ({
            user,
            role: "MEMBER",
            isFriend: true,
            joinedAt: "2026-01-01T00:00:00.000Z",
        })),
        lastMessage: null,
        unreadCount: 0,
        pinnedAt: null,
        settings: null,
        createdAt: "2026-01-01T00:00:00.000Z",
        allowRituals: true,
        ritualLabels: [],
        ...overrides,
    }
}
