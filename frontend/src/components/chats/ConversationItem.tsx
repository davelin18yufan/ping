/**
 * ConversationItem — single row in the conversation list.
 *
 * Displays the contact avatar, display name, last message preview, timestamp,
 * unread badge, and pin indicator.
 *
 * Timestamp formatting (zh-TW locale):
 *  - Same day   → "14:30" (HH:mm, 24h)
 *  - Yesterday  → "Yesterday"
 *  - Older      → "2/28" (M/D)
 *
 * For ONE_TO_ONE conversations the display name and avatar are derived from
 * the participant whose id differs from `currentUserId`. For GROUP
 * conversations the group name and a letter-initial avatar are used.
 */

import { useStore } from "@tanstack/react-store"
import { Pin } from "lucide-react"
import { memo, useCallback, useState } from "react"

import { ThemeSlot } from "@/components/theme/ThemeSlot"
import { RITUAL_MAP } from "@/lib/rituals"
import { cn, formatConversationDate, formatMessageTime, toLocalDateKey } from "@/lib/utils"
import { uiStore } from "@/stores/uiStore"
import type { Conversation } from "@/types/conversations"

import { ContactAvatar } from "./ContactAvatar"
import { UnreadBadge } from "./UnreadBadge"

interface ConversationItemProps {
    conversation: Conversation
    /** The conversation's own ID — passed as a primitive to enable memo bailout */
    conversationId: string
    currentUserId: string
    onSelect: (id: string) => void
    /** Opens the conversation in a new browser window */
    onDoubleClick?: (id: string) => void
}

// ─── Timestamp helpers ────────────────────────────────────────────────────────
function formatConversationTime(isoString: string): string {
    const date = new Date(isoString)
    const now = new Date()

    if (toLocalDateKey(date) === toLocalDateKey(now)) {
        return formatMessageTime(isoString)
    }

    const yesterday = new Date(now)
    yesterday.setDate(yesterday.getDate() - 1)
    if (toLocalDateKey(date) === toLocalDateKey(yesterday)) {
        return "Yesterday"
    }

    return formatConversationDate(isoString)
}

// ─── Preview truncation ───────────────────────────────────────────────────────

const MAX_PREVIEW_LENGTH = 30

function truncatePreview(text: string | null): string {
    if (!text) return ""
    if (text.length <= MAX_PREVIEW_LENGTH) return text
    return `${text.slice(0, MAX_PREVIEW_LENGTH)}\u2026`
}

function ConversationItemInner({
    conversation,
    conversationId,
    currentUserId,
    onSelect,
    onDoubleClick,
}: ConversationItemProps) {
    // Granular selector: only this item re-renders when ITS active state flips.
    // O(2) re-renders per conversation switch across the entire list.
    const isActive = useStore(uiStore, (s) => s.activeConversationId === conversationId)

    // Incrementing burstKey remounts <ThemeSlot> on each hover, which triggers
    // the "mount" effect inside ParticleBurst (one-shot hover burst pattern).
    const [burstKey, setBurstKey] = useState(0)
    const handleMouseEnter = useCallback(() => setBurstKey((k) => k + 1), [])

    const isGroup = conversation.type === "GROUP"
    const isPinned = conversation.pinnedAt !== null
    const hasUnread = conversation.unreadCount > 0
    const isSonicPingUnread = conversation.lastMessage?.messageType === "SONIC_PING" && hasUnread

    // Resolve display name and other-participant metadata
    let displayName: string
    let avatarImage: string | null
    let avatarName: string
    let isOnline: boolean
    let isFriend: boolean

    const other = !isGroup
        ? conversation.participants.find((p) => p.user.id !== currentUserId)
        : undefined

    if (isGroup) {
        displayName = conversation.name ?? "Group"
        avatarImage = null
        avatarName = displayName
        isOnline = false
        // A group may contain members invited by others who are not your friends.
        // Show the stranger badge if any non-self participant is not a friend.
        isFriend = conversation.participants
            .filter((p) => p.user.id !== currentUserId)
            .every((p) => p.isFriend)
    } else {
        displayName = other?.user.name ?? "Unknown"
        avatarImage = other?.user.image ?? null
        avatarName = displayName
        isOnline = other?.user.isOnline ?? false
        isFriend = other?.isFriend ?? false
    }

    // Timestamp — prefer lastMessage.createdAt, fall back to conversation.createdAt
    const timestampSource = conversation.lastMessage?.createdAt ?? conversation.createdAt
    const formattedTime = formatConversationTime(timestampSource)

    // Message preview — handle image-only and ritual messages gracefully
    const lastMsg = conversation.lastMessage
    const isFromCurrentUser = lastMsg?.sender.id === currentUserId
    const senderPrefix =
        !isFromCurrentUser && isGroup && lastMsg ? `${lastMsg.sender.name.split(" ")[0]}: ` : ""

    const ritualDef = lastMsg ? RITUAL_MAP.get(lastMsg.messageType) : undefined
    const ritualPreview = ritualDef?.previewLabel
    const ritualColor = ritualDef?.color
    const rawPreview = !lastMsg
        ? ""
        : lastMsg.messageType === "IMAGE"
          ? `${senderPrefix}[Image]`
          : lastMsg.messageType === "STICKER"
            ? `${senderPrefix}[Sticker]`
            : ritualPreview
              ? `${senderPrefix}${ritualPreview}`
              : `${senderPrefix}${lastMsg.content ?? ""}`

    const truncatedPreview = truncatePreview(rawPreview)

    return (
        <button
            type="button"
            className={cn(
                "conversation-item",
                isPinned && "conversation-item--pinned",
                hasUnread && "conversation-item--unread sidebar-breathe",
                isSonicPingUnread && "conversation-item--sonic-ping",
                isActive && "conversation-item--active"
            )}
            data-online={!isGroup && isOnline ? "true" : undefined}
            onClick={() => onSelect(conversationId)}
            onDoubleClick={onDoubleClick ? () => onDoubleClick(conversationId) : undefined}
            onMouseEnter={handleMouseEnter}
            aria-current={isActive ? "true" : undefined}
            aria-label={`${displayName}${hasUnread ? `, ${conversation.unreadCount} unread` : ""}${isActive ? ", currently open" : ""}`}
        >
            <ThemeSlot key={burstKey} name="conversation-item:hover" trigger="mount" />
            {/* Avatar */}
            <div className="conversation-item__avatar">
                <ContactAvatar
                    userId={isGroup ? conversation.id : (other?.user.id ?? conversation.id)}
                    name={avatarName}
                    image={avatarImage}
                    isOnline={isOnline}
                    isFriend={isFriend}
                    size="md"
                    isGroup={isGroup}
                />
            </div>

            {/* Content */}
            <div className="conversation-item__content">
                <div className="conversation-item__header">
                    <span className="conversation-item__name">{displayName}</span>
                    <div className="conversation-item__meta">
                        {isPinned && (
                            <Pin
                                size={12}
                                aria-hidden="true"
                                className="text-muted-foreground shrink-0"
                            />
                        )}
                        <span className="conversation-item__time" suppressHydrationWarning>
                            {formattedTime}
                        </span>
                    </div>
                </div>

                <div className="flex items-center justify-between min-w-0 gap-1">
                    <p
                        className="conversation-item__preview"
                        style={
                            ritualColor ? { color: ritualColor, fontStyle: "italic" } : undefined
                        }
                    >
                        {truncatedPreview}
                    </p>
                    <UnreadBadge count={conversation.unreadCount} />
                </div>
            </div>
        </button>
    )
}

export const ConversationItem = memo(ConversationItemInner)
