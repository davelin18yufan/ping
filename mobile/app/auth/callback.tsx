/**
 * Target of the link that ends a sign-in. The auth client reads the session
 * from the browser itself, so this screen only decides where to go. Anyone can
 * open this link: never sign in with, or show, what it contains.
 */

import { Redirect, useLocalSearchParams } from "expo-router"

import { authClient } from "@/lib/auth"

export default function AuthCallbackScreen() {
    const { error } = useLocalSearchParams<{ error?: string }>()
    const isSignedIn = !!authClient.useSession().data

    // Only one of the two exists at a time, see the guards in the root layout
    if (isSignedIn) return <Redirect href="/" />
    return <Redirect href={error ? "/auth/login?failed=1" : "/auth/login"} />
}
