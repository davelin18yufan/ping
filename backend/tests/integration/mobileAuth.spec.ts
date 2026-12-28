/**
 * Mobile app sign-in Tests (TC-B-M-03)
 *
 * Runs the real app and Better Auth through a full GitHub sign-in as the Expo
 * client does it. Only GitHub's own endpoints are faked.
 */

import { afterAll, afterEach, beforeAll, describe, expect, spyOn, test } from "bun:test"

import { app } from "../../src/index"
import { auth } from "@/lib/auth"
import { createTestPrismaClient } from "@tests/fixtures/prisma"

const EMAIL = "mobile-auth@test.com"
const APP_URL = "ping://"

function signIn(headers: Record<string, string>, callbackURL = APP_URL) {
    return app.request("/api/auth/sign-in/social", {
        method: "POST",
        headers: { "Content-Type": "application/json", ...headers },
        body: JSON.stringify({ provider: "github", callbackURL }),
    })
}

/** Joins Set-Cookie headers into a Cookie header, as a browser would */
const toCookieHeader = (response: Response) =>
    response.headers
        .getSetCookie()
        .map((cookie) => cookie.split(";")[0])
        .join("; ")

function fakeGitHub() {
    return spyOn(globalThis, "fetch").mockImplementation((async (input: RequestInfo | URL) => {
        const url = input instanceof Request ? input.url : String(input)
        if (url.includes("/login/oauth/access_token")) {
            return Response.json({ access_token: "token", token_type: "bearer", scope: "user" })
        }
        if (url.endsWith("/user/emails")) {
            return Response.json([{ email: EMAIL, primary: true, verified: true }])
        }
        if (url.endsWith("/user")) {
            return Response.json({ id: 987654, login: "mobile", name: "Mobile", email: EMAIL })
        }
        throw new Error(`Unexpected request: ${url}`)
    }) as unknown as typeof fetch)
}

describe("Mobile app sign-in", () => {
    let fetchSpy: ReturnType<typeof fakeGitHub> | undefined

    // Better Auth turns its origin check off when NODE_ENV is "test"
    beforeAll(async () => {
        ;(await auth.$context).skipOriginCheck = false
    })

    afterAll(async () => {
        ;(await auth.$context).skipOriginCheck = true
    })

    afterEach(async () => {
        fetchSpy?.mockRestore()
        const prisma = createTestPrismaClient()
        await prisma.user.deleteMany({ where: { email: EMAIL } })
        await prisma.$disconnect()
    })

    test("accepts the app as origin and returns the provider URL", async () => {
        const response = await signIn({ "expo-origin": APP_URL, cookie: "a=b" })

        expect(response.status).toBe(200)
        const { url } = (await response.json()) as { url: string }
        expect(new URL(url).origin).toBe("https://github.com")
    })

    test("rejects an unknown app as origin", async () => {
        const response = await signIn({ "expo-origin": "evil://", cookie: "a=b" })
        expect(response.status).toBe(403)
    })

    test("rejects returning to an unknown app", async () => {
        const response = await signIn({ "expo-origin": APP_URL, cookie: "a=b" }, "evil://steal")
        expect(response.status).toBe(403)
    })

    test("returns a working session to the app after sign-in", async () => {
        const { url } = (await (await signIn({ "expo-origin": APP_URL })).json()) as { url: string }

        // The app opens this proxy so that the browser receives the state cookie
        const proxy = await app.request(
            `/api/auth/expo-authorization-proxy?authorizationURL=${encodeURIComponent(url)}`
        )
        expect(proxy.status).toBe(302)

        fetchSpy = fakeGitHub()
        const state = new URL(url).searchParams.get("state")
        const callback = await app.request(`/api/auth/callback/github?code=code&state=${state}`, {
            headers: { cookie: toCookieHeader(proxy) },
        })

        const location = callback.headers.get("location") ?? ""
        expect(location).toStartWith("ping://")
        const setCookie = new URL(location).searchParams.get("cookie") ?? ""
        const sessionCookie = setCookie.match(/better-auth\.session_token=[^;]+/)?.[0] ?? ""

        const session = await app.request("/api/auth/get-session", {
            headers: { cookie: sessionCookie, "expo-origin": APP_URL },
        })
        expect(await session.json()).toMatchObject({ user: { email: EMAIL } })
    })
})
