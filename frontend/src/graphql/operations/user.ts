/**
 * GraphQL Operations for User Profile & Settings
 *
 * Single source of truth for user-related queries and mutations.
 * Plain template strings consumed by graphqlFetch().
 *
 * Mutations:
 *   - UPDATE_USER_THEME — persist the active theme slug for the authenticated user
 */

// ============================================================================
// Queries
// ============================================================================

export const ACCOUNT_THEME_QUERY = `
    query AccountTheme {
        me {
            id
            themeSlug
        }
    }
`

export const STICKER_PACKS_QUERY = `
    query StickerPacks {
        stickerPacks {
            id
            name
            slug
            description
            thumbnailUrl
            isOfficial
            sortOrder
            stickers {
                id
                packId
                name
                url
                sortOrder
            }
        }
    }
`

// ============================================================================
// Mutations
// ============================================================================

export const UPDATE_USER_THEME_MUTATION = `
    mutation UpdateUserTheme($themeSlug: String!) {
        updateUserTheme(themeSlug: $themeSlug) {
            id
            themeSlug
        }
    }
`

export const SEND_STICKER_MUTATION = `
    mutation SendSticker($conversationId: ID!, $stickerId: ID!) {
        sendSticker(conversationId: $conversationId, stickerId: $stickerId) {
            id
            conversationId
            content
            messageType
            imageUrl
            sticker {
                id
                packId
                name
                url
                sortOrder
            }
            sender {
                id
                name
                image
                isOnline
            }
            createdAt
            status
        }
    }
`
