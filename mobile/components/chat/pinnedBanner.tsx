import { findPinnedMessage } from "@shared/chat/cache"
import { getReplyPreview } from "@shared/chat/format"
import type { Conversation, Message } from "@shared/chat/types"
import Pin from "lucide-react-native/icons/pin"
import X from "lucide-react-native/icons/x"
import { Pressable, Text, View } from "react-native"

import { useTokenColor } from "@/lib/theme"

/** The conversation's pin, under the header */
export function PinnedBanner({
    conversation,
    messages,
    onUnpin,
}: {
    conversation: Conversation
    messages: Message[]
    onUnpin: (messageId: string) => void
}) {
    const foreground = useTokenColor("foreground")
    const primary = useTokenColor("primary")
    const pin = findPinnedMessage(messages, conversation)
    if (!pin) return null
    const preview = getReplyPreview(pin)

    return (
        <View
            testID="pinned-banner"
            className="flex-row items-center gap-3 border-b border-border bg-card pl-4"
        >
            <Pin color={primary} size={16} />
            <View
                accessible
                accessibilityLabel={`Pinned: ${preview}`}
                className="flex-1 py-2"
            >
                <Text className="text-xs font-semibold text-foreground">
                    Pinned
                </Text>
                <Text numberOfLines={1} className="text-sm text-foreground">
                    {preview}
                </Text>
            </View>
            <Pressable
                accessibilityRole="button"
                accessibilityLabel="Unpin message"
                onPress={() => onUnpin(pin.id)}
                className="h-11 w-11 items-center justify-center active:opacity-70"
            >
                <X color={foreground} size={18} />
            </Pressable>
        </View>
    )
}
