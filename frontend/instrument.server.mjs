import * as Sentry from "@sentry/tanstackstart-react"

const sentryDsn = import.meta.env?.VITE_SENTRY_DSN ?? process.env.VITE_SENTRY_DSN

if (!sentryDsn) {
    console.warn("VITE_SENTRY_DSN is not defined. Sentry is not running.")
} else {
    Sentry.init({
        dsn: sentryDsn,
        // Chat content is private: never send HTTP bodies or GraphQL variables.
        // Keep in sync with the browser setup in src/router.tsx.
        dataCollection: {
            httpBodies: [],
            graphQL: { document: true, variables: false },
        },
        tracesSampleRate: 1.0,
        replaysSessionSampleRate: 1.0,
        replaysOnErrorSampleRate: 1.0,
    })
}
