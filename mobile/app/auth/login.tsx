import { useLocalSearchParams } from "expo-router"
import { useRef, useState } from "react"
import { ActivityIndicator, Pressable, Text, View } from "react-native"
import { SafeAreaView } from "react-native-safe-area-context"

import { GithubIcon, GoogleIcon } from "@/components/auth/providerIcons"
import { authClient } from "@/lib/auth"

const PROVIDERS = [
    { id: "google", name: "Google", Icon: GoogleIcon },
    { id: "github", name: "GitHub", Icon: GithubIcon },
] as const

type Provider = (typeof PROVIDERS)[number]

const NETWORK_ERROR = "Can't reach Ping. Check your connection and try again."
const UNFINISHED_ERROR = "Sign-in didn't finish. Please try again."

/** Returns the message to show, or null. Closing the browser is not an error. */
async function signIn(provider: Provider): Promise<string | null> {
    try {
        const { error } = await authClient.signIn.social({
            provider: provider.id,
            callbackURL: "/auth/callback",
        })
        if (!error) return null
        return error.status
            ? `Couldn't sign in with ${provider.name}. Please try again.`
            : NETWORK_ERROR
    } catch {
        return NETWORK_ERROR
    }
}

export default function LoginScreen() {
    const { failed } = useLocalSearchParams<{ failed?: string }>()
    const [error, setError] = useState(failed ? UNFINISHED_ERROR : null)
    const [pendingId, setPendingId] = useState<Provider["id"] | null>(null)
    // Two taps can arrive before the disabled state is on screen
    const isBusyRef = useRef(false)

    const handlePress = async (provider: Provider) => {
        if (isBusyRef.current) return
        isBusyRef.current = true
        setPendingId(provider.id)
        setError(null)
        setError(await signIn(provider))
        setPendingId(null)
        isBusyRef.current = false
    }

    return (
        <SafeAreaView className="flex-1 bg-background">
            <View className="w-full max-w-md flex-1 justify-center gap-10 self-center p-6">
                <View className="gap-2">
                    <Text
                        accessibilityRole="header"
                        className="text-center text-5xl font-bold text-foreground"
                    >
                        Ping
                    </Text>
                    <Text className="text-center text-lg text-foreground">
                        Sign in to start chatting
                    </Text>
                </View>

                <View className="gap-3">
                    {error ? (
                        <Text
                            accessibilityRole="alert"
                            accessibilityLiveRegion="polite"
                            className="rounded-xl border border-destructive bg-card p-4 text-center text-base text-foreground"
                        >
                            {error}
                        </Text>
                    ) : null}
                    {PROVIDERS.map((provider) => {
                        const isPending = pendingId === provider.id
                        const isDisabled = pendingId !== null
                        return (
                            <Pressable
                                key={provider.id}
                                accessibilityRole="button"
                                accessibilityLabel={`Continue with ${provider.name}`}
                                accessibilityState={{
                                    disabled: isDisabled,
                                    busy: isPending,
                                }}
                                disabled={isDisabled}
                                onPress={() => void handlePress(provider)}
                                className={`min-h-14 flex-row items-center justify-center gap-3 rounded-2xl border border-border bg-card px-5 active:opacity-80 ${isDisabled && !isPending ? "opacity-50" : ""}`}
                            >
                                {isPending ? (
                                    <ActivityIndicator />
                                ) : (
                                    <provider.Icon />
                                )}
                                <Text className="text-base font-semibold text-foreground">
                                    Continue with {provider.name}
                                </Text>
                            </Pressable>
                        )
                    })}
                </View>
            </View>
        </SafeAreaView>
    )
}
