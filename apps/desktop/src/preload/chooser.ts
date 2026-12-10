/** The chooser page's only way to the shell: eight questions, each checked again on the other side. */
import { contextBridge, ipcRenderer } from "electron";
import { channel, type ChooserApi } from "../shared/chooser-api";

const api: ChooserApi = {
    state: () => ipcRenderer.invoke(channel("state")),
    find: (input, trust) => ipcRenderer.invoke(channel("find"), input, trust),
    open: (address, trust, inWindow) => ipcRenderer.invoke(channel("open"), address, trust, inWindow === true),
    remove: (address) => ipcRenderer.invoke(channel("remove"), address),
    set: (name, value) => ipcRenderer.invoke(channel("set"), name, value),
    offer: () => ipcRenderer.invoke(channel("offer")),
    link: (address, code, deviceName, trust) => ipcRenderer.invoke(channel("link"), address, code, deviceName, trust),
    cancel: () => ipcRenderer.invoke(channel("cancel")),
};

contextBridge.exposeInMainWorld("kimahub", api);
