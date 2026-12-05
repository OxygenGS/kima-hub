import dgram from "dgram";

/**
 * Finds Google Cast devices (Chromecasts, TVs and speakers with Chromecast built-in) with one mDNS query for
 * `_googlecast._tcp.local`, sent from an ephemeral port so devices answer by unicast (RFC 6762 §6.7).
 *
 * Multicast only reaches the container when it shares the host's network (`network_mode: host`). With
 * Docker's default bridge network the query finds nothing, and an admin adds devices by IP address.
 */

const MDNS_ADDRESS = "224.0.0.251";
const MDNS_PORT = 5353;
const SERVICE = "_googlecast._tcp.local";
const TYPE = { A: 1, PTR: 12, TXT: 16, SRV: 33 } as const;

export interface DiscoveredCastDevice {
    /** The device's own id from its TXT record, or host:port. */
    id: string;
    name: string;
    host: string;
    port: number;
    model: string | null;
}

function encodeName(name: string): Buffer {
    const parts = name.split(".").filter(Boolean).map((label) => {
        const data = Buffer.from(label, "utf8");
        return Buffer.concat([Buffer.from([data.length]), data]);
    });
    return Buffer.concat([...parts, Buffer.from([0])]);
}

export function buildCastQuery(): Buffer {
    const header = Buffer.alloc(12);
    header.writeUInt16BE(1, 4); // one question
    const question = Buffer.alloc(4);
    question.writeUInt16BE(TYPE.PTR, 0);
    question.writeUInt16BE(1, 2); // class IN
    return Buffer.concat([header, encodeName(SERVICE), question]);
}

/** Reads a (possibly compressed) DNS name; returns the name and the offset after it in the record. */
function readName(buf: Buffer, offset: number): [string, number] {
    const labels: string[] = [];
    let pos = offset;
    let end = -1;
    for (let jumps = 0; jumps < 32; jumps++) {
        if (pos >= buf.length) throw new Error("Truncated name");
        const len = buf[pos];
        if (len === 0) {
            return [labels.join("."), end === -1 ? pos + 1 : end];
        }
        if ((len & 0xc0) === 0xc0) {
            if (pos + 1 >= buf.length) throw new Error("Truncated pointer");
            if (end === -1) end = pos + 2;
            pos = ((len & 0x3f) << 8) | buf[pos + 1];
            continue;
        }
        if (pos + 1 + len > buf.length) throw new Error("Truncated label");
        labels.push(buf.toString("utf8", pos + 1, pos + 1 + len));
        pos += 1 + len;
    }
    throw new Error("Too many name pointers");
}

interface DnsRecord {
    name: string;
    type: number;
    data: Buffer;
    dataOffset: number;
}

export function parseDnsRecords(buf: Buffer): DnsRecord[] {
    if (buf.length < 12) return [];
    const qd = buf.readUInt16BE(4);
    const total = buf.readUInt16BE(6) + buf.readUInt16BE(8) + buf.readUInt16BE(10);
    let pos = 12;
    for (let i = 0; i < qd; i++) pos = readName(buf, pos)[1] + 4;
    const records: DnsRecord[] = [];
    for (let i = 0; i < total && pos < buf.length; i++) {
        const [name, after] = readName(buf, pos);
        if (after + 10 > buf.length) break;
        const type = buf.readUInt16BE(after);
        const length = buf.readUInt16BE(after + 8);
        const dataOffset = after + 10;
        if (dataOffset + length > buf.length) break;
        records.push({ name: name.toLowerCase(), type, data: buf.subarray(dataOffset, dataOffset + length), dataOffset });
        pos = dataOffset + length;
    }
    return records;
}

function parseTxt(data: Buffer): Record<string, string> {
    const out: Record<string, string> = {};
    let pos = 0;
    while (pos < data.length) {
        const len = data[pos];
        const entry = data.toString("utf8", pos + 1, pos + 1 + len);
        const eq = entry.indexOf("=");
        if (eq > 0) out[entry.slice(0, eq).toLowerCase()] = entry.slice(eq + 1);
        pos += 1 + len;
    }
    return out;
}

/** Turns one mDNS response into the Cast devices it describes. */
export function parseCastResponse(buf: Buffer): DiscoveredCastDevice[] {
    const records = parseDnsRecords(buf);
    const addresses = new Map<string, string>();
    for (const r of records) {
        if (r.type === TYPE.A && r.data.length === 4) addresses.set(r.name, Array.from(r.data).join("."));
    }
    const instances = new Set<string>();
    for (const r of records) {
        if (r.type === TYPE.PTR && r.name === SERVICE) instances.add(readName(buf, r.dataOffset)[0].toLowerCase());
        if ((r.type === TYPE.SRV || r.type === TYPE.TXT) && r.name.endsWith(`.${SERVICE}`)) instances.add(r.name);
    }
    const devices: DiscoveredCastDevice[] = [];
    for (const instance of instances) {
        const srv = records.find((r) => r.type === TYPE.SRV && r.name === instance);
        const txt = records.find((r) => r.type === TYPE.TXT && r.name === instance);
        if (!srv || srv.data.length < 7) continue;
        const port = srv.data.readUInt16BE(4);
        const target = readName(buf, srv.dataOffset + 6)[0].toLowerCase();
        const host = addresses.get(target);
        if (!host) continue;
        const info = txt ? parseTxt(txt.data) : {};
        devices.push({
            id: info.id || `${host}:${port}`,
            name: info.fn || instance.replace(`.${SERVICE}`, ""),
            host,
            port,
            model: info.md || null,
        });
    }
    return devices;
}

/** Sends one query and collects answers for `timeoutMs`. Never throws; an unusable network finds nothing. */
export function discoverCastDevices(timeoutMs = 2500): Promise<DiscoveredCastDevice[]> {
    return new Promise((resolve) => {
        const found = new Map<string, DiscoveredCastDevice>();
        let socket: dgram.Socket;
        try {
            socket = dgram.createSocket({ type: "udp4", reuseAddr: true });
        } catch {
            resolve([]);
            return;
        }
        const finish = () => {
            try {
                socket.close();
            } catch {
                /* already closed */
            }
            resolve(Array.from(found.values()));
        };
        const timer = setTimeout(finish, timeoutMs);
        socket.on("error", () => {
            clearTimeout(timer);
            finish();
        });
        socket.on("message", (msg) => {
            try {
                for (const device of parseCastResponse(msg)) found.set(device.id, device);
            } catch {
                /* ignore a malformed packet from the network */
            }
        });
        socket.bind(0, () => {
            socket.send(buildCastQuery(), MDNS_PORT, MDNS_ADDRESS, (err) => {
                if (err) {
                    clearTimeout(timer);
                    finish();
                }
            });
        });
    });
}
