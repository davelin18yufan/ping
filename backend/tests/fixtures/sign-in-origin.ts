/**
 * Starts a GitHub sign-in from the given web origin and prints the status.
 *
 * Runs as a child process because the trusted origins depend on environment
 * variables that are read once when the auth module loads.
 *
 * Usage: bun run tests/fixtures/sign-in-origin.ts <origin>
 */

import { authHandler } from "@/lib/auth"

const origin = process.argv[2]
if (!origin) throw new Error("origin is required")

const response = await authHandler(
    new Request(`${process.env.BETTER_AUTH_URL}/api/auth/sign-in/social`, {
        method: "POST",
        // The cookie makes Better Auth check the Origin header as well
        headers: { "Content-Type": "application/json", Origin: origin, Cookie: "a=b" },
        body: JSON.stringify({ provider: "github", callbackURL: `${origin}/chats` }),
    })
)

console.log(`RESULT ${response.status}`)
process.exit(0)
