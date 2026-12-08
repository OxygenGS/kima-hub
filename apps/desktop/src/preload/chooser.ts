/** The chooser page's only way to the shell: five questions, each checked again on the other side. */
import { contextBridge, ipcRenderer } from "electron";
import { channel, type ChooserApi } from "../shared/chooser-api";

const api: ChooserApi = {
    state: () => ipcRenderer.invoke(channel("state")),
    find: (input, trust) => ipcRenderer.invoke(channel("find"), input, trust),
    open: (address, trust) => ipcRenderer.invoke(channel("open"), address, trust),
    remove: (address) => ipcRenderer.invoke(channel("remove"), address),
    set: (name, value) => ipcRenderer.invoke(channel("set"), name, value),
};

contextBridge.exposeInMainWorld("kimahub", api);
