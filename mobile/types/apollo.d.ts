import "@apollo/client"

// Keep in sync with defaultOptions in lib/apollo.ts so that query results are
// typed for errorPolicy "all" (data may be partial or undefined).
declare module "@apollo/client" {
    export namespace ApolloClient {
        export namespace DeclareDefaultOptions {
            interface WatchQuery {
                errorPolicy: "all"
            }
            interface Query {
                errorPolicy: "all"
            }
            interface Mutate {
                errorPolicy: "all"
            }
        }
    }
}
