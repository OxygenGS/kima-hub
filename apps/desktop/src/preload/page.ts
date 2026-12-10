/**
 * Runs in every page of the server before the page's own scripts. It gives the page no way to the
 * system: no bridge and no message channel. It only remembers the media handlers the page registers
 * for itself (the ones media keys use), so the tray's and the mini player's play, pause, next and
 * previous can press the same buttons, and it leaves a second function that reads back what the
 * page told the system's media overlay (title, artist, cover). Both are called by the shell; neither
 * does anything a page could not already do itself, and the page cannot call the shell.
 *
 * In a window of a linked computer (the shell says so with `--kimahub-linked`) it also removes any
 * sign-in token an earlier sign-in in this window left in the page's storage: the key in the
 * system's keychain is the sign-in now, and no credential stays behind in a plain file.
 */
import { contextBridge } from "electron";
import { TOKEN_SHAPE } from "../shared/link";

if (process.argv.includes("--kimahub-linked")) {
    contextBridge.executeInMainWorld({
        func: (shape: string) => {
            const token = new RegExp(shape);
            for (const kind of ["localStorage", "sessionStorage"] as const) {
                try {
                    const storage = window[kind];
                    const names: string[] = [];
                    for (let at = 0; at < storage.length; at += 1) {
                        const name = storage.key(at);
                        if (name !== null && token.test(storage.getItem(name) ?? "")) names.push(name);
                    }
                    for (const name of names) storage.removeItem(name);
                } catch {
                    // A page without storage holds no token either.
                }
            }
        },
        args: [TOKEN_SHAPE],
    });
}

contextBridge.executeInMainWorld({
    func: () => {
        const session = navigator.mediaSession;
        if (!session) return;
        const handlers = new Map<string, MediaSessionActionHandler>();
        const register = session.setActionHandler.bind(session);
        session.setActionHandler = (action, handler) => {
            if (handler) handlers.set(action, handler);
            else handlers.delete(action);
            register(action, handler);
        };
        Object.defineProperty(window, "__kimahubTransport", {
            enumerable: false,
            value: (wanted: string): boolean => {
                const action = wanted === "toggle" ? (session.playbackState === "playing" ? "pause" : "play") : wanted;
                const handler = handlers.get(action);
                if (!handler) return false;
                handler({ action: action as MediaSessionAction });
                return true;
            },
        });
        Object.defineProperty(window, "__kimahubNowPlaying", {
            enumerable: false,
            value: (): { title: string; artist: string; artwork: string; state: string } | null => {
                const metadata = session.metadata;
                if (!metadata) return null;
                // The last picture is the largest the page offers.
                const picture = metadata.artwork.length > 0 ? metadata.artwork[metadata.artwork.length - 1] : undefined;
                return { title: String(metadata.title ?? ""), artist: String(metadata.artist ?? ""), artwork: String(picture?.src ?? ""), state: String(session.playbackState) };
            },
        });
    },
});
