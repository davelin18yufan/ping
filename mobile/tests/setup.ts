// @testing-library/react-native v12.4+ has built-in matchers
// No need to import extend-expect

// Extend global types for testing
declare global {
    var __ExpoImportMetaRegistry: {
        register: jest.Mock
        get: jest.Mock
    }
}

// Mock Expo winter runtime (Expo 54+)
globalThis.__ExpoImportMetaRegistry = {
    register: jest.fn(),
    get: jest.fn(),
}

// Polyfill structuredClone if not available
if (typeof globalThis.structuredClone === "undefined") {
    globalThis.structuredClone = <T>(obj: T): T =>
        JSON.parse(JSON.stringify(obj))
}

// Mock NativeWind
jest.mock("nativewind", () => ({
    useColorScheme: jest.fn(() => ({ colorScheme: "light" })),
}))

// Setup global test timeout
jest.setTimeout(60_000)

// The edges of the app
jest.mock(
    "expo-secure-store",
    () => jest.requireActual("./helpers/edges").secureStore
)
jest.mock(
    "expo-web-browser",
    () => jest.requireActual("./helpers/edges").webBrowser
)
jest.mock(
    "expo-clipboard",
    () => jest.requireActual("./helpers/edges").clipboard
)
jest.mock("expo-haptics", () => jest.requireActual("./helpers/edges").haptics)
jest.mock(
    "socket.io-client",
    () => jest.requireActual("./helpers/edges").socketIo
)

// Better Auth keeps the fetch it finds when its client is created, so the fake
// must be in place first. It also keeps tests off the network.
globalThis.fetch = jest.fn(async () => {
    throw new TypeError("Network request failed")
})
