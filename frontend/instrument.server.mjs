import * as Sentry from "@sentry/tanstackstart-react"

const sentryDsn = import.meta.env?.VITE_SENTRY_DSN ?? process.env.VITE_SENTRY_DSN

if (!sentryDsn) {
    console.warn("VITE_SENTRY_DSN is not defined. Sentry is not running.")
} else {
    Sentry.init({
        dsn: sentryDsn,
        // Request headers, bodies and user IPs are collected by default since v11.
        // Restrict them with `dataCollection`:
        // https://docs.sentry.io/platforms/javascript/configuration/options/#dataCollection
        tracesSampleRate: 1.0,
        replaysSessionSampleRate: 1.0,
        replaysOnErrorSampleRate: 1.0,
    })
}
