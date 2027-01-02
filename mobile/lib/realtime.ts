/**
 * What the app does with events from the server.
 */

import {
    toMessage,
    updatePresence,
    type MessagePayload,
} from "@shared/chat/cache"
import { getMessagePreview } from "@shared/chat/format"
import { AccessibilityInfo } from "react-native"
import type { Socket } from "socket.io-client"

import {
    conversationsQueryOptions,
    messagesQueryOptions,
} from "@/graphql/conversations"
import { chatStore } from "@/stores/chatStore"

import { showPinned, showRetracted, showUnpinned } from "./messageActions"
import { applyMessage, getVisibleConversationId } from "./messages"
import { queryClient } from "./session"

/** The server forgets typing after this long, so a lost "stop" must not stick */
const TYPING_TIMEOUT_MS = 8000

const typingTimers = new Map<string, ReturnType<typeof setTimeout>>()

function setTyping(conversationId: string, userId: string, isTyping: boolean) {
    const key = `${conversationId}:${userId}`
    clearTimeout(typingTimers.get(key))
    typingTimers.delete(key)

    chatStore.setState((state) => {
        const current = state.typingUsers[conversationId] ?? []
        if (!isTyping && !current.includes(userId)) return state
        const others = current.filter((id) => id !== userId)
        return {
            ...state,
            typingUsers: {
                ...state.typingUsers,
                [conversationId]: isTyping ? [...others, userId] : others,
            },
        }
    })

    if (isTyping) {
        typingTimers.set(
            key,
            setTimeout(
                () => setTyping(conversationId, userId, false),
                TYPING_TIMEOUT_MS
            )
        )
    }
}

/** Load the conversations again, and the given messages if they are on screen */
export function reloadChats(conversationIds: string[]): void {
    void queryClient.invalidateQueries({
        queryKey: conversationsQueryOptions.queryKey,
    })
    for (const id of conversationIds) {
        void queryClient.invalidateQueries({
            queryKey: messagesQueryOptions(id).queryKey,
        })
    }
}

/** Call once for each socket */
export function handleEvents(socket: Socket, currentUserId: string): void {
    socket.on(
        "message:new",
        (event: { conversationId: string; message: MessagePayload }) => {
            const { conversationId } = event
            const message = toMessage(
                event.message,
                queryClient.getQueryData(conversationsQueryOptions.queryKey)
            )
            const isNew = applyMessage(message, currentUserId)
            setTyping(conversationId, message.sender.id, false)

            if (
                isNew &&
                message.sender.id !== currentUserId &&
                conversationId === getVisibleConversationId()
            ) {
                const preview = getMessagePreview(message, {
                    currentUserId,
                    isGroup: false,
                })
                AccessibilityInfo.announceForAccessibility(
                    `${message.sender.name}: ${preview}`
                )
            }
        }
    )

    socket.on(
        "presence:changed",
        (event: { userId: string; isOnline: boolean }) =>
            void queryClient.setQueryData(
                conversationsQueryOptions.queryKey,
                (data) =>
                    data && updatePresence(data, event.userId, event.isOnline)
            )
    )

    socket.on(
        "typing:update",
        (event: {
            conversationId: string
            userId: string
            isTyping: boolean
        }) => setTyping(event.conversationId, event.userId, event.isTyping)
    )

    // Missed or changed something that the event does not describe in full
    socket.on("sync:required", (event: { conversationIds: string[] }) =>
        reloadChats(event.conversationIds)
    )
    socket.on("participant:changed", (event: { conversationId: string }) =>
        reloadChats([event.conversationId])
    )

    // Pins and retractions change one message, so only that one is updated
    socket.on(
        "message:pinned",
        (event: {
            conversationId: string
            messageId: string
            pinnedAt: string
        }) => showPinned(event.conversationId, event.messageId, event.pinnedAt)
    )
    socket.on(
        "message:unpinned",
        (event: { conversationId: string; messageId: string }) =>
            showUnpinned(event.conversationId, event.messageId)
    )
    socket.on(
        "message:deleted",
        (event: { conversationId: string; messageId: string }) =>
            showRetracted(event.conversationId, event.messageId)
    )
}
