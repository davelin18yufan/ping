import { getMessagePreview } from "@shared/chat/format"
import type { Conversation } from "@shared/chat/types"
import { useQuery } from "@tanstack/react-query"
import { ActivityIndicator, FlatList, Text, View } from "react-native"
import { SafeAreaView } from "react-native-safe-area-context"

import { Button } from "@/components/ui/button"
import { conversationsQueryOptions } from "@/graphql/conversations"
import { authClient } from "@/lib/auth"

export default function ChatsScreen() {
    const currentUserId = authClient.useSession().data?.user.id ?? ""
    const { data, isError, refetch } = useQuery(conversationsQueryOptions)

    return (
        <SafeAreaView edges={["top"]} className="flex-1 bg-background">
            <Text
                accessibilityRole="header"
                className="px-5 pb-3 pt-4 text-3xl font-bold text-foreground"
            >
                Chats
            </Text>
            {data ? (
                <FlatList
                    data={data}
                    keyExtractor={(conversation) => conversation.id}
                    renderItem={({ item }) => (
                        <ConversationRow
                            conversation={item}
                            currentUserId={currentUserId}
                        />
                    )}
                    ListEmptyComponent={
                        <Text className="p-8 text-center text-base text-foreground">
                            No conversations yet
                        </Text>
                    }
                />
            ) : isError ? (
                <View className="items-center gap-4 p-8">
                    <Text
                        accessibilityRole="alert"
                        className="text-center text-base text-foreground"
                    >
                        Your conversations didn&apos;t load.
                    </Text>
                    <Button
                        variant="outline"
                        size="lg"
                        onPress={() => void refetch()}
                    >
                        Try again
                    </Button>
                </View>
            ) : (
                <ActivityIndicator
                    accessibilityLabel="Loading conversations"
                    className="p-8"
                />
            )}
        </SafeAreaView>
    )
}

function ConversationRow({
    conversation,
    currentUserId,
}: {
    conversation: Conversation
    currentUserId: string
}) {
    const isGroup = conversation.type === "GROUP"
    const other = conversation.participants.find(
        ({ user }) => user.id !== currentUserId
    )
    const name = isGroup ? conversation.name : other?.user.name

    return (
        <View className="border-b border-border px-5 py-3">
            <Text
                numberOfLines={1}
                className="text-base font-semibold text-foreground"
            >
                {name ?? (isGroup ? "Group" : "Unknown")}
            </Text>
            <Text numberOfLines={1} className="text-sm text-foreground">
                {getMessagePreview(conversation.lastMessage, {
                    currentUserId,
                    isGroup,
                })}
            </Text>
        </View>
    )
}
