/**
 * The Google Cast v2 wire format, without a protobuf dependency. Every message on a Cast device's TLS
 * socket (port 8009) is a 4-byte big-endian length followed by a CastMessage protobuf:
 *
 *   1 protocol_version (enum, 0 = CASTV2_1_0)   2 source_id (string)   3 destination_id (string)
 *   4 namespace (string)   5 payload_type (enum, 0 = STRING)   6 payload_utf8 (string)
 *
 * Kima only sends and reads JSON (STRING) payloads.
 */

export interface CastMessage {
    sourceId: string;
    destinationId: string;
    namespace: string;
    payload: string;
}

function varint(value: number): Buffer {
    const bytes: number[] = [];
    let v = value >>> 0;
    while (v > 0x7f) {
        bytes.push((v & 0x7f) | 0x80);
        v >>>= 7;
    }
    bytes.push(v);
    return Buffer.from(bytes);
}

function stringField(field: number, value: string): Buffer {
    const data = Buffer.from(value, "utf8");
    return Buffer.concat([varint((field << 3) | 2), varint(data.length), data]);
}

function enumField(field: number, value: number): Buffer {
    return Buffer.concat([varint(field << 3), varint(value)]);
}

/** One framed CastMessage, ready to write to the socket. */
export function encodeCastMessage(message: CastMessage): Buffer {
    const body = Buffer.concat([
        enumField(1, 0),
        stringField(2, message.sourceId),
        stringField(3, message.destinationId),
        stringField(4, message.namespace),
        enumField(5, 0),
        stringField(6, message.payload),
    ]);
    const header = Buffer.alloc(4);
    header.writeUInt32BE(body.length, 0);
    return Buffer.concat([header, body]);
}

function readVarint(buf: Buffer, offset: number): [number, number] {
    let result = 0;
    let shift = 0;
    let pos = offset;
    for (;;) {
        if (pos >= buf.length) throw new Error("Truncated varint");
        const byte = buf[pos++];
        result += (byte & 0x7f) * 2 ** shift;
        if ((byte & 0x80) === 0) return [result, pos];
        shift += 7;
        if (shift > 49) throw new Error("Varint too long");
    }
}

/** Decodes one CastMessage body (without the length prefix). Binary payloads come back as an empty string. */
export function decodeCastMessage(body: Buffer): CastMessage {
    const message: CastMessage = { sourceId: "", destinationId: "", namespace: "", payload: "" };
    let pos = 0;
    while (pos < body.length) {
        const [key, afterKey] = readVarint(body, pos);
        const field = Math.floor(key / 8);
        const wire = key & 7;
        pos = afterKey;
        if (wire === 0) {
            pos = readVarint(body, pos)[1];
        } else if (wire === 2) {
            const [length, afterLength] = readVarint(body, pos);
            const end = afterLength + length;
            if (end > body.length) throw new Error("Truncated field");
            const value = body.toString("utf8", afterLength, end);
            if (field === 2) message.sourceId = value;
            else if (field === 3) message.destinationId = value;
            else if (field === 4) message.namespace = value;
            else if (field === 6) message.payload = value;
            pos = end;
        } else if (wire === 5) {
            pos += 4;
        } else if (wire === 1) {
            pos += 8;
        } else {
            throw new Error(`Unsupported wire type ${wire}`);
        }
    }
    return message;
}

/** A device message is at most 64 KiB per the Cast spec; a larger length means a broken stream. */
export const MAX_CAST_MESSAGE_BYTES = 64 * 1024;

/** Splits a TCP byte stream into CastMessage bodies, keeping a partial frame for the next chunk. */
export class CastFrameReader {
    private buffer: Buffer = Buffer.alloc(0);

    push(chunk: Buffer): CastMessage[] {
        this.buffer = this.buffer.length ? Buffer.concat([this.buffer, chunk]) : chunk;
        const messages: CastMessage[] = [];
        while (this.buffer.length >= 4) {
            const length = this.buffer.readUInt32BE(0);
            if (length > MAX_CAST_MESSAGE_BYTES) throw new Error(`Cast message too large (${length} bytes)`);
            if (this.buffer.length < 4 + length) break;
            messages.push(decodeCastMessage(this.buffer.subarray(4, 4 + length)));
            this.buffer = this.buffer.subarray(4 + length);
        }
        return messages;
    }
}

export const NS = {
    connection: "urn:x-cast:com.google.cast.tp.connection",
    heartbeat: "urn:x-cast:com.google.cast.tp.heartbeat",
    receiver: "urn:x-cast:com.google.cast.receiver",
    media: "urn:x-cast:com.google.cast.media",
} as const;

/** Google's Default Media Receiver: plays a URL with metadata and a queue, no app registration needed. */
export const DEFAULT_MEDIA_RECEIVER = "CC1AD845";
