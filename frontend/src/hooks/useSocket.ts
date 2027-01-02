/**
 * useSocket — module-level singleton Socket.io event handler registration
 *
 * Initializes the socket via createSocketClient() on first call, then attaches
 * all server→client event handlers exactly once across the entire app lifetime.
 *
 * Uses a WeakSet as a singleton guard so that reconnection (new socket instance)
 * correctly re-attaches handlers, while the same instance never gets duplicate
 * listeners.
 *
 * Handlers patch TanStack Query cache in-place for zero-latency UI updates:
 *  - message:new        → add to its conversation + update conversation list
 *  - presence:changed   → update uiStore.presenceMap
 *  - typing:update      → update uiStore.typingMap
 *  - participant:changed → invalidate affected conversation query
 *  - message:pinned / message:unpinned / message:deleted → update the pin and
 *    the message in place, with the shared helpers mobile uses too
 *  - sync:required      → invalidate messages for each affected conversation
 */

import {
    addMessage,
    applyPinned,
    applyRetracted,
    applyUnpinned,
    flattenMessages,
    toMessage,
    toPinnedPreview,
    updateConversationPin,
    updateConversationsWithMessage,
} from "@shared/chat/cache"
import type { MessagePayload } from "@shared/chat/cache"
import { useQueryClient } from "@tanstack/react-query"
import { useEffect } from "react"

import {
    conversationQueryOptions,
    conversationsQueryOptions,
    messagesInfiniteOptions,
} from "@/graphql/options/conversations"
import { createSocketClient, getSocketClient } from "@/lib/socket"
import { uiStore } from "@/stores/uiStore"

// WeakSet guard: tracks which socket instances already have handlers attached.
// Using WeakSet (keyed on the socket object itself) means:
//   - Same instance → skip re-attachment (no duplicate listeners)
//   - New instance after reconnect → not in the set → handlers re-attached correctly
const attachedSockets = new WeakSet<object>()

export function useSocket(currentUserId: string) {
    const queryClient = useQueryClient()

    useEffect(() => {
        const socket = createSocketClient()

        // Guard: skip if this socket instance already has handlers
        if (attachedSockets.has(socket)) return
        attachedSockets.add(socket)

        // ------------------------------------------------------------------
        // message:new
        // Adds the message to its conversation and updates the conversation list.
        // ------------------------------------------------------------------
        socket.on("message:new", (event: { message: MessagePayload; conversationId: string }) => {
            const { conversationId } = event
            const conversations = queryClient.getQueryData(conversationsQueryOptions.queryKey)
            const message = toMessage(event.message, conversations)

            // Stickers are broadcast without their image, so load the full message
            // instead of showing an empty bubble.
            if (message.messageType === "STICKER" && !message.sticker) {
                void queryClient.invalidateQueries({ queryKey: ["messages", conversationId] })
            } else {
                queryClient.setQueryData(messagesInfiniteOptions(conversationId).queryKey, (old) =>
                    addMessage(old, message)
                )
            }

            if (!conversations) return
            const updated = updateConversationsWithMessage(conversations, message, {
                currentUserId,
                activeConversationId: uiStore.state.activeConversationId,
            })
            if (updated) {
                queryClient.setQueryData(conversationsQueryOptions.queryKey, updated)
            } else {
                void queryClient.invalidateQueries({ queryKey: ["conversations"] })
            }
        })

        // ------------------------------------------------------------------
        // presence:changed
        // Updates the presenceMap in uiStore so any component subscribed to
        // that store can reactively show online/offline indicators.
        // ------------------------------------------------------------------
        socket.on(
            "presence:changed",
            ({ userId, isOnline }: { userId: string; isOnline: boolean }) => {
                uiStore.setState((s) => ({
                    ...s,
                    presenceMap: { ...s.presenceMap, [userId]: isOnline },
                }))
            }
        )

        // ------------------------------------------------------------------
        // typing:update
        // Keeps the ids of users who are typing in each conversation. Names are
        // looked up when shown, because the participants may not be loaded yet.
        // ------------------------------------------------------------------
        socket.on(
            "typing:update",
            ({
                conversationId,
                userId,
                isTyping,
            }: {
                conversationId: string
                userId: string
                isTyping: boolean
            }) => {
                uiStore.setState((s) => {
                    const others = (s.typingMap[conversationId] ?? []).filter((id) => id !== userId)
                    return {
                        ...s,
                        typingMap: {
                            ...s.typingMap,
                            [conversationId]: isTyping ? [...others, userId] : others,
                        },
                    }
                })
            }
        )

        // ------------------------------------------------------------------
        // message:pinned / message:unpinned / message:deleted
        // Someone pinned, unpinned or retracted a message. The message and the
        // conversation's pin change in place, so the banner updates at once.
        // ------------------------------------------------------------------
        const clearPin = (conversationId: string, messageId: string) =>
            queryClient.setQueryData(conversationQueryOptions(conversationId).queryKey, (old) =>
                old ? updateConversationPin(old, null, { onlyIfPinned: messageId }) : old
            )

        socket.on(
            "message:pinned",
            (event: { messageId: string; conversationId: string; pinnedAt: string }) => {
                const messagesKey = messagesInfiniteOptions(event.conversationId).queryKey
                const updated = queryClient.setQueryData(messagesKey, (old) =>
                    applyPinned(old, event.messageId, event.pinnedAt)
                )
                const pinned = flattenMessages(updated).find(({ id }) => id === event.messageId)
                const conversationKey = conversationQueryOptions(event.conversationId).queryKey
                if (pinned) {
                    queryClient.setQueryData(conversationKey, (old) =>
                        old ? updateConversationPin(old, toPinnedPreview(pinned)) : old
                    )
                } else {
                    // Not loaded here, so only the server knows what it says
                    void queryClient.invalidateQueries({ queryKey: conversationKey })
                }
            }
        )

        socket.on("message:unpinned", (event: { messageId: string; conversationId: string }) => {
            queryClient.setQueryData(
                messagesInfiniteOptions(event.conversationId).queryKey,
                (old) => applyUnpinned(old, event.messageId)
            )
            clearPin(event.conversationId, event.messageId)
        })

        socket.on("message:deleted", (event: { messageId: string; conversationId: string }) => {
            queryClient.setQueryData(
                messagesInfiniteOptions(event.conversationId).queryKey,
                (old) => applyRetracted(old, event.messageId, new Date().toISOString())
            )
            clearPin(event.conversationId, event.messageId)
            // The list may show it as the last message
            void queryClient.invalidateQueries({ queryKey: ["conversations"] })
        })

        // ------------------------------------------------------------------
        // participant:changed
        // A participant joined, left, or was removed. Invalidate the individual
        // conversation query so the participants list refetches fresh data.
        // ------------------------------------------------------------------
        socket.on(
            "participant:changed",
            ({
                conversationId,
            }: {
                conversationId: string
                action: "joined" | "left" | "removed"
                userId: string
            }) => {
                void queryClient.invalidateQueries({
                    queryKey: ["conversation", conversationId],
                })
            }
        )

        // ------------------------------------------------------------------
        // message:read
        // Another client marked messages in a conversation as read.
        // Update every message the reader did NOT send to READ status so
        // the sender sees the correct delivery indicator.
        // ------------------------------------------------------------------
        socket.on(
            "message:read",
            ({
                conversationId,
                readByUserId,
            }: {
                conversationId: string
                readByUserId: string
            }) => {
                queryClient.setQueryData(
                    messagesInfiniteOptions(conversationId).queryKey,
                    (old) => {
                        if (!old) return old
                        return {
                            ...old,
                            pages: old.pages.map((page) => ({
                                ...page,
                                messages: page.messages.map((msg) =>
                                    msg.sender.id !== readByUserId
                                        ? { ...msg, status: "READ" as const }
                                        : msg
                                ),
                            })),
                        }
                    }
                )
            }
        )

        // ------------------------------------------------------------------
        // sync:required
        // Server detected a gap (e.g. after reconnect). Invalidate messages for
        // every listed conversation so they refetch from the GraphQL API.
        // ------------------------------------------------------------------
        socket.on("sync:required", ({ conversationIds }: { conversationIds: string[] }) => {
            for (const id of conversationIds) {
                void queryClient.invalidateQueries({
                    queryKey: ["messages", id],
                })
            }
        })

        // ------------------------------------------------------------------
        // sonicPing:incoming → unified through ritual:incoming
        // SONIC_PING is treated as a ritual for overlay purposes. Dispatching
        // ritual:incoming with ritualType "SONIC_PING" lets ChatRoomOverlays
        // handle it through the single unified overlay path.
        // Always invalidate so the persisted SONIC_PING message appears.
        // ------------------------------------------------------------------
        socket.on(
            "sonicPing:incoming",
            ({
                conversationId: pingConvId,
                senderName,
            }: {
                conversationId: string
                senderId: string
                senderName: string
            }) => {
                if (uiStore.state.activeConversationId === pingConvId) {
                    window.dispatchEvent(
                        new CustomEvent("ritual:incoming", {
                            detail: {
                                conversationId: pingConvId,
                                senderName,
                                ritualType: "SONIC_PING",
                            },
                        })
                    )
                }
                void queryClient.invalidateQueries({ queryKey: ["messages", pingConvId] })
                void queryClient.invalidateQueries({
                    queryKey: ["conversations"],
                })
            }
        )

        // ------------------------------------------------------------------
        // ritual:incoming
        // Another user sent a ritual interaction in a conversation.
        // If the user is currently viewing that conversation, dispatch a custom
        // DOM event so ChatRoom can show the incoming ritual overlay.
        // Always invalidate so the persisted ritual message appears.
        // ------------------------------------------------------------------
        socket.on(
            "ritual:incoming",
            ({
                conversationId: rc,
                senderName,
                ritualType,
            }: {
                conversationId: string
                senderName: string
                ritualType: string
            }) => {
                if (uiStore.state.activeConversationId === rc) {
                    window.dispatchEvent(
                        new CustomEvent("ritual:incoming", {
                            detail: { conversationId: rc, senderName, ritualType },
                        })
                    )
                }
                void queryClient.invalidateQueries({ queryKey: ["messages", rc] })
                void queryClient.invalidateQueries({ queryKey: ["conversations"] })
            }
        )

        // Do NOT remove listeners on component unmount — the socket is a
        // module-level singleton and its handlers must stay alive for the
        // entire session. Listeners are naturally cleaned up when the socket
        // is disconnected and the instance is garbage-collected.
    }, [queryClient, currentUserId])

    // Return only the existing instance — never create the socket here.
    // createSocketClient() is called exclusively inside useEffect (client-only)
    // to prevent SSR from initiating a WebSocket connection to the backend.
    return getSocketClient()
}
