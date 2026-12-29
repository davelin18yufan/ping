/**
 * Socket.io connection of the signed-in user.
 */

import { Platform } from "react-native"
import { io, type Socket } from "socket.io-client"

import {
    resetSocketStore,
    setSocketConnected,
    setSocketError,
} from "@/stores/socketStore"

import { getSessionAuth } from "./auth"
import { SOCKET_URL } from "./config"

const RETRY_DELAY_MS = 5000

let socket: Socket | null = null
let latestAttempt = 0
let retryTimer: ReturnType<typeof setTimeout> | undefined

/**
 * Connect with the stored session. Does nothing without one.
 *
 * @param options.onCreated - Register event handlers here. It runs once for each
 *   connection object, which stays the same when it reconnects.
 */
export async function connectSocket(options: {
    onCreated: (socket: Socket) => void
    onUnauthorized: () => void
}): Promise<void> {
    disconnectSocket()
    const attempt = latestAttempt
    const { headers } = await getSessionAuth()

    // Signed out or reconnected while the session was being read
    if (attempt !== latestAttempt) return
    if (!headers && Platform.OS !== "web") return

    const created = io(SOCKET_URL, {
        extraHeaders: headers,
        withCredentials: true,
        transports: ["websocket", "polling"],
        reconnectionDelayMax: RETRY_DELAY_MS,
        timeout: 10000,
    })
    socket = created

    // Socket.io gives up when the server itself closes or refuses the connection
    const retryIfGivenUp = () => {
        if (created.active || created !== socket) return
        clearTimeout(retryTimer)
        retryTimer = setTimeout(() => created.connect(), RETRY_DELAY_MS)
    }

    created.on("connect", setSocketConnected)
    created.on("disconnect", (reason) => {
        if (created !== socket) return
        setSocketError(reason)
        retryIfGivenUp()
    })
    created.on("connect_error", (error) => {
        setSocketError(error)
        if (error.message.includes("Unauthorized")) options.onUnauthorized()
        else retryIfGivenUp()
    })
    options.onCreated(created)
}

/** Reconnect now instead of waiting for the next automatic try */
export function ensureConnected(): void {
    if (socket && !socket.connected) socket.connect()
}

/** Send an event, unless offline. Socket.io would otherwise send it much later. */
export function emitIfConnected(event: string, data?: object): void {
    if (!socket?.connected) return
    if (data) socket.emit(event, data)
    else socket.emit(event)
}

export function disconnectSocket(): void {
    latestAttempt++
    clearTimeout(retryTimer)
    const previous = socket
    socket = null
    previous?.disconnect()
    resetSocketStore()
}
