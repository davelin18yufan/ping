import { formatMessageTime, getMessagePreview } from "@shared/chat/format"
import type { ResolvedRitualLabels } from "@shared/chat/ritualLabels"
import type { Message } from "@shared/chat/types"
import * as Haptics from "expo-haptics"
import { memo, useMemo, useRef } from "react"
import {
    Pressable,
    Text,
    View,
    type AccessibilityActionEvent,
} from "react-native"
import { Gesture, GestureDetector } from "react-native-gesture-handler"
import Animated, {
    FadeInDown,
    ReduceMotion,
    useAnimatedStyle,
    useSharedValue,
    withSpring,
} from "react-native-reanimated"
import { scheduleOnRN } from "react-native-worklets"

import { retryMessage } from "@/lib/messages"
import type { OutgoingMessage } from "@/stores/chatStore"

import { ReplyQuote } from "./replyQuote"

// NativeWind does not style Animated.View, so classes go on a View inside it
const ENTERING = FadeInDown.duration(200).reduceMotion(ReduceMotion.System)
const STATUS_LABELS = { SENT: "Sent", DELIVERED: "Delivered", READ: "Read" }
/** Farther than this to the right starts a reply */
const REPLY_DISTANCE = 60
/** More than this up or down is a scroll */
const SCROLL_SLOP = 30
const MAX_PULL = 80
const ACTIONS = [{ name: "longpress", label: "Show actions" }]
const SPRING_BACK = { reduceMotion: ReduceMotion.System }

interface MessageRowProps {
    message: Message
    isOwn: boolean
    currentUserId: string
    /** Name above the bubble, for others in a group */
    senderName: string | null
    ritualLabels: ResolvedRitualLabels
    /** Set until the server has confirmed the message */
    outgoing?: OutgoingMessage
    /** The message appeared while the conversation was open */
    isNew: boolean
    /** With the bubble, so focus can go back to it */
    onOpenActions: (message: Message, bubble: View | null) => void
    onReply: (message: Message) => void
}

export const MessageRow = memo(function MessageRow({
    message,
    isOwn,
    currentUserId,
    senderName,
    ritualLabels,
    outgoing,
    isNew,
    onOpenActions,
    onReply,
}: MessageRowProps) {
    const { sender, messageType, content, deletedAt, replyTo } = message
    const entering = isNew ? ENTERING : undefined
    const bubbleRef = useRef<View>(null)
    const pull = useSharedValue(0)
    const pullStyle = useAnimatedStyle(() => ({
        transform: [{ translateX: pull.value }],
    }))

    // Only the server's messages can be acted on; a failed one can be retried
    const canAct = !outgoing
    const canReply = canAct && !deletedAt

    const swipe = useMemo(() => {
        const startReply = () => {
            void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light)
            onReply(message)
        }
        return Gesture.Pan()
            .withTestId(`swipe-reply-${message.id}`)
            .enabled(canReply)
            .activeOffsetX(12)
            .failOffsetY([-SCROLL_SLOP, SCROLL_SLOP])
            .onUpdate(({ translationX }) => {
                pull.value = Math.min(Math.max(translationX, 0), MAX_PULL)
            })
            .onEnd(({ translationX, translationY }) => {
                if (
                    canReply &&
                    translationX > REPLY_DISTANCE &&
                    Math.abs(translationY) <= SCROLL_SLOP
                ) {
                    scheduleOnRN(startReply)
                }
                // Without the spring when the system asks for less motion
                pull.value = withSpring(0, SPRING_BACK)
            })
    }, [canReply, message, onReply, pull])

    const openActions = () => {
        if (canAct) onOpenActions(message, bubbleRef.current)
    }
    const handleAction = ({ nativeEvent }: AccessibilityActionEvent) => {
        if (nativeEvent.actionName === "longpress") openActions()
    }
    const actionProps = canAct
        ? {
              accessibilityActions: ACTIONS,
              onAccessibilityAction: handleAction,
              onLongPress: openActions,
          }
        : {}

    const ritual = deletedAt ? undefined : ritualLabels[messageType]
    if (ritual) {
        const label = isOwn ? ritual.labelOwn : ritual.labelOther(sender.name)
        return (
            <GestureDetector gesture={swipe}>
                <View collapsable={false}>
                    <Animated.View entering={entering} style={pullStyle}>
                        <Pressable
                            ref={bubbleRef}
                            accessibilityLabel={`${isOwn ? "You" : sender.name}: ${label}`}
                            {...actionProps}
                            className="self-center px-5 py-2"
                        >
                            <Text className="text-center text-sm font-medium text-foreground">
                                {label}
                            </Text>
                        </Pressable>
                    </Animated.View>
                </View>
            </GestureDetector>
        )
    }

    const isText = messageType === "TEXT" && !deletedAt
    const text =
        isText && content
            ? content
            : getMessagePreview(message, { currentUserId: "", isGroup: false })
    const time = formatMessageTime(message.createdAt)
    const status = !isOwn
        ? null
        : outgoing?.isFailed
          ? "Not sent. Tap to retry"
          : outgoing
            ? "Sending…"
            : STATUS_LABELS[message.status]
    const footer = [time, status].filter(Boolean).join(" · ")

    const bubbleClasses = `max-w-[80%] gap-1 rounded-2xl border px-4 py-2 ${
        isOwn
            ? `self-end bg-card ${outgoing?.isFailed ? "border-destructive" : "border-primary"}`
            : "self-start border-border bg-secondary"
    }`
    const bubble = (
        <>
            {replyTo && !deletedAt ? (
                <ReplyQuote replyTo={replyTo} currentUserId={currentUserId} />
            ) : null}
            <Text
                testID="message-text"
                className={`text-base text-foreground ${isText ? "" : "italic"}`}
            >
                {text}
            </Text>
            <Text className="text-xs text-foreground">{footer}</Text>
        </>
    )

    return (
        <GestureDetector gesture={swipe}>
            <View collapsable={false}>
                <Animated.View entering={entering} style={pullStyle}>
                    <View className="gap-1 px-4 py-1">
                        {senderName ? (
                            <Text className="px-2 text-xs font-semibold text-foreground">
                                {senderName}
                            </Text>
                        ) : null}
                        {outgoing?.isFailed ? (
                            <Pressable
                                accessibilityRole="button"
                                accessibilityLabel={`Not sent: ${text}. Retry`}
                                onPress={() => retryMessage(outgoing)}
                                className={`${bubbleClasses} min-h-11`}
                            >
                                {bubble}
                            </Pressable>
                        ) : (
                            <Pressable
                                ref={bubbleRef}
                                accessibilityLabel={`${isOwn ? "You" : sender.name}: ${text}, ${footer}`}
                                {...actionProps}
                                className={bubbleClasses}
                            >
                                {bubble}
                            </Pressable>
                        )}
                    </View>
                </Animated.View>
            </View>
        </GestureDetector>
    )
})
