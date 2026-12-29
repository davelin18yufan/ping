import { sortConversations } from "@shared/chat/cache"
import { useQuery } from "@tanstack/react-query"
import { useState } from "react"
import {
    ActivityIndicator,
    FlatList,
    RefreshControl,
    Text,
    View,
} from "react-native"
import { SafeAreaView } from "react-native-safe-area-context"

import { ConnectionBanner } from "@/components/chat/connectionBanner"
import { ConversationRow } from "@/components/chat/conversationRow"
import { Button } from "@/components/ui/button"
import { conversationsQueryOptions } from "@/graphql/conversations"
import { authClient } from "@/lib/auth"

export default function ChatsScreen() {
    const currentUserId = authClient.useSession().data?.user.id ?? ""
    const { data, isError, refetch } = useQuery({
        ...conversationsQueryOptions,
        select: sortConversations,
    })
    // Only for pulling down, not for updates in the background
    const [isRefreshing, setIsRefreshing] = useState(false)

    const handleRefresh = async () => {
        setIsRefreshing(true)
        await refetch()
        setIsRefreshing(false)
    }

    return (
        <SafeAreaView edges={["top"]} className="flex-1 bg-background">
            <Text
                accessibilityRole="header"
                className="px-5 pb-3 pt-4 text-3xl font-bold text-foreground"
            >
                Chats
            </Text>
            <ConnectionBanner />
            {data ? (
                <FlatList
                    testID="conversation-list"
                    data={data}
                    keyExtractor={(conversation) => conversation.id}
                    renderItem={({ item }) => (
                        <ConversationRow
                            conversation={item}
                            currentUserId={currentUserId}
                        />
                    )}
                    refreshControl={
                        <RefreshControl
                            refreshing={isRefreshing}
                            onRefresh={handleRefresh}
                        />
                    }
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
