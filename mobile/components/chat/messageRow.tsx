import { formatMessageTime, getMessagePreview } from "@shared/chat/format"
import type { ResolvedRitualLabels } from "@shared/chat/ritualLabels"
import type { Message } from "@shared/chat/types"
import { memo } from "react"
import { Pressable, Text, View } from "react-native"
import Animated, { FadeInDown, ReduceMotion } from "react-native-reanimated"

import { retryMessage } from "@/lib/messages"
import type { OutgoingMessage } from "@/stores/chatStore"

// NativeWind does not style Animated.View, so classes go on a View inside it
const ENTERING = FadeInDown.duration(200).reduceMotion(ReduceMotion.System)
const STATUS_LABELS = { SENT: "Sent", DELIVERED: "Delivered", READ: "Read" }

interface MessageRowProps {
    message: Message
    isOwn: boolean
    /** Name above the bubble, for others in a group */
    senderName: string | null
    ritualLabels: ResolvedRitualLabels
    /** Set until the server has confirmed the message */
    outgoing?: OutgoingMessage
    /** The message appeared while the conversation was open */
    isNew: boolean
}

export const MessageRow = memo(function MessageRow({
    message,
    isOwn,
    senderName,
    ritualLabels,
    outgoing,
    isNew,
}: MessageRowProps) {
    const { sender, messageType, content, deletedAt } = message
    const entering = isNew ? ENTERING : undefined

    const ritual = deletedAt ? undefined : ritualLabels[messageType]
    if (ritual) {
        return (
            <Animated.View entering={entering}>
                <View className="self-center px-5 py-2">
                    <Text className="text-center text-sm font-medium text-foreground">
                        {isOwn
                            ? ritual.labelOwn
                            : ritual.labelOther(sender.name)}
                    </Text>
                </View>
            </Animated.View>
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

    const bubbleClasses = `max-w-[80%] rounded-2xl border px-4 py-2 ${
        isOwn
            ? `self-end bg-card ${outgoing?.isFailed ? "border-destructive" : "border-primary"}`
            : "self-start border-border bg-secondary"
    }`
    const bubble = (
        <>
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
        <Animated.View entering={entering}>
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
                    <View
                        accessible
                        accessibilityLabel={`${isOwn ? "You" : sender.name}: ${text}, ${footer}`}
                        className={bubbleClasses}
                    >
                        {bubble}
                    </View>
                )}
            </View>
        </Animated.View>
    )
})
