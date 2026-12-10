/**
 * What the device-link page hands to an app: the QR code's content, and the link that opens an
 * app already installed on the device showing the page.
 */

/**
 * The QR code. Its content is unchanged since the first apps that read it, so nothing that scans it
 * today breaks; the Kima Hub app's scanner reads the same form.
 */
export function deviceLinkQrValue(serverUrl: string, code: string): string {
    return `kima://link?code=${code}&server=${encodeURIComponent(serverUrl)}`;
}

/** Opens the Kima Hub app on this device, with the server and the code filled in. */
export function openInAppUrl(serverUrl: string, code: string): string {
    return `kimahub://link?server=${encodeURIComponent(serverUrl)}&code=${encodeURIComponent(code)}`;
}

/**
 * A phone cannot scan its own screen, so there the page offers the link instead. Only Android for
 * now: that is the one platform with an app that takes the link.
 */
export function canOpenInApp(userAgent: string): boolean {
    return /Android/i.test(userAgent);
}

/**
 * What an approval sends along. The pairing number names the device the person was looking at, so
 * the approval is for that one or for none. The choice to give administrator rights is sent only
 * when the server offered it for this device, and then always as it stands: off unless switched on.
 * Null when there is nothing to send, which is the request older servers know.
 */
export function approvalBody(
    pairingNumber: string | null,
    offered: boolean,
    chosen: boolean,
): { pairingNumber?: string; adminRights?: boolean } | null {
    if (!pairingNumber && !offered) return null;
    return {
        ...(pairingNumber ? { pairingNumber } : {}),
        ...(offered ? { adminRights: chosen } : {}),
    };
}

/** The apps that link themselves as a device. */
const INSTALLED_APPS = ["android", "desktop"];

/**
 * Whether a key in the device list is an installed app's that was given administrator rights. A
 * key made by hand is not marked: it has always had the rights of its account.
 */
export function hasAdminRights(key: { scope?: string | null; clientType?: string | null }): boolean {
    return key.scope === "full" && !!key.clientType && INSTALLED_APPS.includes(key.clientType);
}
