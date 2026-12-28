/**
 * Web origins allowed to call the API.
 *
 * CORS, Socket.io and Better Auth must agree on this list. If Better Auth is
 * missing an origin, pages load from it but sign-in answers 403.
 */

type OriginEnv = { CORS_ORIGIN?: string; NODE_ENV?: string }

const DEV_ORIGINS = [
    "http://localhost:5173", // Frontend Web
    "http://localhost:8081", // Mobile Expo
]

/** Wildcards are dropped: Better Auth would trust every site they match. */
function toOrigin(value: string): string | null {
    if (value.includes("*") || !URL.canParse(value)) return null
    const { origin } = new URL(value)
    return origin === "null" ? null : origin
}

/**
 * Read the allowed web origins from CORS_ORIGIN (comma separated).
 * Falls back to the local dev servers, except in production.
 */
export function getWebOrigins(env: OriginEnv = process.env): string[] {
    if (!env.CORS_ORIGIN?.trim()) {
        return env.NODE_ENV === "production" ? [] : DEV_ORIGINS
    }
    return env.CORS_ORIGIN.split(",")
        .map((value) => toOrigin(value.trim()))
        .filter((origin) => origin !== null)
}
