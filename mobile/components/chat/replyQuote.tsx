import { getReplyPreview } from "@shared/chat/format"
import type { MessageReplyTo } from "@shared/chat/types"
import { Text, View } from "react-native"

/** The quoted message above a reply. Same colours as the web. */
export function ReplyQuote({
    replyTo,
    currentUserId,
}: {
    replyTo: MessageReplyTo
    currentUserId: string
}) {
    const isOwnQuoted = replyTo.sender.id === currentUserId
    return (
        <View
            testID="reply-quote"
            className={`gap-0.5 border-l-2 pl-2 ${
                isOwnQuoted ? "border-muted-foreground" : "border-primary"
            }`}
        >
            <Text className="text-xs font-semibold text-foreground">
                {replyTo.sender.name ?? "Unknown"}
            </Text>
            <Text numberOfLines={1} className="text-sm text-foreground">
                {getReplyPreview(replyTo)}
            </Text>
        </View>
    )
}
