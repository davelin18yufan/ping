/**
 * Fakes for the edges of the app: storage, browser and socket. Installed by
 * tests/setup.ts, so every test file shares the same ones.
 */

type Handler = (...args: never[]) => void

export const storage = new Map<string, string>()

export const secureStore = {
    getItem: (key: string) => storage.get(key) ?? null,
    setItem: (key: string, value: string) => void storage.set(key, value),
    getItemAsync: async (key: string) => storage.get(key) ?? null,
    setItemAsync: async (key: string, value: string) =>
        void storage.set(key, value),
    deleteItemAsync: async (key: string) => void storage.delete(key),
}

export const clipboard = {
    setStringAsync: jest.fn(async (_text: string) => true),
}

export const haptics = {
    impactAsync: jest.fn(async () => {}),
    ImpactFeedbackStyle: { Light: "light", Medium: "medium", Heavy: "heavy" },
}

export const webBrowser = {
    openAuthSessionAsync: jest.fn(),
    dismissAuthSession: jest.fn(),
}

/** One fake connection. The real client also calls every handler it was given. */
export function createFakeSocket() {
    const handlers = new Map<string, Handler[]>()
    const socket = {
        connected: true,
        active: true,
        on: (event: string, handler: Handler) =>
            void handlers.set(event, [...(handlers.get(event) ?? []), handler]),
        emit: jest.fn(),
        connect: jest.fn(),
        disconnect: jest.fn(),
        /** Deliver an event from the server */
        receive: (event: string, ...args: unknown[]) =>
            handlers
                .get(event)
                ?.forEach((handler) => handler(...(args as never[]))),
    }
    return socket
}

export const sockets: ReturnType<typeof createFakeSocket>[] = []

export const socketIo = {
    io: jest.fn(() => {
        const socket = createFakeSocket()
        sockets.push(socket)
        return socket
    }),
}
