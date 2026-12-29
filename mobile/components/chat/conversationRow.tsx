import { formatConversationTime, getMessagePreview } from "@shared/chat/format"
import type { Conversation } from "@shared/chat/types"
import { useTheme } from "@react-navigation/native"
import { useRouter } from "expo-router"
import Pin from "lucide-react-native/icons/pin"
import { memo } from "react"
import { Pressable, Text, View } from "react-native"

import { Avatar } from "@/components/ui/avatar"
import { describeConversation } from "@/lib/conversation"

interface ConversationRowProps {
    conversation: Conversation
    currentUserId: string
}

export const ConversationRow = memo(function ConversationRow({
    conversation,
    currentUserId,
}: ConversationRowProps) {
    const router = useRouter()
    const { colors } = useTheme()
    const { id, lastMessage, unreadCount, pinnedAt } = conversation
    const { name, image, isOnline } = describeConversation(
        conversation,
        currentUserId
    )
    const preview = getMessagePreview(lastMessage, {
        currentUserId,
        isGroup: conversation.type === "GROUP",
    })
    const time = lastMessage
        ? formatConversationTime(lastMessage.createdAt)
        : ""
    const label = [
        name,
        preview,
        time,
        pinnedAt ? "pinned" : "",
        isOnline ? "online" : "",
        unreadCount > 0 ? `${unreadCount} unread` : "",
    ]

    return (
        <Pressable
            testID="conversation-row"
            accessibilityRole="button"
            accessibilityLabel={label.filter(Boolean).join(", ")}
            onPress={() =>
                router.push({ pathname: "/chats/[id]", params: { id } })
            }
            className="min-h-16 flex-row items-center gap-3 px-5 py-3 active:bg-secondary"
        >
            <Avatar
                src={image ?? undefined}
                alt={name}
                size="lg"
                showOnlineStatus={isOnline}
                onlineStatus="online"
            />
            <View className="flex-1 gap-1">
                <View className="flex-row items-center gap-2">
                    <Text
                        numberOfLines={1}
                        className="flex-1 text-base font-semibold text-foreground"
                    >
                        {name}
                    </Text>
                    {pinnedAt ? <Pin color={colors.text} size={14} /> : null}
                    <Text className="text-xs text-foreground">{time}</Text>
                </View>
                <View className="flex-row items-center gap-2">
                    <Text
                        numberOfLines={1}
                        className={`flex-1 text-sm text-foreground ${unreadCount > 0 ? "font-semibold" : ""}`}
                    >
                        {preview}
                    </Text>
                    {unreadCount > 0 ? (
                        <View className="min-w-6 items-center rounded-full bg-foreground px-2 py-0.5">
                            <Text className="text-xs font-bold text-background">
                                {unreadCount > 99 ? "99+" : unreadCount}
                            </Text>
                        </View>
                    ) : null}
                </View>
            </View>
        </Pressable>
    )
})
