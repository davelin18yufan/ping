/**
 * Prints the Set-Cookie headers of a sign-out, which cover every session cookie.
 *
 * Runs as a child process because the cookie settings depend on environment
 * variables that are read once when the auth module loads.
 *
 * Usage: bun run tests/fixtures/sign-out-cookies.ts
 */

import { authHandler } from "@/lib/auth"

const url = process.env.BETTER_AUTH_URL ?? ""
const response = await authHandler(
    new Request(`${url}/api/auth/sign-out`, { method: "POST", headers: { Origin: url } })
)

console.log(`RESULT ${JSON.stringify(response.headers.getSetCookie())}`)
process.exit(0)
