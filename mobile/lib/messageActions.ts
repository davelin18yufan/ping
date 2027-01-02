/**
 * What the user can do with a message, and doing it. Changes show at once and
 * are put back if the server refuses, except retracting, which waits for it.
 */

import {
    applyPinned,
    applyRetracted,
    applyUnpinned,
    flattenMessages,
    removeMessage,
    toPinnedPreview,
    updateConversationPin,
} from "@shared/chat/cache"
import {
    DELETE_MESSAGE_MUTATION,
    FORWARD_MESSAGE_MUTATION,
    PIN_MESSAGE_MUTATION,
    UNPIN_MESSAGE_MUTATION,
} from "@shared/chat/operations"
import type {
    Message,
    MessagePage,
    MessageType,
    PinnedMessagePreview,
} from "@shared/chat/types"
import { GraphQLClientError, isUnauthenticated } from "@shared/graphql/client"
import type { InfiniteData } from "@tanstack/react-query"
import * as Clipboard from "expo-clipboard"

import {
    conversationsQueryOptions,
    messagesQueryOptions,
} from "@/graphql/conversations"

import { graphqlFetch } from "./graphqlClient"
import { applyMessage, reloadAfterFetch } from "./messages"
import { clearSession, queryClient } from "./session"

export type MessageAction =
    "reply" | "copy" | "forward" | "pin" | "unpin" | "delete" | "removeForMe"

/** Rituals are meant for the people in this conversation, so they stay here */
const FORWARDABLE_TYPES = new Set<MessageType>(["TEXT", "IMAGE", "STICKER"])
const RETRACT_WINDOW_MS = 24 * 60 * 60 * 1000

export function getMessageActions(
    message: Message,
    isOwn: boolean
): MessageAction[] {
    if (message.deletedAt) return ["removeForMe"]
    const canForward = FORWARDABLE_TYPES.has(message.messageType)
    const actions: MessageAction[] = ["reply"]
    if (message.messageType === "TEXT" && message.content) actions.push("copy")
    if (canForward) actions.push("forward")
    actions.push(message.pinnedAt ? "unpin" : "pin")
    actions.push(isOwn && canForward ? "delete" : "removeForMe")
    return actions
}

export const canDeleteForEveryone = (message: Message, now = Date.now()) =>
    now - Date.parse(message.createdAt) <= RETRACT_WINDOW_MS

const listKey = conversationsQueryOptions.queryKey

function setConversationPin(
    conversationId: string,
    pin: PinnedMessagePreview | null,
    onlyIfPinned?: string
) {
    queryClient.setQueryData(listKey, (list) =>
        list?.map((conversation) =>
            conversation.id === conversationId
                ? updateConversationPin(conversation, pin, { onlyIfPinned })
                : conversation
        )
    )
    reloadAfterFetch(listKey)
}

type MessagesData = InfiniteData<MessagePage, string | undefined>

function updateMessages(
    conversationId: string,
    update: (data: MessagesData | undefined) => MessagesData | undefined
) {
    const { queryKey } = messagesQueryOptions(conversationId)
    const updated = queryClient.setQueryData(queryKey, update)
    reloadAfterFetch(queryKey)
    return flattenMessages(updated)
}

/** Show a pin, from this device or another. One pin per conversation. */
export function showPinned(
    conversationId: string,
    messageId: string,
    pinnedAt: string
): void {
    const messages = updateMessages(conversationId, (data) =>
        applyPinned(data, messageId, pinnedAt)
    )
    const pinned = messages.find(({ id }) => id === messageId)
    if (pinned) setConversationPin(conversationId, toPinnedPreview(pinned))
    // Not loaded here, so only the server knows what it says
    else void queryClient.invalidateQueries({ queryKey: listKey })
}

export function showUnpinned(conversationId: string, messageId: string): void {
    updateMessages(conversationId, (data) => applyUnpinned(data, messageId))
    setConversationPin(conversationId, null, messageId)
}

/** A message retracted for everyone */
export function showRetracted(
    conversationId: string,
    messageId: string,
    deletedAt = new Date().toISOString()
): void {
    updateMessages(conversationId, (data) =>
        applyRetracted(data, messageId, deletedAt)
    )
    setConversationPin(conversationId, null, messageId)
    // It may be what the list shows as the last message
    void queryClient.invalidateQueries({ queryKey: listKey })
}

/** Keep the cache as it is now, to put back if the server refuses */
function keep(conversationId: string) {
    const keys = [messagesQueryOptions(conversationId).queryKey, listKey]
    const saved = keys.map((queryKey) => queryClient.getQueryData(queryKey))
    return () =>
        keys.forEach((queryKey, index) =>
            queryClient.setQueryData(queryKey, saved[index])
        )
}

async function request<T>(
    query: string,
    variables: Record<string, unknown>,
    undo?: () => void
): Promise<T | null> {
    try {
        return await graphqlFetch<T>(query, variables)
    } catch (error) {
        undo?.()
        if (isUnauthenticated(error)) void clearSession()
        return null
    }
}

export async function pinMessage(message: Message): Promise<boolean> {
    const { id, conversationId } = message
    const undo = keep(conversationId)
    showPinned(conversationId, id, new Date().toISOString())
    const data = await request<{ pinMessage: { pinnedAt: string | null } }>(
        PIN_MESSAGE_MUTATION,
        { messageId: id },
        undo
    )
    const pinnedAt = data?.pinMessage.pinnedAt
    if (pinnedAt) showPinned(conversationId, id, pinnedAt)
    return data !== null
}

export async function unpinMessage(
    conversationId: string,
    messageId: string
): Promise<boolean> {
    const undo = keep(conversationId)
    showUnpinned(conversationId, messageId)
    const data = await request(UNPIN_MESSAGE_MUTATION, { messageId }, undo)
    return data !== null
}

export async function removeForMe(message: Message): Promise<boolean> {
    const { id, conversationId } = message
    const undo = keep(conversationId)
    updateMessages(conversationId, (data) => removeMessage(data, id))
    setConversationPin(conversationId, null, id)
    const data = await request(
        DELETE_MESSAGE_MUTATION,
        { messageId: id, scope: "OWN" },
        undo
    )
    if (data) void queryClient.invalidateQueries({ queryKey: listKey })
    return data !== null
}

export type RetractResult = "retracted" | "tooLate" | "failed"

export async function deleteForEveryone(
    message: Message
): Promise<RetractResult> {
    try {
        await graphqlFetch(DELETE_MESSAGE_MUTATION, {
            messageId: message.id,
            scope: "EVERYONE",
        })
    } catch (error) {
        if (isUnauthenticated(error)) void clearSession()
        const isTooLate =
            error instanceof GraphQLClientError &&
            error.errors.some(
                ({ extensions }) => extensions?.code === "FORBIDDEN"
            )
        return isTooLate ? "tooLate" : "failed"
    }
    showRetracted(message.conversationId, message.id)
    return "retracted"
}

export async function forwardMessage(
    message: Message,
    targetConversationId: string,
    currentUserId: string
): Promise<boolean> {
    const data = await request<{ forwardMessage: Message }>(
        FORWARD_MESSAGE_MUTATION,
        { messageId: message.id, targetConversationId }
    )
    // Not one of the messages this device is sending
    if (data) applyMessage(data.forwardMessage, currentUserId, "forwarded")
    return data !== null
}

export async function copyMessage(message: Message): Promise<boolean> {
    try {
        await Clipboard.setStringAsync(message.content ?? "")
        return true
    } catch {
        return false
    }
}
