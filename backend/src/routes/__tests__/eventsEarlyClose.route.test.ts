/**
 * A client that disconnects while its SSE ticket is being looked up has
 * already fired 'close' before the stream registers for it. The stream must
 * notice and release its subscription instead of holding a slot forever.
 */
import { EventEmitter } from "events";

jest.mock("../../utils/logger", () => ({
    logger: { error: jest.fn(), warn: jest.fn(), info: jest.fn(), debug: jest.fn() },
}));
jest.mock("../../utils/redis", () => ({
    redisClient: { getdel: jest.fn(async () => "early-user") },
}));

import router from "../events";
import { eventBus } from "../../services/eventBus";

function fakeRes() {
    const res: any = new EventEmitter();
    Object.assign(res, {
        destroyed: false,
        writableEnded: false,
        writableLength: 0,
        writeHead: jest.fn(),
        flushHeaders: jest.fn(),
        write: jest.fn(() => true),
        end: jest.fn(() => { res.writableEnded = true; }),
        status: jest.fn(() => res),
        json: jest.fn(),
    });
    return res;
}

function run(req: any, res: any) {
    return new Promise<void>((resolve, reject) => {
        (router as any).handle(req, res, (err?: unknown) => (err ? reject(err) : resolve()));
        setTimeout(resolve, 50);
    });
}

it("releases the subscription when the client left during the ticket lookup", async () => {
    const req: any = Object.assign(new EventEmitter(), {
        method: "GET", url: "/?ticket=t1", query: { ticket: "t1" }, destroyed: true,
    });
    const res = fakeRes();
    res.destroyed = true;

    await run(req, res);

    expect(eventBus.connectionCount("early-user")).toBe(0);
});

it("keeps a live client subscribed until it closes", async () => {
    const req: any = Object.assign(new EventEmitter(), {
        method: "GET", url: "/?ticket=t2", query: { ticket: "t2" }, destroyed: false,
    });
    const res = fakeRes();

    await run(req, res);
    expect(eventBus.connectionCount("early-user")).toBe(1);

    req.emit("close");
    expect(eventBus.connectionCount("early-user")).toBe(0);
});
