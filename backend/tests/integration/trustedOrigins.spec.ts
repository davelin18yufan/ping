/**
 * Trusted origins Tests
 *
 * The web app runs on a different origin from the API in production, so the
 * origins in CORS_ORIGIN must also be allowed to sign in.
 */

import { describe, expect, test } from "bun:test"

import { getWebOrigins } from "@/lib/origins"

const DEV_ORIGINS = ["http://localhost:5173", "http://localhost:8081"]

describe("getWebOrigins", () => {
    test.each([
        ["https://a.com,https://b.com", ["https://a.com", "https://b.com"]],
        [" https://a.com/ , https://b.com ,", ["https://a.com", "https://b.com"]],
        ["*", []],
        ["https://*.a.com,not a url", []],
    ])("parses %p", (value, expected) => {
        expect(getWebOrigins({ CORS_ORIGIN: value, NODE_ENV: "production" })).toEqual(expected)
    })

    test("falls back to localhost only outside production", () => {
        expect(getWebOrigins({ NODE_ENV: "development" })).toEqual(DEV_ORIGINS)
        expect(getWebOrigins({ CORS_ORIGIN: "", NODE_ENV: "test" })).toEqual(DEV_ORIGINS)
        expect(getWebOrigins({ NODE_ENV: "production" })).toEqual([])
    })
})

describe("web sign-in", () => {
    const WEB = "https://ping.example.com"

    test.each([
        ["production", WEB, WEB, 200],
        ["production", WEB, "https://evil.example.com", 403],
        ["production", "*", "https://evil.example.com", 403],
        ["development", "http://localhost:4000", "http://localhost:4000", 200],
        ["development", "http://localhost:4000", "https://evil.example.com", 403],
    ])(
        "%s with CORS_ORIGIN=%s answers %s with %d",
        async (nodeEnv, corsOrigin, origin, status) => {
            const child = Bun.spawn(
                [process.execPath, "run", "tests/fixtures/sign-in-origin.ts", origin],
                {
                    cwd: `${import.meta.dir}/../..`,
                    env: {
                        ...process.env,
                        NODE_ENV: nodeEnv,
                        CORS_ORIGIN: corsOrigin,
                        BETTER_AUTH_URL: "https://api.example.com",
                    },
                    stdout: "pipe",
                    stderr: "pipe",
                }
            )
            const [output, errors] = await Promise.all([
                new Response(child.stdout).text(),
                new Response(child.stderr).text(),
            ])
            const result = output.match(/^RESULT (\d+)$/m)?.[1]
            if (!result) throw new Error(`No result from child process:\n${output}\n${errors}`)

            expect(Number(result)).toBe(status)
        },
        20_000
    )
})
