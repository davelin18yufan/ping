/**
 * GraphQL Query Limit Tests
 *
 * The depth limit is configured in src/index.ts, not in the fixture server, so
 * these tests run against the real app.
 */

import { describe, expect, it } from "bun:test"

import { app } from "../../src/index"

const MAX_QUERY_DEPTH = 10

/** Build a query whose deepest field sits at the given depth. */
function nestedQuery(depth: number): string {
    // Type introspection is the only recursive path that needs no session.
    const wrappers = depth - 2
    return `{ __type(name: "User") { ${"ofType { ".repeat(wrappers)}name${" }".repeat(wrappers)} } }`
}

async function runQuery(query: string) {
    const response = await app.request("/graphql", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ query }),
    })
    const body = (await response.json()) as {
        data?: unknown
        errors?: { message: string }[]
    }
    return { status: response.status, body }
}

describe("GraphQL query depth limit", () => {
    it("should accept a query at the depth limit", async () => {
        const { status, body } = await runQuery(nestedQuery(MAX_QUERY_DEPTH))

        expect(status).toBe(200)
        expect(body.errors).toBeUndefined()
        expect(body.data).toBeDefined()
    })

    it("should reject a query one level over the limit with a clear message", async () => {
        const { status, body } = await runQuery(nestedQuery(MAX_QUERY_DEPTH + 1))

        expect(status).toBe(200)
        expect(body.data).toBeUndefined()
        expect(body.errors?.[0]?.message).toContain("Query depth limit of 10 exceeded, found 11")
    })

    it("should count depth that is hidden inside fragments", async () => {
        const { body } = await runQuery(`
            query { __type(name: "User") { ...Deep } }
            fragment Deep on __Type { ${"ofType { ".repeat(12)}name${" }".repeat(12)} }
        `)

        expect(body.data).toBeUndefined()
        expect(body.errors?.[0]?.message).toContain("Query depth limit of 10 exceeded")
    })
})
