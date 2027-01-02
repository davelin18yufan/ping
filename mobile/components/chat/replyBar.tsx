import { getReplyPreview } from "@shared/chat/format"
import type { Message } from "@shared/chat/types"
import { useStore } from "@tanstack/react-store"
import X from "lucide-react-native/icons/x"
import { Pressable, Text, View } from "react-native"

import { useTokenColor } from "@/lib/theme"
import { chatStore, setReplyingTo } from "@/stores/chatStore"

/** Above the composer while replying */
export function ReplyBar({
    conversationId,
    messages,
}: {
    conversationId: string
    messages: Message[]
}) {
    const foreground = useTokenColor("foreground")
    const target = useStore(
        chatStore,
        (state) => state.replyingTo[conversationId]
    )
    if (!target) return null
    // The loaded copy, so a retraction meanwhile shows
    const quoted = messages.find(({ id }) => id === target.id) ?? target

    return (
        <View
            testID="reply-bar"
            className="flex-row items-center gap-2 border-t border-border bg-card pl-4"
        >
            <View className="flex-1 gap-0.5 border-l-2 border-primary py-2 pl-2">
                <Text className="text-xs font-semibold text-foreground">
                    {`Replying to ${quoted.sender.name}`}
                </Text>
                <Text numberOfLines={1} className="text-sm text-foreground">
                    {getReplyPreview(quoted)}
                </Text>
            </View>
            <Pressable
                accessibilityRole="button"
                accessibilityLabel="Cancel reply"
                onPress={() => setReplyingTo(conversationId, undefined)}
                className="h-11 w-11 items-center justify-center active:opacity-70"
            >
                <X color={foreground} size={18} />
            </Pressable>
        </View>
    )
}
