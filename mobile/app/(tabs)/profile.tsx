import { useState } from "react"
import { Text, View } from "react-native"
import { SafeAreaView } from "react-native-safe-area-context"

import { Button } from "@/components/ui/button"
import { authClient } from "@/lib/auth"
import { signOut } from "@/lib/session"

export default function ProfileScreen() {
    const user = authClient.useSession().data?.user
    const [isSigningOut, setIsSigningOut] = useState(false)

    const handleSignOut = async () => {
        setIsSigningOut(true)
        await signOut()
    }

    return (
        <SafeAreaView edges={["top"]} className="flex-1 bg-background">
            <Text
                accessibilityRole="header"
                className="px-5 pb-3 pt-4 text-3xl font-bold text-foreground"
            >
                Profile
            </Text>
            <View className="gap-6 p-5">
                <View className="rounded-2xl bg-card p-5">
                    <Text className="text-xl font-semibold text-foreground">
                        {user?.name}
                    </Text>
                    <Text className="text-base text-foreground">
                        {user?.email}
                    </Text>
                </View>
                <Button
                    variant="outline"
                    size="lg"
                    loading={isSigningOut}
                    onPress={handleSignOut}
                >
                    Sign out
                </Button>
            </View>
        </SafeAreaView>
    )
}
