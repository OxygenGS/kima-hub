import { CastFrameReader, decodeCastMessage, encodeCastMessage, MAX_CAST_MESSAGE_BYTES } from "../castProtocol";
import { buildCastQuery, parseCastResponse } from "../castDiscovery";
import { isPrivateAddress } from "../castDevices";

describe("Cast v2 framing", () => {
    const message = {
        sourceId: "sender-kima", destinationId: "receiver-0",
        namespace: "urn:x-cast:com.google.cast.receiver",
        payload: JSON.stringify({ type: "LAUNCH", appId: "CC1AD845", requestId: 1, note: "ünïcode ".repeat(40) }),
    };

    it("round-trips a message through the length-prefixed protobuf", () => {
        const framed = encodeCastMessage(message);
        expect(framed.readUInt32BE(0)).toBe(framed.length - 4);
        expect(decodeCastMessage(framed.subarray(4))).toEqual(message);
    });

    it("matches the protobuf bytes a reference encoder produces", () => {
        const small = encodeCastMessage({ sourceId: "a", destinationId: "b", namespace: "c", payload: "{}" });
        // 08 00 | 12 01 'a' | 1a 01 'b' | 22 01 'c' | 28 00 | 32 02 '{}'
        expect(small.subarray(4).toString("hex")).toBe("0800120161" + "1a0162" + "220163" + "2800" + "32027b7d");
    });

    it("reassembles messages split across and packed into TCP chunks", () => {
        const a = encodeCastMessage(message);
        const b = encodeCastMessage({ ...message, payload: '{"type":"PING"}' });
        const stream = Buffer.concat([a, b]);
        const reader = new CastFrameReader();
        const out = [
            ...reader.push(stream.subarray(0, 3)),
            ...reader.push(stream.subarray(3, a.length + 5)),
            ...reader.push(stream.subarray(a.length + 5)),
        ];
        expect(out.map((m) => m.payload)).toEqual([message.payload, '{"type":"PING"}']);
    });

    it("refuses an absurd frame length instead of buffering forever", () => {
        const header = Buffer.alloc(4);
        header.writeUInt32BE(MAX_CAST_MESSAGE_BYTES + 1, 0);
        expect(() => new CastFrameReader().push(header)).toThrow(/too large/);
    });
});

function name(n: string) {
    return Buffer.concat([...n.split(".").map((l) => Buffer.concat([Buffer.from([l.length]), Buffer.from(l)])), Buffer.from([0])]);
}
function record(rname: Buffer, type: number, data: Buffer) {
    const head = Buffer.alloc(10);
    head.writeUInt16BE(type, 0);
    head.writeUInt16BE(1, 2);
    head.writeUInt32BE(120, 4);
    head.writeUInt16BE(data.length, 8);
    return Buffer.concat([rname, head, data]);
}

describe("Cast discovery", () => {
    it("asks for _googlecast._tcp.local PTR records", () => {
        const q = buildCastQuery();
        expect(q.readUInt16BE(4)).toBe(1);
        expect(q.includes(Buffer.from("_googlecast"))).toBe(true);
        expect(q.readUInt16BE(q.length - 4)).toBe(12);
    });

    it("reads name, address and port from a device's answer, with name compression", () => {
        const header = Buffer.alloc(12);
        header.writeUInt16BE(0x8400, 2);
        header.writeUInt16BE(1, 6); // one answer
        header.writeUInt16BE(3, 10); // three additional records
        const service = name("_googlecast._tcp.local");
        const serviceOffset = 12; // where the answer's owner name starts
        const instance = Buffer.concat([name("Soundbar-abc").subarray(0, -1), Buffer.from([0xc0, serviceOffset])]);
        const ptr = record(service, 12, instance);
        const instanceOffset = 12 + service.length + 10;
        const pointerToInstance = Buffer.from([0xc0, instanceOffset]);
        const srvData = Buffer.concat([Buffer.from([0, 0, 0, 0, 0x1f, 0x49]), name("abc.local")]);
        const txt = Buffer.concat(["id=abc123", "fn=Living room soundbar", "md=Samsung Soundbar"].map((e) => Buffer.concat([Buffer.from([e.length]), Buffer.from(e)])));
        const packet = Buffer.concat([
            header, ptr,
            record(pointerToInstance, 33, srvData),
            record(pointerToInstance, 16, txt),
            record(name("abc.local"), 1, Buffer.from([192, 168, 1, 50])),
        ]);
        expect(parseCastResponse(packet)).toEqual([
            { id: "abc123", name: "Living room soundbar", host: "192.168.1.50", port: 8009, model: "Samsung Soundbar" },
        ]);
    });

    it("ignores garbage without throwing", () => {
        expect(() => parseCastResponse(Buffer.from([1, 2, 3]))).not.toThrow();
    });
});

describe("isPrivateAddress", () => {
    it.each(["192.168.1.20", "10.0.0.5", "172.16.0.1", "172.31.255.1", "169.254.1.1", "100.64.0.1", "fd12:3456::1", "fe80::1"])(
        "accepts home-network address %s", (a) => expect(isPrivateAddress(a)).toBe(true));
    it.each(["8.8.8.8", "172.32.0.1", "127.0.0.1", "0.0.0.0", "169.255.0.1", "2001:db8::1", "::1", "example.com"])(
        "refuses %s", (a) => expect(isPrivateAddress(a)).toBe(false));
});
