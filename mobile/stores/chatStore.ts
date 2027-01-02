import type { Message } from "@shared/chat/types"
import { Store } from "@tanstack/store"

/** A message the server has not confirmed yet */
export interface OutgoingMessage {
    message: Message
    isFailed: boolean
}

/** Chat state of this device. All records are keyed by conversation id. */
export interface ChatState {
    /** Conversation on screen */
    currentConversationId: string | null
    draftMessages: Record<string, string>
    /** Kept outside the query cache, so that a reload cannot lose them */
    outgoing: Record<string, OutgoingMessage[]>
    /** Ids of the users who are typing */
    typingUsers: Record<string, string[]>
    /** The message being replied to */
    replyingTo: Record<string, Message | undefined>
}

const initialState: ChatState = {
    currentConversationId: null,
    draftMessages: {},
    outgoing: {},
    typingUsers: {},
    replyingTo: {},
}

export const chatStore = new Store<ChatState>(initialState)

export function setDraft(conversationId: string, text: string): void {
    chatStore.setState((state) => ({
        ...state,
        draftMessages: { ...state.draftMessages, [conversationId]: text },
    }))
}

export function setReplyingTo(
    conversationId: string,
    message: Message | undefined
): void {
    chatStore.setState((state) => ({
        ...state,
        replyingTo: { ...state.replyingTo, [conversationId]: message },
    }))
}

export function updateOutgoing(
    conversationId: string,
    update: (messages: OutgoingMessage[]) => OutgoingMessage[]
): void {
    chatStore.setState((state) => ({
        ...state,
        outgoing: {
            ...state.outgoing,
            [conversationId]: update(state.outgoing[conversationId] ?? []),
        },
    }))
}

/** Forget everything, for example when the user signs out */
export function resetChatStore(): void {
    chatStore.setState(() => initialState)
}
