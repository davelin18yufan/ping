/**
 * Minimal GraphQL client for web and mobile. Each app supplies its endpoint and
 * how the session is sent.
 */

export interface GraphQLError {
    message: string
    locations?: { line: number; column: number }[]
    path?: string[]
    extensions?: Record<string, unknown>
}

export interface GraphQLResponse<T = unknown> {
    data?: T | null
    errors?: GraphQLError[]
}

export class GraphQLClientError extends Error {
    constructor(
        message: string,
        public errors: GraphQLError[]
    ) {
        super(message)
        this.name = "GraphQLClientError"
    }
}

/** The server no longer accepts the session. Network and server errors do not count. */
export function isUnauthenticated(error: unknown): boolean {
    return (
        error instanceof GraphQLClientError &&
        error.errors.some(({ extensions }) => extensions?.code === "UNAUTHENTICATED")
    )
}

export type GraphQLFetch = <TData = unknown, TVariables = Record<string, unknown>>(
    query: string,
    variables?: TVariables,
    signal?: AbortSignal
) => Promise<TData>

/**
 * @param endpoint - GraphQL URL
 * @param getAuth - Returns the headers and credentials mode that carry the session
 */
export function createGraphQLFetch(
    endpoint: string,
    getAuth: () => Promise<Pick<RequestInit, "headers" | "credentials">>
): GraphQLFetch {
    return async <TData>(query: string, variables?: unknown, signal?: AbortSignal) => {
        const { headers, credentials } = await getAuth()
        const response = await fetch(endpoint, {
            method: "POST",
            headers: { "Content-Type": "application/json", ...(headers as object) },
            credentials,
            body: JSON.stringify({ query, variables }),
            // React Native types this differently from the DOM
            signal: signal as RequestInit["signal"],
        })

        // GraphQL errors may come with an error status, so read the body first
        const json = (await response.json().catch(() => null)) as GraphQLResponse<TData> | null
        if (json?.errors?.length) {
            throw new GraphQLClientError(json.errors.map((e) => e.message).join(", "), json.errors)
        }
        if (!response.ok) {
            throw new Error(`HTTP ${response.status}: ${response.statusText}`)
        }
        if (!json?.data) {
            throw new Error("No data returned from GraphQL query")
        }
        return json.data
    }
}
