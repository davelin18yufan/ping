import { createGraphQLFetch } from "@shared/graphql/client"

import { getSessionAuth } from "./auth"
import { GRAPHQL_URL } from "./config"

export const graphqlFetch = createGraphQLFetch(GRAPHQL_URL, getSessionAuth)
