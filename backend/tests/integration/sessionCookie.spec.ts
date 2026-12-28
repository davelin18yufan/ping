/**
 * Session cookie Tests
 *
 * Better Auth adds a "__Secure-" prefix to its cookies in production, so the
 * backend has to accept both names.
 */

import { afterAll, beforeAll, describe, expect, test } from "bun:test"

import { getSessionToken } from "@/lib/auth"
import type { PrismaClient } from "@generated/prisma/client"
import { createTestPrismaClient } from "@tests/fixtures/prisma"

const USER_ID = "cookie-alice"

describe("getSessionToken", () => {
    test.each([
        ["better-auth.session_token=abc", "abc"],
        ["theme=dark; __Secure-better-auth.session_token=abc", "abc"],
        ["better-auth.session_token=old; __Secure-better-auth.session_token=new", "new"],
        ["x-better-auth.session_token=abc", null],
        ["", null],
    ])("reads %p", (cookie, expected) => {
        expect(getSessionToken(cookie)).toBe(expected)
    })
})

describe("session verification", () => {
    let prisma: PrismaClient

    beforeAll(async () => {
        prisma = createTestPrismaClient()
        await prisma.user.create({
            data: { id: USER_ID, email: `${USER_ID}@test.com`, name: "Alice", emailVerified: true },
        })
    })

    afterAll(async () => {
        await prisma.user.deleteMany({ where: { id: USER_ID } })
        await prisma.$disconnect()
    })

    test.each([
        ["production", "__Secure-better-auth.session_token"],
        ["development", "better-auth.session_token"],
    ])(
        "accepts the cookie Better Auth sets in %s",
        async (nodeEnv, cookieName) => {
            const child = Bun.spawn(
                [process.execPath, "run", "tests/fixtures/verify-session-cookie.ts", USER_ID],
                {
                    cwd: `${import.meta.dir}/../..`,
                    env: { ...process.env, NODE_ENV: nodeEnv },
                    stdout: "pipe",
                    stderr: "pipe",
                }
            )
            const [output, errors] = await Promise.all([
                new Response(child.stdout).text(),
                new Response(child.stderr).text(),
            ])
            const result = output.match(/^RESULT (.+)$/m)?.[1]
            if (!result) throw new Error(`No result from child process:\n${output}\n${errors}`)

            expect(JSON.parse(result)).toEqual({
                cookieName,
                request: USER_ID,
                socket: USER_ID,
                forged: null,
            })
        },
        20_000
    )
})
