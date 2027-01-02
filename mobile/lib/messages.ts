/**
 * Sending messages, and showing new ones wherever they come from.
 */

import {
    addMessage,
    createPendingMessage,
    flattenMessages,
    isDeliveryOf,
    updateConversationsWithMessage,
} from "@shared/chat/cache"
import {
    REPLY_TO_MESSAGE_MUTATION,
    SEND_MESSAGE_MUTATION,
} from "@shared/chat/operations"
import type {
    ConversationUser,
    Message,
    MessageReplyTo,
} from "@shared/chat/types"
import { isUnauthenticated } from "@shared/graphql/client"
import type { QueryKey } from "@tanstack/react-query"
import { AppState } from "react-native"

import {
    conversationsQueryOptions,
    messagesQueryOptions,
} from "@/graphql/conversations"
import {
    chatStore,
    updateOutgoing,
    type OutgoingMessage,
} from "@/stores/chatStore"

import { graphqlFetch } from "./graphqlClient"
import { clearSession, queryClient } from "./session"

/**
 * An answer that is on its way may be older than the change just made to the
 * cache, and would overwrite it. Load again once it has arrived.
 */
export function reloadAfterFetch(queryKey: QueryKey): void {
    const query = queryClient.getQueryCache().find({ queryKey })
    if (query?.state.fetchStatus !== "fetching") return
    const reload = () => void queryClient.invalidateQueries({ queryKey })
    query.promise?.then(reload, reload)
}

/** The conversation the user is looking at right now */
export function getVisibleConversationId(): string | null {
    return AppState.currentState === "background"
        ? null
        : chatStore.state.currentConversationId
}

/**
 * Show a message from the server. The answer to a sent message and its
 * broadcast both end up here, in any order.
 *
 * @param pendingId - The outgoing message it answers. A broadcast does not say,
 *   so without it the first one with the same content is taken.
 * @returns Whether the message is new on this device
 */
export function applyMessage(
    message: Message,
    currentUserId: string,
    pendingId?: string
): boolean {
    const { conversationId } = message
    const messagesKey = messagesQueryOptions(conversationId).queryKey
    const listKey = conversationsQueryOptions.queryKey

    const loaded = flattenMessages(queryClient.getQueryData(messagesKey))
    const conversations = queryClient.getQueryData(listKey)
    const isKnown =
        loaded.some(({ id }) => id === message.id) ||
        conversations?.some(({ lastMessage }) => lastMessage?.id === message.id)

    updateOutgoing(conversationId, (outgoing) => {
        const index = outgoing.findIndex((item) =>
            pendingId
                ? item.message.id === pendingId
                : !isKnown && isDeliveryOf(item.message, message)
        )
        return outgoing.filter((_item, position) => position !== index)
    })

    queryClient.setQueryData(messagesKey, (data) => addMessage(data, message))
    reloadAfterFetch(messagesKey)

    const updated =
        conversations &&
        updateConversationsWithMessage(conversations, message, {
            currentUserId,
            activeConversationId: getVisibleConversationId(),
        })
    if (updated) {
        queryClient.setQueryData(listKey, updated)
        reloadAfterFetch(listKey)
    } else {
        void queryClient.invalidateQueries({ queryKey: listKey })
    }
    return !isKnown
}

let sentCount = 0

export const toReplyTo = ({
    id,
    content,
    messageType,
    sender,
    deletedAt,
}: Message): MessageReplyTo => ({
    id,
    content,
    messageType,
    sender: { id: sender.id, name: sender.name, image: sender.image },
    deletedAt: deletedAt ?? null,
})

export function sendMessage({
    replyTo,
    ...options
}: {
    conversationId: string
    content: string
    sender: ConversationUser
    replyTo?: Message
}): void {
    const message: Message = {
        ...createPendingMessage({
            ...options,
            key: String(++sentCount),
            createdAt: new Date().toISOString(),
        }),
        replyTo: replyTo ? toReplyTo(replyTo) : null,
    }
    updateOutgoing(options.conversationId, (outgoing) => [
        ...outgoing,
        { message, isFailed: false },
    ])
    void deliver(message)
}

export function retryMessage({ message, isFailed }: OutgoingMessage): void {
    if (!isFailed) return
    setFailed(message, false)
    void deliver(message)
}

async function deliver(pending: Message) {
    const { conversationId, content, sender, replyTo } = pending
    try {
        const message = replyTo
            ? (
                  await graphqlFetch<{ replyToMessage: Message }>(
                      REPLY_TO_MESSAGE_MUTATION,
                      { conversationId, content, replyToMessageId: replyTo.id }
                  )
              ).replyToMessage
            : (
                  await graphqlFetch<{ sendMessage: Message }>(
                      SEND_MESSAGE_MUTATION,
                      { conversationId, content }
                  )
              ).sendMessage
        applyMessage(message, sender.id, pending.id)
    } catch (error) {
        setFailed(pending, true)
        if (isUnauthenticated(error)) void clearSession()
    }
}

function setFailed({ id, conversationId }: Message, isFailed: boolean) {
    updateOutgoing(conversationId, (outgoing) =>
        outgoing.map((item) =>
            item.message.id === id ? { ...item, isFailed } : item
        )
    )
}
