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
