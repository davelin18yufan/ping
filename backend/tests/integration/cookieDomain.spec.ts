/**
 * Cookie domain Tests
 *
 * The web server checks the session with the cookies it receives. When web and
 * API run on different subdomains, the cookie must belong to the parent domain.
 */

import { describe, expect, test } from "bun:test"

async function getSessionCookies(cookieDomain: string): Promise<string[]> {
    const child = Bun.spawn([process.execPath, "run", "tests/fixtures/sign-out-cookies.ts"], {
        cwd: `${import.meta.dir}/../..`,
        env: {
            ...process.env,
            NODE_ENV: "production",
            BETTER_AUTH_URL: "https://api.example.com",
            COOKIE_DOMAIN: cookieDomain,
        },
        stdout: "pipe",
        stderr: "pipe",
    })
    const [output, errors] = await Promise.all([
        new Response(child.stdout).text(),
        new Response(child.stderr).text(),
    ])
    const result = output.match(/^RESULT (.+)$/m)?.[1]
    if (!result) throw new Error(`No result from child process:\n${output}\n${errors}`)

    const cookies = JSON.parse(result) as string[]
    expect(cookies.some((cookie) => cookie.includes("session_token="))).toBe(true)
    return cookies
}

describe("COOKIE_DOMAIN", () => {
    test("shares every session cookie with the parent domain", async () => {
        for (const cookie of await getSessionCookies("example.com")) {
            expect(cookie).toMatch(/; Domain=example\.com(;|$)/i)
            expect(cookie).toMatch(/; Secure/i)
            expect(cookie).toMatch(/; HttpOnly/i)
        }
    }, 20_000)

    test.each(["", "  "])(
        "keeps cookies on the API host when set to %p",
        async (value) => {
            for (const cookie of await getSessionCookies(value)) {
                expect(cookie).not.toMatch(/; Domain=/i)
            }
        },
        20_000
    )
})
