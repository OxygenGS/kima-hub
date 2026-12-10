/** The keys a browser gives for free and a bare window does not. */
export type Shortcut = "reload" | "hard-reload" | "zoom-in" | "zoom-out" | "zoom-reset" | "fullscreen" | "back" | "forward" | "mini";

export interface Keys {
    type: string;
    key: string;
    control: boolean;
    meta: boolean;
    alt: boolean;
    shift: boolean;
}

export function shortcutFor(input: Keys, mac: boolean): Shortcut | null {
    if (input.type !== "keyDown") return null;
    const command = mac ? input.meta && !input.control : input.control && !input.meta;
    const key = input.key.toLowerCase();
    if (!input.alt && !command) {
        if (key === "f5") return input.shift ? "hard-reload" : "reload";
        if (key === "f11" && !mac) return "fullscreen";
        return null;
    }
    if (command && !input.alt) {
        // The mini player: Ctrl+Shift+M, or Cmd+Shift+M on a Mac. A plain M stays the page's own (mute).
        if (key === "m") return input.shift ? "mini" : null;
        if (key === "r") return input.shift ? "hard-reload" : "reload";
        if (key === "=" || key === "+") return "zoom-in";
        if (key === "-") return "zoom-out";
        if (key === "0") return "zoom-reset";
        if (mac && key === "[") return "back";
        if (mac && key === "]") return "forward";
        return null;
    }
    if (input.alt && !command && !mac) {
        if (key === "arrowleft") return "back";
        if (key === "arrowright") return "forward";
    }
    return null;
}
