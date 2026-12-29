/**
 * Server addresses. Expo only replaces variables written out in full, so do not
 * read them dynamically.
 */

const API_URL = process.env.EXPO_PUBLIC_API_URL || "http://localhost:3000"

export const AUTH_URL =
    process.env.EXPO_PUBLIC_AUTH_URL || `${API_URL}/api/auth`
export const GRAPHQL_URL =
    process.env.EXPO_PUBLIC_GRAPHQL_URL || `${API_URL}/graphql`
export const SOCKET_URL = process.env.EXPO_PUBLIC_SOCKET_URL || API_URL
/** Must match the scheme in app.config.ts */
export const APP_SCHEME = process.env.EXPO_PUBLIC_APP_SCHEME || "ping"
