/**
 * Which certificates the shell accepts: what the system trusts, plus exactly one certificate per
 * server that the person accepted after seeing its fingerprint. There is no way to make it accept
 * everything: without a pin for the host, the judgement is the system's own.
 */
import { X509Certificate } from "node:crypto";
import type { Session } from "electron";
import type { ShownCertificate } from "../shared/probe";

const hostOf = (address: string) => new URL(address).hostname.replace(/^\[|\]$/g, "").toLowerCase();

export function describeCertificate(pem: string): ShownCertificate | null {
    try {
        const certificate = new X509Certificate(pem);
        const until = Date.parse(certificate.validTo);
        return {
            sha256: certificate.fingerprint256.replace(/:/g, "").toLowerCase(),
            names: (certificate.subjectAltName ?? "")
                .split(",")
                .map((entry) => entry.trim().replace(/^(DNS|IP Address):/, ""))
                .filter((name) => name.length > 0)
                .slice(0, 12),
            validUntil: Number.isNaN(until) ? null : until,
        };
    } catch {
        return null;
    }
}

export class Trust {
    /** host → pins accepted for it: the saved one, and one the person accepted a moment ago. */
    private readonly pins = new Map<string, Set<string>>();
    private readonly offered = new Map<string, string>();
    private saved = new Map<string, string>();
    private readonly seen = new Map<string, ShownCertificate>();
    private readonly viaPin = new Map<string, string>();

    /** The pins of the saved servers. Replaces what was saved before. */
    setSaved(servers: { address: string; pin?: string }[]): void {
        this.saved = new Map();
        for (const server of servers) if (server.pin) this.saved.set(hostOf(server.address), server.pin);
        this.rebuild();
    }

    /** A certificate the person accepted just now, for a server that is not saved yet. */
    offer(address: string, pin: string): void {
        this.offered.set(hostOf(address), pin);
        this.rebuild();
    }

    private rebuild(): void {
        this.pins.clear();
        for (const source of [this.saved, this.offered]) {
            for (const [host, pin] of source) this.pins.set(host, (this.pins.get(host) ?? new Set()).add(pin));
        }
    }

    /**
     * Whether this certificate is the one accepted for the host. The window asks this when the engine
     * reports a certificate error: the engine remembers its judgements, so a certificate it refused
     * before the person accepted it would otherwise stay refused until the next start.
     */
    accepts(url: string, pem: string): boolean {
        try {
            const shown = describeCertificate(pem);
            return shown !== null && this.pins.get(hostOf(url))?.has(shown.sha256) === true;
        } catch {
            return false;
        }
    }

    hasSavedPin(address: string): boolean {
        return this.saved.has(hostOf(address));
    }

    /** The certificate the host presented last, whether or not it was accepted. */
    certificateOf(address: string): ShownCertificate | null {
        return this.seen.get(hostOf(address)) ?? null;
    }

    /** The pin the last connection to this host needed, or undefined when the system trusted it. */
    pinInUse(address: string): string | undefined {
        return this.viaPin.get(hostOf(address));
    }

    install(session: Session): void {
        session.setCertificateVerifyProc((request, callback) => {
            const host = request.hostname.replace(/^\[|\]$/g, "").toLowerCase();
            const shown = describeCertificate(request.certificate.data);
            if (shown) this.seen.set(host, shown);
            if (request.verificationResult === "net::OK") {
                this.viaPin.delete(host);
                callback(-3);
            } else if (shown && this.pins.get(host)?.has(shown.sha256)) {
                this.viaPin.set(host, shown.sha256);
                callback(0);
            } else {
                callback(-3);
            }
        });
    }
}
