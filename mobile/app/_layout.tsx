import { ThemeProvider } from "@react-navigation/native"
import { QueryClientProvider } from "@tanstack/react-query"
import { Stack } from "expo-router"
import * as SplashScreen from "expo-splash-screen"
import { StatusBar } from "expo-status-bar"
import { useEffect, useState } from "react"
import "react-native-reanimated"

import "./global.css"

import { authClient } from "@/lib/auth"
import { clearSession, queryClient } from "@/lib/session"
import { connectSocket, disconnectSocket } from "@/lib/socket"
import { useNavigationTheme } from "@/lib/theme"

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

    useEffect(() => {
        if (!userId) return
        void connectSocket(() => void clearSession())
        return disconnectSocket
    }, [userId])

    if (!isReady) return null

    return (
        <QueryClientProvider client={queryClient}>
            <ThemeProvider value={theme}>
                <Stack screenOptions={{ headerShown: false }}>
                    <Stack.Protected guard={!!userId}>
                        <Stack.Screen name="(tabs)" />
                    </Stack.Protected>
                    <Stack.Protected guard={!userId}>
                        <Stack.Screen name="auth/login" />
                    </Stack.Protected>
                    <Stack.Screen name="auth/callback" />
                </Stack>
                <StatusBar style="auto" />
            </ThemeProvider>
        </QueryClientProvider>
    )
}
