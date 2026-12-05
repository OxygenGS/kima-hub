/** `lan:<ip>` device ids are only accepted for hosts a network scan actually found. */
jest.mock("../../../utils/db", () => ({
    prisma: { castDevice: { findMany: jest.fn().mockResolvedValue([]) } },
}));
jest.mock("../castDiscovery", () => ({ discoverCastDevices: jest.fn().mockResolvedValue([]) }));
jest.mock("../castScan", () => ({
    castDeviceName: jest.fn(),
    homeNetworksFromHints: jest.fn().mockReturnValue(["192.168.1"]),
    rememberedNetworks: jest.fn().mockReturnValue([]),
    scanHomeNetworks: jest.fn().mockResolvedValue([{ host: "192.168.1.20", name: "Soundbar" }]),
    scanCommonHomeNetworks: jest.fn().mockResolvedValue([]),
}));

import { findCastDevice, forgetScannedHosts, listCastDevices } from "../castDevices";

beforeEach(() => forgetScannedHosts());

it("refuses a lan: id for an address no scan found", async () => {
    expect(await findCastDevice("lan:192.168.1.77")).toBeNull();
});

it("accepts a lan: id for a host a scan found, and keeps it across other listings", async () => {
    await listCastDevices(false, ["192.168.1.5"]);
    expect(await findCastDevice("lan:192.168.1.20")).toMatchObject({ host: "192.168.1.20", name: "Soundbar" });
    expect(await findCastDevice("lan:192.168.1.21")).toBeNull();
});
