/**
 * Socket.io connection of the signed-in user.
 */

import { Platform } from "react-native"
import { io, type Socket } from "socket.io-client"

import {
    setSocketConnected,
    setSocketDisconnected,
    setSocketError,
} from "@/stores/socketStore"

import { getSessionAuth } from "./auth"
import { SOCKET_URL } from "./config"

let socket: Socket | null = null
let latestAttempt = 0

export function getSocket(): Socket | null {
    return socket
}

/** Connect with the stored session. Does nothing without one. */
export async function connectSocket(onUnauthorized: () => void): Promise<void> {
    disconnectSocket()
    const attempt = latestAttempt
    const { headers } = await getSessionAuth()

    // Signed out or reconnected while the session was being read
    if (attempt !== latestAttempt) return
    if (!headers && Platform.OS !== "web") return

    socket = io(SOCKET_URL, {
        extraHeaders: headers,
        withCredentials: true,
        transports: ["websocket", "polling"],
        reconnectionDelayMax: 5000,
        timeout: 10000,
    })
    socket.on("connect", setSocketConnected)
    socket.on("disconnect", setSocketDisconnected)
    socket.on("connect_error", (error) => {
        setSocketError(error)
        if (error.message.includes("Unauthorized")) onUnauthorized()
    })
}

export function disconnectSocket(): void {
    latestAttempt++
    socket?.disconnect()
    socket = null
    setSocketDisconnected()
}
