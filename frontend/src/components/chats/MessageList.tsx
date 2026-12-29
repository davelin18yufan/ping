/**
 * MessageList — bottom-anchored virtual scroll message list.
 *
 * Uses virtua's VList for efficient rendering of large message histories.
 * Infinite scroll loads older messages when the top sentinel enters the viewport.
 * Real-time new messages are appended via Socket.io → TanStack Query cache update.
 *
 * Optimistic pending messages from useMutationState are rendered at 60% opacity.
 * Typing indicators appear below the last real message.
 *
 * Date separators are inserted between messages from different calendar days.
 * SONIC_PING messageType messages are rendered as ritual event markers in-line.
 *
 * Extension guide — adding a new interactive message type:
 *   1. Define `interface XxxItem { kind: "xxx"; key: string; ... }`
 *   2. Add to `ListItem` union
 *   3. Create a renderer component `function XxxRow(...)`
 *   4. Add `case "xxx"` to `renderListItem()`
 *   5. Feed source data into `buildItems()` sorted by timestamp
 *
 * Accessibility:
 *   - role="log" + aria-live="polite" on outer container.
 *   - Sender names shown for GROUP conversations (non-own messages only).
 *   - Avatar images carry alt text and title for screen readers.
 */

import type { ResolvedRitualLabels } from "@shared/chat/ritualLabels"
import type { ConversationParticipant, ConversationType, Message } from "@shared/chat/types"
import { useMutationState } from "@tanstack/react-query"
import { useStore } from "@tanstack/react-store"
import type { ReactNode } from "react"
import { useEffect, useMemo, useRef } from "react"
import { VList, type VListHandle } from "virtua"

import { useMessages } from "@/hooks/useMessages"
import { RITUAL_MAP } from "@/lib/rituals"
import { cn } from "@/lib/utils"
import { uiStore } from "@/stores/uiStore"
import type { DateItem, ListItem, MessageItem, PendingItem, TypingItem } from "@/types/messageList"

import { InteractionEvent } from "./InteractionEvent"
import { MessageBubble } from "./MessageBubble"
import { MessageBubbleWrapper } from "./MessageBubbleWrapper"
import { TypingIndicator } from "./TypingIndicator"

// Re-export so consumers can import from a single location if needed
export type { ListItem } from "@/types/messageList"

// ─── Render context ───────────────────────────────────────────────────────────
// Shared data threaded through renderers instead of repeating props everywhere.

interface RenderContext {
    conversationId: string
    currentUserId: string
    conversationType: ConversationType
    /** Returns true for messages that arrived after the view mounted (animate in). */
    isNewMessage: (createdAt: string) => boolean
    typingUsers: string[]
    ritualLabels?: ResolvedRitualLabels
}

// ─── Helpers ──────────────────────────────────────────────────────────────────

function formatDateLabel(isoString: string): string {
    const date = new Date(isoString)
    const now = new Date()
    const toDay = (d: Date) => new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime()

    if (toDay(date) === toDay(now)) return "Today"

    const yesterday = new Date(now)
    yesterday.setDate(now.getDate() - 1)
    if (toDay(date) === toDay(yesterday)) return "Yesterday"

    return date.toLocaleDateString("en-US", {
        month: "long",
        day: "numeric",
        ...(date.getFullYear() !== now.getFullYear() ? { year: "numeric" } : {}),
    })
}

interface PendingMessage {
    content: string
    submittedAt: number
    /** Messages that were already loaded when this one was sent */
    knownIds?: string[]
}

/**
 * Drop pending messages the server has already broadcast. The broadcast arrives
 * before the response, so both would be visible for a moment.
 */
function withoutDelivered(
    pending: PendingMessage[],
    messages: Message[],
    currentUserId: string
): PendingMessage[] {
    const delivered = new Set<string>()
    return pending.filter(({ content, knownIds }) => {
        if (!knownIds) return true
        const match = messages.find(
            (message) =>
                message.sender.id === currentUserId &&
                message.content === content &&
                !knownIds.includes(message.id) &&
                !delivered.has(message.id)
        )
        if (match) delivered.add(match.id)
        return !match
    })
}

// ─── buildItems — pure function, no React ────────────────────────────────────
// Converts raw data sources into a flat, sorted ListItem array for VList.
// Extracting this makes unit testing trivial.

function buildItems(
    messages: Message[],
    pendingMessages: PendingMessage[],
    typingUsers: string[]
): ListItem[] {
    const result: ListItem[] = []
    let lastDateLabel = ""

    // Sort all messages by timestamp
    const sortedMessages = [...messages].sort(
        (a, b) => new Date(a.createdAt).getTime() - new Date(b.createdAt).getTime()
    )

    sortedMessages.forEach((msg, i) => {
        const dateLabel = formatDateLabel(msg.createdAt)

        // Inject a date separator whenever the calendar day changes
        if (dateLabel !== lastDateLabel) {
            result.push({ kind: "date", key: `date-${dateLabel}`, label: dateLabel })
            lastDateLabel = dateLabel
        }

        // Ritual event messages are rendered as event markers, not chat bubbles.
        // They are always standalone (isFirstInSequence + isLastInSequence = true)
        // and do not count as neighbours for adjacent bubble sequence detection.
        if (RITUAL_MAP.has(msg.messageType)) {
            result.push({
                kind: "message",
                key: msg.id,
                message: msg,
                isFirstInSequence: true,
                isLastInSequence: true,
            })
            return
        }

        // Sequence detection: look at adjacent non-ritual message neighbours
        const prevMsg = sortedMessages
            .slice(0, i)
            .reverse()
            .find((m) => !RITUAL_MAP.has(m.messageType))
        const nextMsg = sortedMessages.slice(i + 1).find((m) => !RITUAL_MAP.has(m.messageType))

        result.push({
            kind: "message",
            key: msg.id,
            message: msg,
            isFirstInSequence: !prevMsg || prevMsg.sender.id !== msg.sender.id,
            isLastInSequence: !nextMsg || nextMsg.sender.id !== msg.sender.id,
        })
    })

    // Pending optimistic messages (always own, always last before typing indicator)
    for (const p of pendingMessages) {
        result.push({
            kind: "pending",
            key: `pending-${p.submittedAt}`,
            content: p.content,
            submittedAt: p.submittedAt,
        })
    }

    if (typingUsers.length > 0) {
        result.push({ kind: "typing", key: "typing" })
    }

    return result
}

// ─── Item renderer components ─────────────────────────────────────────────────
// One component per `kind`. Add a new one here when extending ListItem.

function DateSeparatorRow({ item }: { item: DateItem }) {
    return (
        <div className="date-separator" aria-label={item.label}>
            <div className="date-separator__line" aria-hidden="true" />
            <span className="date-separator__label">{item.label}</span>
            <div className="date-separator__line" aria-hidden="true" />
        </div>
    )
}

function PendingMessageRow({
    item,
    ctx,
}: {
    item: PendingItem
    ctx: Pick<RenderContext, "conversationId" | "currentUserId">
}) {
    return (
        <div className="mb-1 w-full">
            <MessageBubble
                message={{
                    id: item.key,
                    conversationId: ctx.conversationId,
                    sender: {
                        id: ctx.currentUserId,
                        name: "",
                        email: "",
                        image: null,
                        isOnline: true,
                    },
                    content: item.content,
                    messageType: "TEXT",
                    imageUrl: null,
                    createdAt: new Date(item.submittedAt).toISOString(),
                    status: "SENT",
                }}
                isOwn={true}
                isPending={true}
            />
        </div>
    )
}

function MessageRow({ item, ctx }: { item: MessageItem; ctx: RenderContext }) {
    const { message: msg, isFirstInSequence, isLastInSequence } = item
    const { currentUserId, conversationType, isNewMessage, ritualLabels } = ctx

    const isOwn = msg.sender.id === currentUserId

    // Ritual messages render as event markers, not chat bubbles.
    // To add a new ritual type: add one entry in RITUAL_DEFINITIONS (@/lib/rituals) — no changes needed here.
    // Prefer resolved ritualLabels from props (DB overrides); fall back to registry defaults.
    const ritualDef = RITUAL_MAP.get(msg.messageType)
    if (ritualDef) {
        const resolvedEntry = ritualLabels?.[msg.messageType]
        const label = isOwn
            ? (resolvedEntry?.labelOwn ?? ritualDef.labelOwn)
            : (resolvedEntry?.labelOther(msg.sender.name ?? "") ??
              ritualDef.labelOther(msg.sender.name ?? ""))
        const Icon = ritualDef.icon
        return (
            <InteractionEvent
                message={msg}
                isOwn={isOwn}
                icon={<Icon size={10} aria-hidden="true" />}
                label={label}
                colorVar={ritualDef.color}
                conversationType={conversationType}
            />
        )
    }

    const isGroupReceived = conversationType === "GROUP" && !isOwn

    return (
        <div className="mb-1 w-full">
            {/* Sender name: only for first message in a group sequence */}
            {isGroupReceived && isFirstInSequence && (
                <span className="text-xs text-muted-foreground mb-0.5 ml-11 block">
                    {msg.sender.name}
                </span>
            )}

            <div className={cn("flex w-full", isGroupReceived ? "flex-row items-end gap-2" : "")}>
                {/* Avatar slot: 32 px reserved for group received messages.
                    Only the last message in a sequence renders the avatar;
                    others render an invisible spacer to keep bubble alignment. */}
                {isGroupReceived && (
                    <div className="w-8 shrink-0">
                        {isLastInSequence ? (
                            <img
                                src={
                                    msg.sender.image ??
                                    `https://api.dicebear.com/7.x/initials/svg?seed=${encodeURIComponent(msg.sender.name ?? "?")}`
                                }
                                alt={msg.sender.name ?? ""}
                                width={32}
                                height={32}
                                className="rounded-full object-cover w-8 h-8"
                                title={msg.sender.name ?? ""}
                            />
                        ) : (
                            <div className="w-8 h-8" aria-hidden="true" />
                        )}
                    </div>
                )}

                <div className={cn("min-w-0", isGroupReceived ? "flex-1" : "w-full")}>
                    <MessageBubbleWrapper
                        message={msg}
                        isOwn={isOwn}
                        shouldAnimate={isNewMessage(msg.createdAt)}
                        conversationId={ctx.conversationId}
                        currentUserId={ctx.currentUserId}
                    />
                </div>
            </div>
        </div>
    )
}

function TypingRow({ ctx }: { item: TypingItem; ctx: Pick<RenderContext, "typingUsers"> }) {
    return <TypingIndicator usernames={ctx.typingUsers} />
}

// ─── renderListItem — single dispatch point ───────────────────────────────────
// Adding a new kind only requires a new `case` here plus the renderer above.

function renderListItem(item: ListItem, ctx: RenderContext): ReactNode {
    switch (item.kind) {
        case "date":
            return <DateSeparatorRow key={item.key} item={item} />
        case "pending":
            return <PendingMessageRow key={item.key} item={item} ctx={ctx} />
        case "message":
            return <MessageRow key={item.key} item={item} ctx={ctx} />
        case "typing":
            return <TypingRow key={item.key} item={item} ctx={ctx} />
    }
}

// ─── MessageList props ────────────────────────────────────────────────────────

interface MessageListProps {
    conversationId: string
    currentUserId: string
    conversationType: ConversationType
    /** Resolved ritual label overrides from the conversation. Falls back to hardcoded defaults. */
    ritualLabels?: ResolvedRitualLabels
    /** Used to show the names of users who are typing */
    participants?: ConversationParticipant[]
}

// ─── MessageList ──────────────────────────────────────────────────────────────

export function MessageList({
    conversationId,
    currentUserId,
    conversationType,
    ritualLabels,
    participants,
}: MessageListProps) {
    const { messages, fetchNextPage, hasNextPage, isFetchingNextPage } = useMessages(conversationId)
    const typingUserIds = useStore(uiStore, (s) => s.typingMap[conversationId])
    const typingUsers = useMemo(
        () =>
            (typingUserIds ?? []).map(
                (id) => participants?.find((p) => p.user.id === id)?.user.name ?? "Someone"
            ),
        [typingUserIds, participants]
    )

    // Optimistic pending messages from useMutationState.
    // submittedAt provides stable keys even when earlier items resolve.
    const pendingMessages = useMutationState({
        filters: {
            mutationKey: ["sendMessage", conversationId],
            status: "pending",
        },
        select: (mutation) => {
            // variables may be a plain string (sendMutation) or
            // { content, replyToMessageId } (replyMutation) — always extract content.
            const vars = mutation.state.variables
            const content =
                typeof vars === "string" ? vars : ((vars as { content: string }).content ?? "")
            const context = mutation.state.context as Pick<PendingMessage, "knownIds"> | undefined
            return {
                content,
                submittedAt: mutation.state.submittedAt,
                knownIds: context?.knownIds,
            }
        },
    })

    // Track when this conversation was opened. Messages created BEFORE this
    // timestamp are "historical" and skip the entrance animation. Messages
    // arriving via socket or after a send-invalidate are "new" and do animate.
    // Reset when the conversationId changes (i.e. user switches conversations).
    const mountTimeRef = useRef<number>(Date.now())
    useEffect(() => {
        mountTimeRef.current = Date.now()
    }, [conversationId])

    // Two-second grace window covers clock drift and the round-trip time of
    // the first invalidate-refetch after sending a message.
    const ANIMATION_WINDOW_MS = 2_000
    const isNewMessage = useMemo(
        () =>
            (createdAt: string): boolean =>
                new Date(createdAt).getTime() >= mountTimeRef.current - ANIMATION_WINDOW_MS,
        // eslint-disable-next-line react-hooks/exhaustive-deps
        [conversationId]
    )

    const listRef = useRef<VListHandle>(null)
    const topSentinelRef = useRef<HTMLDivElement>(null)

    // Auto-scroll to bottom when new messages arrive.
    // requestAnimationFrame defers the call until after VList has measured item
    // heights in its first layout pass, preventing newest message from
    // landing in the middle of the viewport on initial conversation load.
    useEffect(() => {
        if (messages.length === 0) return
        const raf = requestAnimationFrame(() => {
            // items.length accounts for date separators; +1 clears the top sentinel.
            // An out-of-bounds index scrolls virtua to the very last item safely.
            listRef.current?.scrollToIndex(items.length + 1, { smooth: false })
        })
        return () => cancelAnimationFrame(raf)
    }, [messages.length]) // eslint-disable-line react-hooks/exhaustive-deps

    // Reveal typing indicator when it appears.
    // Kept separate from the messages effect so it can animate smoothly
    // without clobbering the hard-scroll used for new messages.
    useEffect(() => {
        if (typingUsers.length === 0) return
        const raf = requestAnimationFrame(() => {
            listRef.current?.scrollToIndex(items.length + 1, { smooth: true })
        })
        return () => cancelAnimationFrame(raf)
    }, [typingUsers.length]) // eslint-disable-line react-hooks/exhaustive-deps

    // IntersectionObserver at top sentinel to load older messages on scroll up
    useEffect(() => {
        const observer = new IntersectionObserver(
            ([entry]) => {
                if (entry?.isIntersecting && hasNextPage && !isFetchingNextPage) {
                    void fetchNextPage()
                }
            },
            { threshold: 0.1 }
        )
        const sentinel = topSentinelRef.current
        if (sentinel) observer.observe(sentinel)
        return () => observer.disconnect()
    }, [hasNextPage, isFetchingNextPage, fetchNextPage])

    const items = useMemo(
        () =>
            buildItems(
                messages,
                withoutDelivered(pendingMessages, messages, currentUserId),
                typingUsers
            ),
        [messages, pendingMessages, typingUsers, currentUserId]
    )

    // Listen for "message:scrollTo" custom events dispatched by:
    //   - PinnedMessageBanner (when user taps the pinned banner)
    //   - ReplyQuoteBlock (when user taps a reply quote)
    // Same dispatch pattern as "ritual:incoming" in ChatRoomOverlays.
    useEffect(() => {
        const handler = (e: Event) => {
            const { messageId } = (e as CustomEvent<{ messageId: string }>).detail
            const idx = items.findIndex(
                (item) => item.kind === "message" && item.message.id === messageId
            )
            if (idx >= 0) {
                // Child 0 = topSentinel, child 1 = optional spinner, then items.
                // Offset by 1 always, +1 more when the "loading older messages" spinner is visible.
                const vListIndex = idx + 1 + (isFetchingNextPage ? 1 : 0)
                listRef.current?.scrollToIndex(vListIndex, { smooth: true })
            }
        }
        window.addEventListener("message:scrollTo", handler)
        return () => window.removeEventListener("message:scrollTo", handler)
    }, [items, isFetchingNextPage])

    const ctx: RenderContext = useMemo(
        () => ({
            conversationId,
            currentUserId,
            conversationType,
            isNewMessage,
            typingUsers,
            ritualLabels,
        }),
        [conversationId, currentUserId, conversationType, isNewMessage, typingUsers, ritualLabels]
    )

    return (
        <div
            role="log"
            aria-live="polite"
            aria-label="Message history"
            className="flex flex-col flex-1 min-h-0"
        >
            <VList
                ref={listRef}
                className="flex-1"
                style={{ padding: "0.5rem 1rem 2rem", overscrollBehavior: "contain" }}
            >
                {/* Top sentinel — triggers loading older messages when visible */}
                <div ref={topSentinelRef} style={{ height: 1 }} aria-hidden="true" />

                {/* Loading older messages spinner */}
                {isFetchingNextPage && (
                    <div className="flex justify-center py-2" aria-label="Loading older messages…">
                        <div className="loading-dots" aria-hidden="true" />
                    </div>
                )}

                {items.map((item) => renderListItem(item, ctx))}
            </VList>
        </div>
    )
}
