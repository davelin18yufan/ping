import type { Conversation } from "@shared/chat/types"

/** Name, picture and presence to show for a conversation */
export function describeConversation(
    { type, name, participants }: Conversation,
    currentUserId: string
) {
    if (type === "GROUP") {
        return { name: name ?? "Group", image: null, isOnline: false }
    }
    const other = participants.find(({ user }) => user.id !== currentUserId)
    return {
        name: other?.user.name ?? "Unknown",
        image: other?.user.image ?? null,
        isOnline: other?.user.isOnline ?? false,
    }
}
