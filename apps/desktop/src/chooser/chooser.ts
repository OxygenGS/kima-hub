/**
 * The server chooser: type an address, see what the shell found there, and decide. Everything is
 * drawn with text nodes; nothing a server says is ever read as markup.
 */
import { display } from "../shared/address";
import type { ChooserApi, ChooserState, FindResult, SettingName } from "../shared/chooser-api";
import type { ShownCertificate } from "../shared/probe";
import { fill, type Strings } from "../shared/strings";

declare global {
    interface Window {
        kimahub: ChooserApi;
    }
}

type View =
    | { kind: "form"; typed: string; error: string | null }
    | { kind: "busy" }
    | { kind: "plain"; address: string; home: boolean }
    | { kind: "certificate"; typed: string; address: string; certificate: ShownCertificate; changed: boolean }
    | { kind: "unreachable"; address: string };

const api = window.kimahub;
const root = document.getElementById("app") as HTMLElement;
let state: ChooserState;
let t: Strings;
/** The certificate accepted on the way to the server now being opened. */
let accepted: string | undefined;

function el<K extends keyof HTMLElementTagNameMap>(tag: K, options: { text?: string; class?: string; id?: string } = {}, children: Node[] = []): HTMLElementTagNameMap[K] {
    const node = document.createElement(tag);
    if (options.text !== undefined) node.textContent = options.text;
    if (options.class) node.className = options.class;
    if (options.id) node.id = options.id;
    node.append(...children);
    return node;
}

function button(label: string, kind: "primary" | "quiet" | "danger", id: string, action: () => void): HTMLButtonElement {
    const node = el("button", { text: label, class: kind, id });
    node.type = "button";
    node.addEventListener("click", action);
    return node;
}

function header(title: string): Node[] {
    const logo = el("img", { class: "logo" });
    logo.src = "icons/window.png";
    logo.alt = "";
    return [logo, el("h1", { text: title })];
}

function footer(): Node {
    return el("footer", { text: fill(t.desktop_version, { version: state.version }) });
}

function messageFor(result: FindResult): string {
    switch (result.kind) {
        case "problem":
            return { empty: t.error_address_empty, invalid: t.error_address_invalid, scheme: t.error_address_scheme, credentials: t.error_address_credentials }[result.problem];
        case "unreachable":
            return t.error_unreachable;
        case "incompatible":
            if (result.why.kind === "not-kima") return t.error_not_kima;
            if (result.why.kind === "app-too-old") return t.error_app_too_old;
            return result.why.serverVersion
                ? fill(t.error_server_too_old_version, { version: result.why.serverVersion, required: state.requiredServer })
                : fill(t.error_server_too_old, { required: state.requiredServer });
        case "untrusted":
            return t.cert_unreadable;
        default:
            return t.error_unexpected_answer;
    }
}

/** What to show after the shell looked at an address. `typed` is what to put back in the field. */
async function settle(result: FindResult, typed: string): Promise<void> {
    if (result.kind === "found") {
        // The warning about http is given once, when the server is added; not on every return to it.
        const known = state.servers.some((server) => server.address === result.address);
        if (result.exposure === "encrypted" || known) return open(result.address);
        return draw({ kind: "plain", address: result.address, home: result.exposure === "plain-home" });
    }
    if (result.kind === "untrusted" && result.certificate) {
        return draw({ kind: "certificate", typed, address: result.address, certificate: result.certificate, changed: result.changed });
    }
    draw({ kind: "form", typed, error: messageFor(result) });
}

async function look(typed: string): Promise<void> {
    draw({ kind: "busy" });
    try {
        await settle(await api.find(typed, accepted), typed);
    } catch {
        draw({ kind: "form", typed, error: t.error_unexpected_answer });
    }
}

async function open(address: string): Promise<void> {
    draw({ kind: "busy" });
    try {
        const result = await api.open(address, accepted);
        // On success the shell closes this window; anything else is shown here.
        if (result.kind !== "found") draw({ kind: "form", typed: display(address), error: messageFor(result) });
    } catch {
        draw({ kind: "form", typed: display(address), error: t.error_unexpected_answer });
    }
}

function settingsList(): Node {
    const list = el("div", { class: "settings" });
    const add = (name: SettingName, label: string) => {
        const box = el("input", { id: `setting-${name}` });
        box.type = "checkbox";
        box.checked = state.settings[name];
        box.addEventListener("change", async () => {
            state = await api.set(name, box.checked);
            box.checked = state.settings[name];
        });
        list.append(el("label", {}, [box, document.createTextNode(label)]));
    };
    add("closeToTray", t.desktop_close_to_tray);
    if (state.canStartAtLogin) add("startAtLogin", t.desktop_start_at_login);
    if (state.canUpdate) add("checkUpdates", t.desktop_check_updates);
    return list;
}

function draw(view: View): void {
    const parts: Node[] = [];
    if (view.kind === "busy") {
        parts.push(...header(t.connect_title), el("div", { class: "busy", id: "busy" }, [el("div", { class: "spinner" }), el("span", { text: t.connect_checking })]));
    } else if (view.kind === "form") {
        accepted = undefined;
        const input = el("input", { id: "address" });
        input.type = "text";
        input.value = view.typed;
        input.placeholder = "music.example.org";
        input.autocomplete = "off";
        input.spellcheck = false;
        const form = el("form", { class: "card" }, [
            el("label", { class: "field" }, [document.createTextNode(t.connect_server_address), input]),
            ...(view.error ? [el("p", { class: "error", id: "error", text: view.error })] : []),
            el("div", { class: "row" }, [button(t.desktop_connect, "primary", "connect", () => void look(input.value))]),
        ]);
        form.addEventListener("submit", (event) => {
            event.preventDefault();
            void look(input.value);
        });
        parts.push(...header(t.connect_title), el("p", { text: t.desktop_connect_intro }), form);
        if (state.servers.length > 0) {
            const list = el("ul", { class: "servers", id: "servers" });
            for (const server of state.servers) {
                const openIt = el("button", { class: "open" }, [
                    el("span", { text: server.name || display(server.address) }),
                    el("small", { text: display(server.address) }),
                ]);
                openIt.type = "button";
                openIt.addEventListener("click", () => void look(display(server.address)));
                const removeIt = button(t.action_remove, "danger", "", async () => {
                    state = await api.remove(server.address);
                    draw({ kind: "form", typed: "", error: null });
                });
                list.append(el("li", {}, [openIt, removeIt]));
            }
            parts.push(el("h2", { text: t.desktop_your_servers }), list);
        }
        parts.push(settingsList());
        queueMicrotask(() => input.focus());
    } else if (view.kind === "plain") {
        const body = fill(view.home ? t.http_home_body : t.http_internet_body, { address: display(view.address) });
        parts.push(
            ...header(t.http_title),
            el("p", { id: "plain-body", text: body }),
            el("div", { class: "row" }, [
                button(t.http_continue, view.home ? "primary" : "danger", "continue", () => void open(view.address)),
                button(t.action_back, "quiet", "back", () => draw({ kind: "form", typed: display(view.address), error: null })),
            ]),
        );
    } else if (view.kind === "certificate") {
        const { certificate } = view;
        const body = fill(view.changed ? t.cert_changed_body : t.cert_body, { address: display(view.address) });
        const details: Node[] = [
            el("p", { text: t.cert_fingerprint }),
            el("p", { class: "fingerprint", id: "fingerprint", text: (certificate.sha256.toUpperCase().match(/.{2}/g) ?? []).join(":") }),
        ];
        if (certificate.names.length > 0) details.push(el("p", { text: fill(t.cert_names, { names: certificate.names.join(", ") }) }));
        if (certificate.validUntil !== null) {
            const date = new Intl.DateTimeFormat(state.language, { dateStyle: "long" }).format(new Date(certificate.validUntil));
            details.push(el("p", { text: fill(t.cert_valid_until, { date }) }));
        }
        parts.push(
            ...header(t.cert_title),
            el("p", { id: "cert-body", text: body }),
            el("div", { class: "card" }, details),
            el("div", { class: "row" }, [
                button(t.cert_trust, "primary", "trust", () => {
                    accepted = certificate.sha256;
                    void look(view.typed);
                }),
                button(t.action_cancel, "quiet", "cancel", () => draw({ kind: "form", typed: view.typed, error: null })),
            ]),
        );
    } else {
        parts.push(
            ...header(t.notice_unreachable),
            el("p", { id: "unreachable-body", text: fill(t.desktop_unreachable_body, { address: display(view.address) }) }),
            el("div", { class: "row" }, [
                button(t.action_retry, "primary", "retry", () => void retry(view.address)),
                button(t.link_other_server, "quiet", "other", () => draw({ kind: "form", typed: "", error: null })),
            ]),
        );
    }
    parts.push(footer());
    root.replaceChildren(...parts);
}

/** Looks again at a server that could not be shown. Still silent: the same page, so Retry stays in reach. */
async function retry(address: string): Promise<void> {
    draw({ kind: "busy" });
    try {
        const result = await api.find(display(address), accepted);
        if (result.kind === "unreachable") draw({ kind: "unreachable", address });
        else await settle(result, display(address));
    } catch {
        draw({ kind: "unreachable", address });
    }
}

void api.state().then((first) => {
    state = first;
    t = first.strings;
    document.documentElement.lang = first.language;
    if (first.unreachable && first.lookAgain) void retry(first.unreachable);
    else if (first.unreachable) draw({ kind: "unreachable", address: first.unreachable });
    else draw({ kind: "form", typed: "", error: null });
});
