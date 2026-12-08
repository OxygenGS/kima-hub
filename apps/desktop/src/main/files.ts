import fs from "node:fs";
import path from "node:path";
import { readSettings, type Settings } from "../shared/settings";

export class SettingsFile {
    constructor(private readonly file: string) {}

    read(): Settings {
        try {
            return readSettings(fs.readFileSync(this.file, "utf8"));
        } catch {
            return readSettings(null);
        }
    }

    /** Written beside the file and moved over it, so a crash never leaves half a file. */
    write(settings: Settings): void {
        try {
            fs.mkdirSync(path.dirname(this.file), { recursive: true });
            const beside = `${this.file}.new`;
            fs.writeFileSync(beside, `${JSON.stringify(settings, null, 2)}\n`, { mode: 0o600 });
            fs.renameSync(beside, this.file);
        } catch (error) {
            console.error("Could not save the settings:", error instanceof Error ? error.message : error);
        }
    }
}
