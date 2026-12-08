/** The file a Linux desktop reads to start a program when someone signs in. */
export const AUTOSTART_FILE = "io.github.oxygengs.kimahub.desktop.desktop";

/** Quotes a path for the `Exec` line of a desktop entry. */
export function execQuote(path: string): string {
    return `"${path.replace(/(["`$\\])/g, "\\$1").replace(/%/g, "%%")}"`;
}

export function autostartEntry(program: string): string {
    return [
        "[Desktop Entry]",
        "Type=Application",
        "Name=Kima Hub",
        `Exec=${execQuote(program)} --hidden`,
        "Terminal=false",
        "X-GNOME-Autostart-enabled=true",
        "",
    ].join("\n");
}
