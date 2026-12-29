/**
 * Better Auth client. It keeps the session in SecureStore and is the only place
 * that stores it.
 */

import { expoClient } from "@better-auth/expo/client"
import { createAuthClient } from "better-auth/react"
import * as SecureStore from "expo-secure-store"
import { Platform } from "react-native"

import { APP_SCHEME, AUTH_URL } from "./config"

export const authClient = createAuthClient({
    baseURL: AUTH_URL,
    plugins: [
        expoClient({
            scheme: APP_SCHEME,
            storagePrefix: "ping",
            storage: SecureStore,
        }),
    ],
})

/**
 * How requests outside Better Auth send the session. Browsers send the cookie
 * themselves and do not allow setting it.
 */
export async function getSessionAuth(): Promise<{
    headers?: { Cookie: string }
    credentials: "include" | "omit"
}> {
    if (Platform.OS === "web") return { credentials: "include" }

    const cookie = await authClient.getCookie()
    return {
        headers: cookie ? { Cookie: cookie } : undefined,
        credentials: "omit",
    }
}
