import { ThemeProvider } from "@react-navigation/native"
import { QueryClientProvider } from "@tanstack/react-query"
import { Stack } from "expo-router"
import * as SplashScreen from "expo-splash-screen"
import { StatusBar } from "expo-status-bar"
import { GestureHandlerRootView } from "react-native-gesture-handler"
import { useEffect, useState } from "react"
import "react-native-reanimated"

import "./global.css"

import { useRealtime } from "@/hooks/useRealtime"
import { authClient } from "@/lib/auth"
import { queryClient } from "@/lib/session"
import { useNavigationTheme } from "@/lib/theme"

// GestureHandlerRootView is not a NativeWind component
const ROOT_STYLE = { flex: 1 }

// So that a link to a conversation has the list to go back to
export const unstable_settings = { anchor: "(tabs)" }

void SplashScreen.preventAutoHideAsync()

export default function RootLayout() {
    const theme = useNavigationTheme()
    const { data: session, isPending } = authClient.useSession()
    const userId = session?.user.id

    // isPending turns true again on every later check while signed out
    const [isReady, setIsReady] = useState(false)
    if (!isReady && (userId || !isPending)) setIsReady(true)

    useEffect(() => {
        if (isReady) void SplashScreen.hideAsync()
    }, [isReady])

    useRealtime(userId)

    if (!isReady) return null

    return (
        <GestureHandlerRootView style={ROOT_STYLE}>
            <QueryClientProvider client={queryClient}>
                <ThemeProvider value={theme}>
                    <Stack screenOptions={{ headerShown: false }}>
                        <Stack.Protected guard={!!userId}>
                            <Stack.Screen name="(tabs)" />
                            <Stack.Screen
                                name="chats/[id]"
                                options={{
                                    headerShown: true,
                                    headerBackButtonDisplayMode: "minimal",
                                }}
                            />
                        </Stack.Protected>
                        <Stack.Protected guard={!userId}>
                            <Stack.Screen name="auth/login" />
                        </Stack.Protected>
                        <Stack.Screen name="auth/callback" />
                    </Stack>
                    <StatusBar style="auto" />
                </ThemeProvider>
            </QueryClientProvider>
        </GestureHandlerRootView>
    )
}
