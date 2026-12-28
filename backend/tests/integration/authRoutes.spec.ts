/**
 * Auth Route Mounting Tests
 *
 * These tests exercise the real app from src/index.ts rather than the fixture
 * server, so a router change that stops matching /api/auth/* is caught here.
 */

import { describe, expect, it } from "bun:test"

import { app } from "../../src/index"

describe("Auth route mounting", () => {
    it("should forward single-segment auth paths to Better Auth", async () => {
        const response = await app.request("/api/auth/get-session")

        expect(response.status).toBe(200)
        expect(await response.json()).toBeNull()
    })

    it("should forward multi-segment auth paths to Better Auth", async () => {
        const response = await app.request("/api/auth/sign-in/social", {
            method: "POST",
            headers: {
                "Content-Type": "application/json",
                Origin: "http://localhost:5173",
            },
            body: JSON.stringify({ provider: "not-a-provider" }),
        })

        // Better Auth rejects the payload itself; the app's own 404 handler
        // would answer with { error: "Not Found" } instead.
        const body = (await response.json()) as { error?: string; code?: string }
        expect(body.error).not.toBe("Not Found")
        expect(body.code).toBeDefined()
    })

    it("should forward nested OAuth callback paths to Better Auth", async () => {
        const response = await app.request("/api/auth/callback/google")

        // Without a valid state Better Auth redirects to its error page.
        expect(response.status).toBe(302)
        expect(response.headers.get("location")).toContain("error=")
    })

    it("should not match paths that only share the auth prefix", async () => {
        const response = await app.request("/api/authx")

        expect(response.status).toBe(404)
        expect(await response.json()).toMatchObject({ error: "Not Found" })
    })
})
