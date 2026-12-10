/** The mini player's only way to the shell: what is playing, and its buttons. Each is checked again on the other side. */
import { contextBridge, ipcRenderer } from "electron";
import { MINI_NOW, MINI_PRESS, MINI_STATE, readMiniNow, type MiniApi } from "../shared/mini-api";

const api: MiniApi = {
    state: () => ipcRenderer.invoke(MINI_STATE),
    press: (action) => ipcRenderer.invoke(MINI_PRESS, action),
    onNow: (listener) => {
        ipcRenderer.on(MINI_NOW, (_event, now: unknown) => listener(readMiniNow(now)));
    },
};

contextBridge.exposeInMainWorld("kimahubMini", api);
