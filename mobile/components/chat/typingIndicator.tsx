import type { ConversationParticipant } from "@shared/chat/types"
import { useStore } from "@tanstack/react-store"
import { Text } from "react-native"

import { chatStore } from "@/stores/chatStore"

interface TypingIndicatorProps {
    conversationId: string
    participants: ConversationParticipant[]
}

export function TypingIndicator({
    conversationId,
    participants,
}: TypingIndicatorProps) {
    const userIds = useStore(
        chatStore,
        (state) => state.typingUsers[conversationId]
    )
    const names = participants
        .filter(({ user }) => userIds?.includes(user.id))
        .map(({ user }) => user.name)
    if (names.length === 0) return null

    return (
        <Text
            numberOfLines={1}
            className="px-5 py-1 text-sm italic text-foreground"
        >
            {names.length === 1
                ? `${names[0]} is typing…`
                : names.length === 2
                  ? `${names[0]} and ${names[1]} are typing…`
                  : "Several people are typing…"}
        </Text>
    )
}
