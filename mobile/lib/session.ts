/**
 * Data that belongs to the signed-in user, and how it is cleared.
 */

import { GraphQLClientError, isUnauthenticated } from "@shared/graphql/client"
import { MutationCache, QueryCache, QueryClient } from "@tanstack/react-query"

import { resetChatStore } from "@/stores/chatStore"

import { authClient } from "./auth"
import { disconnectSocket } from "./socket"

function handleError(error: Error) {
    if (isUnauthenticated(error)) void clearSession()
}

export const queryClient = new QueryClient({
    queryCache: new QueryCache({ onError: handleError }),
    mutationCache: new MutationCache({ onError: handleError }),
    defaultOptions: {
        queries: {
            // Asking again does not help when the server understood the request
            retry: (failures, error) =>
                !(error instanceof GraphQLClientError) && failures < 2,
        },
    },
})

let clearing: Promise<void> | null = null

/**
 * Remove the session and all user data from this device without asking the
 * server. Several requests can fail at once, so it only runs once at a time.
 */
export function clearSession(): Promise<void> {
    clearing ??= removeUserData().finally(() => {
        clearing = null
    })
    return clearing
}

async function removeUserData() {
    disconnectSocket()
    // Better Auth splits long cookies over several storage keys and removes them
    // when it signs out, so let it finish a sign-out without the network.
    await authClient.signOut({
        fetchOptions: {
            customFetchImpl: async () =>
                new Response(JSON.stringify({ success: true }), {
                    headers: { "Content-Type": "application/json" },
                }),
        },
    })
    queryClient.clear()
    resetChatStore()
}

/** Sign out here and on the server. Offline it still signs out on this device. */
export async function signOut(): Promise<void> {
    disconnectSocket()
    await authClient.signOut().catch(() => null)
    await clearSession()
}
