/**
 * Runs in every page of the server before the page's own scripts. It gives the page no way to the
 * system: no bridge and no message channel. It only remembers the media handlers the page registers
 * for itself (the ones media keys use), so the tray's play, pause, next and previous can press the
 * same buttons. The one function it leaves behind does nothing a page could not already do itself.
 */
import { contextBridge } from "electron";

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
    },
});
