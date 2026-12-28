/**
 * Creates a session, builds the cookie Better Auth would set for it, and prints
 * whether the backend accepts that cookie.
 *
 * Runs as a child process because the cookie name depends on NODE_ENV, which is
 * read once when the auth module loads.
 *
 * Usage: bun run tests/fixtures/verify-session-cookie.ts <userId>
 */

import { createHmac } from "node:crypto"

import { auth, verifySession, verifySessionFromCookie } from "@/lib/auth"

const userId = process.argv[2]
if (!userId) throw new Error("userId is required")

const { authCookies, internalAdapter, secret } = await auth.$context
const session = await internalAdapter.createSession(userId)
const signature = createHmac("sha256", secret).update(session.token).digest("base64")
const cookieName = authCookies.sessionToken.name
const cookie = `${cookieName}=${encodeURIComponent(`${session.token}.${signature}`)}`

const fromRequest = await verifySession(new Request("http://localhost/", { headers: { cookie } }))
const fromCookie = await verifySessionFromCookie(cookie)
const forged = await verifySessionFromCookie(`${cookieName}=${session.token}.forged`)

console.log(
    `RESULT ${JSON.stringify({ cookieName, request: fromRequest?.userId ?? null, socket: fromCookie, forged })}`
)
process.exit(0)
