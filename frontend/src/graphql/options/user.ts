/**
 * TanStack Query options for the current user's settings
 */

import { queryOptions } from "@tanstack/react-query"

import { graphqlFetch } from "@/lib/graphql-client"

import { ACCOUNT_THEME_QUERY } from "../operations/user"

/** Theme slug saved on the account. Loaded once; later changes update the cache. */
export const accountThemeQueryOptions = queryOptions({
    queryKey: ["account", "theme"] as const,
    queryFn: async ({ signal }) => {
        const data = await graphqlFetch<{ me: { id: string; themeSlug: string } | null }>(
            ACCOUNT_THEME_QUERY,
            undefined,
            signal
        )
        return data.me?.themeSlug ?? null
    },
    staleTime: Infinity,
})
