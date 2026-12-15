// What the client contract tests need for casting: a stand-in for a Google Cast speaker that listens on
// this machine only, and the speakers an administrator added. No real device and no real network is
// ever asked anything: looking for speakers (mDNS, and trying the Cast port on the home network) is
// replaced in the test itself.

import fs from "fs";
import net from "net";
import os from "os";
import path from "path";
import tls from "tls";
import { execFileSync } from "child_process";
import type { AddressInfo } from "net";
import { prisma } from "../../utils/db";
import { CastFrameReader, encodeCastMessage, NS } from "../../services/cast/castProtocol";
import { CONTRACT_DATE } from "./contractLibrary";

export const PHASE6 = {
    /** Added by an administrator, by its address. */
    speaker: "contract-speaker-1",
    speakerName: "Kitchen",
    /** The address the app says it is on, and the server's own address there, as the speaker is to use it. */
    near: "192.168.1.10",
    mediaBase: "http://192.168.1.10:3030",
} as const;

/** What an mDNS answer would have named. */
export const ANNOUNCED_SPEAKERS = [
    { id: "0123456789abcdef0123456789abcdef", name: "Living Room TV", host: "192.168.1.30", port: 8009, model: "Chromecast" },
];
/** What answered on the Cast port of the home network; the second does not tell its name. */
export const ANSWERING_SPEAKERS = [
    { host: "192.168.1.20", name: "Soundbar" },
    { host: "192.168.1.21", name: null },
];

type Json = Record<string, any>; // eslint-disable-line @typescript-eslint/no-explicit-any

const PLAYER_APP = "CC1AD845";
const SENDER = "sender-kima";

/**
 * A minimal Cast device: the platform receiver, and the queue of the Default Media Receiver. It does
 * what it is told at once and reports it, as a speaker does.
 */
export class FakeCastSpeaker {
    port = 0;
    /** Every request the server made, in order. */
    received: Json[] = [];
    items: Json[] = [];
    current = 0;
    state = "BUFFERING";
    time = 0;
    volume = 0.4;
    private appRunning = false;
    private server!: tls.Server;
    private sockets: tls.TLSSocket[] = [];

    async listen() {
        // Cast devices present a certificate nobody vouches for; so does this one.
        const dir = fs.mkdtempSync(path.join(os.tmpdir(), "kima-cast-contract-"));
        try {
            execFileSync(
                "openssl",
                ["req", "-x509", "-newkey", "rsa:2048", "-nodes", "-subj", "/CN=contract-speaker", "-days", "1",
                    "-keyout", path.join(dir, "key.pem"), "-out", path.join(dir, "cert.pem")],
                { stdio: "ignore" },
            );
            this.server = tls.createServer(
                { key: fs.readFileSync(path.join(dir, "key.pem")), cert: fs.readFileSync(path.join(dir, "cert.pem")) },
                (socket) => this.accept(socket),
            );
        } finally {
            fs.rmSync(dir, { recursive: true, force: true });
        }
        await new Promise<void>((resolve) => this.server.listen(0, "127.0.0.1", resolve));
        this.port = (this.server.address() as AddressInfo).port;
    }

    private accept(socket: tls.TLSSocket) {
        this.sockets.push(socket);
        const reader = new CastFrameReader();
        socket.on("data", (chunk) => {
            for (const message of reader.push(chunk)) {
                const data = JSON.parse(message.payload) as Json;
                if (message.namespace === NS.heartbeat || message.namespace === NS.connection) continue;
                this.received.push(data);
                this.handle(socket, message.namespace, message.sourceId, data);
            }
        });
        socket.on("error", () => {});
        socket.on("close", () => {
            this.sockets = this.sockets.filter((open) => open !== socket);
        });
    }

    private send(socket: tls.TLSSocket, namespace: string, from: string, to: string, data: Json) {
        socket.write(encodeCastMessage({ sourceId: from, destinationId: to, namespace, payload: JSON.stringify(data) }));
    }

    private nextItemId = 1;

    /** The speaker numbers every song it is given, and never uses a number twice. */
    private take(items: Json[]): Json[] {
        return items.map((item) => ({ ...item, itemId: this.nextItemId++ }));
    }

    private receiverStatus(requestId = 0): Json {
        return {
            type: "RECEIVER_STATUS",
            requestId,
            status: {
                volume: { level: this.volume, muted: false },
                applications: this.appRunning ? [{ appId: PLAYER_APP, sessionId: "app-1", transportId: "web-1" }] : [],
            },
        };
    }

    private mediaStatus(requestId = 0): Json {
        return {
            type: "MEDIA_STATUS",
            requestId,
            status: [{
                mediaSessionId: 1,
                playerState: this.state,
                currentTime: this.time,
                currentItemId: this.items[this.current]?.itemId,
                media: this.items[this.current]?.media,
                // A speaker lists the songs it holds by the numbers it gave them.
                items: this.items.map((item) => ({ itemId: item.itemId })),
            }],
        };
    }

    private handle(socket: tls.TLSSocket, namespace: string, from: string, data: Json) {
        if (namespace === NS.receiver) {
            if (data.type === "LAUNCH") this.appRunning = true;
            if (data.type === "STOP") this.appRunning = false;
            if (data.type === "SET_VOLUME") this.volume = data.volume.level;
            this.send(socket, namespace, "receiver-0", from, this.receiverStatus(data.requestId));
            return;
        }
        if (namespace !== NS.media) return;
        if (data.type === "LOAD") {
            this.items = this.take(data.queueData.items);
            this.current = data.queueData.startIndex;
            this.time = data.currentTime;
            this.state = "BUFFERING";
        } else if (data.type === "QUEUE_INSERT") {
            this.items.push(...this.take(data.items));
        } else if (data.type === "QUEUE_REMOVE") {
            const playing = this.items[this.current];
            this.items = this.items.filter((item) => !data.itemIds.includes(item.itemId));
            this.current = Math.max(0, this.items.indexOf(playing));
        } else if (data.type === "QUEUE_UPDATE") {
            if (typeof data.jump === "number") {
                this.current = Math.min(this.items.length - 1, Math.max(0, this.current + data.jump));
                this.time = 0;
            }
        } else if (data.type === "SEEK") {
            this.time = data.currentTime;
        } else if (data.type === "PAUSE") {
            this.state = "PAUSED";
        } else if (data.type === "PLAY") {
            this.state = "PLAYING";
        }
        this.send(socket, namespace, "web-1", from, this.mediaStatus(data.requestId));
    }

    /** The speaker says on its own what it is doing (it started to play, it got further). */
    report(state: string, time: number) {
        this.state = state;
        this.time = time;
        for (const socket of this.sockets) this.send(socket, NS.media, "web-1", SENDER, this.mediaStatus());
    }

    /** Somebody stops the player on the speaker itself, or with another remote. */
    stopOnTheSpeaker() {
        this.appRunning = false;
        for (const socket of this.sockets) this.send(socket, NS.receiver, "receiver-0", SENDER, this.receiverStatus());
    }

    /** The requests of one kind the server made ("LOAD", "PAUSE", ...). */
    asked(type: string): Json[] {
        return this.received.filter((data) => data.type === type);
    }

    close() {
        for (const socket of this.sockets) socket.destroy();
        return new Promise<void>((resolve) => this.server.close(() => resolve()));
    }
}

/** A port on this machine that nothing listens on: a speaker that is switched off. */
export async function closedPort(): Promise<number> {
    const server = net.createServer();
    await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
    const { port } = server.address() as AddressInfo;
    await new Promise<void>((resolve) => server.close(() => resolve()));
    return port;
}

/** One speaker an administrator added by its address. */
export async function seedSpeakers() {
    await wipeSpeakers();
    await prisma.castDevice.create({
        data: { id: PHASE6.speaker, name: PHASE6.speakerName, host: "192.168.1.50", port: 8009, createdAt: CONTRACT_DATE },
    });
}

/** Points the added speaker at a stand-in on this machine, as if that were its address. */
export async function speakerAnswersAt(port: number) {
    await prisma.castDevice.update({ where: { id: PHASE6.speaker }, data: { host: "127.0.0.1", port } });
}

export async function wipeSpeakers() {
    await prisma.castDevice.deleteMany({});
}
