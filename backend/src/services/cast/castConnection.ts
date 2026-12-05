import tls from "tls";
import { EventEmitter } from "events";
import { CastFrameReader, encodeCastMessage, NS } from "./castProtocol";

/**
 * One TLS connection to a Cast device. Cast devices present a self-signed certificate that no public CA
 * vouches for, so the socket cannot verify it; Kima only connects to private-network addresses (see
 * castDevices.isPrivateAddress) and sends nothing secret over it except per-track stream tickets.
 */

const SENDER_ID = "sender-kima";
const PLATFORM_ID = "receiver-0";
const HEARTBEAT_MS = 5_000;
/** The device drops a sender after missing heartbeats for about 10 s; Kima gives up after 15 s of silence. */
const SILENCE_LIMIT_MS = 15_000;
const REQUEST_TIMEOUT_MS = 10_000;
const CONNECT_TIMEOUT_MS = 6_000;

type Json = Record<string, unknown>;

export interface CastConnectionEvents {
    message: (namespace: string, sourceId: string, data: Json) => void;
    close: (reason: string) => void;
}

export class CastConnection extends EventEmitter {
    private socket: tls.TLSSocket | null = null;
    private reader = new CastFrameReader();
    private nextRequestId = 1;
    private pending = new Map<number, { resolve: (data: Json) => void; reject: (err: Error) => void; timer: NodeJS.Timeout }>();
    private heartbeat: NodeJS.Timeout | null = null;
    private lastHeard = Date.now();
    private connectedTransports = new Set<string>();
    private closed = false;

    constructor(readonly host: string, readonly port = 8009) {
        super();
    }

    connect(): Promise<void> {
        return new Promise((resolve, reject) => {
            const socket = tls.connect({ host: this.host, port: this.port, rejectUnauthorized: false, timeout: CONNECT_TIMEOUT_MS });
            this.socket = socket;
            let settled = false;
            socket.once("secureConnect", () => {
                settled = true;
                socket.setTimeout(0);
                this.lastHeard = Date.now();
                this.connectTo(PLATFORM_ID);
                this.heartbeat = setInterval(() => this.tick(), HEARTBEAT_MS);
                resolve();
            });
            socket.on("timeout", () => {
                if (!settled) {
                    settled = true;
                    reject(new Error("Timed out connecting to the speaker"));
                }
                this.close("timeout");
            });
            socket.on("data", (chunk: Buffer) => this.onData(chunk));
            socket.on("error", (err) => {
                if (!settled) {
                    settled = true;
                    reject(err);
                }
                this.close(err.message);
            });
            socket.on("close", () => this.close("socket closed"));
        });
    }

    get isOpen() {
        return !this.closed && !!this.socket;
    }

    /** Opens the virtual connection to a receiver app's transport (once). */
    connectTo(destinationId: string) {
        if (this.connectedTransports.has(destinationId)) return;
        this.connectedTransports.add(destinationId);
        this.send(NS.connection, destinationId, { type: "CONNECT" });
    }

    send(namespace: string, destinationId: string, data: Json) {
        if (!this.socket || this.closed) throw new Error("The speaker is not connected");
        this.socket.write(encodeCastMessage({ sourceId: SENDER_ID, destinationId, namespace, payload: JSON.stringify(data) }));
    }

    /** Sends a message with a requestId and resolves with the device's reply to it. */
    request(namespace: string, destinationId: string, data: Json): Promise<Json> {
        const requestId = this.nextRequestId++;
        return new Promise((resolve, reject) => {
            const timer = setTimeout(() => {
                this.pending.delete(requestId);
                reject(new Error(`The speaker did not answer ${String(data.type)}`));
            }, REQUEST_TIMEOUT_MS);
            this.pending.set(requestId, { resolve, reject, timer });
            try {
                this.send(namespace, destinationId, { ...data, requestId });
            } catch (err) {
                clearTimeout(timer);
                this.pending.delete(requestId);
                reject(err as Error);
            }
        });
    }

    platformRequest(data: Json) {
        return this.request(NS.receiver, PLATFORM_ID, data);
    }

    close(reason = "closed") {
        if (this.closed) return;
        this.closed = true;
        if (this.heartbeat) clearInterval(this.heartbeat);
        for (const { reject, timer } of this.pending.values()) {
            clearTimeout(timer);
            reject(new Error(`Connection to the speaker closed: ${reason}`));
        }
        this.pending.clear();
        try {
            this.socket?.destroy();
        } catch {
            /* already gone */
        }
        this.socket = null;
        this.emit("close", reason);
    }

    private tick() {
        if (Date.now() - this.lastHeard > SILENCE_LIMIT_MS) {
            this.close("the speaker stopped answering");
            return;
        }
        try {
            this.send(NS.heartbeat, PLATFORM_ID, { type: "PING" });
        } catch {
            /* close() follows from the socket */
        }
    }

    private onData(chunk: Buffer) {
        this.lastHeard = Date.now();
        let messages;
        try {
            messages = this.reader.push(chunk);
        } catch (err) {
            this.close((err as Error).message);
            return;
        }
        for (const message of messages) {
            let data: Json;
            try {
                data = JSON.parse(message.payload) as Json;
            } catch {
                continue;
            }
            if (message.namespace === NS.heartbeat) {
                if (data.type === "PING") {
                    try {
                        this.send(NS.heartbeat, message.sourceId, { type: "PONG" });
                    } catch {
                        /* closing */
                    }
                }
                continue;
            }
            if (message.namespace === NS.connection && data.type === "CLOSE") {
                this.connectedTransports.delete(message.sourceId);
                this.emit("message", message.namespace, message.sourceId, data);
                continue;
            }
            const requestId = typeof data.requestId === "number" ? data.requestId : 0;
            const waiting = requestId ? this.pending.get(requestId) : undefined;
            if (waiting) {
                clearTimeout(waiting.timer);
                this.pending.delete(requestId);
                if (data.type === "LOAD_FAILED" || data.type === "INVALID_REQUEST" || data.type === "LAUNCH_ERROR" || data.type === "LOAD_CANCELLED") {
                    waiting.reject(new Error(`The speaker refused the request (${String(data.type)}${data.reason ? `: ${String(data.reason)}` : ""})`));
                } else {
                    waiting.resolve(data);
                }
            }
            this.emit("message", message.namespace, message.sourceId, data);
        }
    }
}
