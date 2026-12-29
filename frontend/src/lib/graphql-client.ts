/**
 * GraphQL client for the web app. The browser sends the session cookie.
 */

import { createGraphQLFetch } from "@shared/graphql/client"

export { GraphQLClientError } from "@shared/graphql/client"

/**
 * Get GraphQL endpoint from environment variable
 * Default to http://localhost:3000/graphql for development
 */
const getGraphQLEndpoint = (): string => {
    return (
        import.meta.env.VITE_GRAPHQL_ENDPOINT ||
        (import.meta.env.VITE_API_URL ? `${import.meta.env.VITE_API_URL}/graphql` : undefined) ||
        "http://localhost:3000/graphql"
    )
}

export const graphqlFetch = createGraphQLFetch(getGraphQLEndpoint(), async () => ({
    credentials: "include",
}))
