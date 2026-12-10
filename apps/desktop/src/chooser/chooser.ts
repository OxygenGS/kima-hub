/**
 * The server chooser: type an address, see what the shell found there, and decide. Everything is
 * drawn with text nodes; nothing a server says is ever read as markup.
 */
import { display } from "../shared/address";
import type { ChooserApi, ChooserState, FindResult, LinkOffer, LinkResult, SettingName, SignInNotice } from "../shared/chooser-api";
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
    | { kind: "unreachable"; address: string }
    /** How to sign in on a server: link this computer, or sign in in the window. */
    | { kind: "signin"; address: string; notice: SignInNotice; offer: LinkOffer }
    | { kind: "link"; address: string; offer: LinkOffer; code: string; name: string; error: string | null }
    | { kind: "waiting"; address: string; offer: LinkOffer };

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
        if (result.exposure === "encrypted" || known) return arrive(result.address);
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

/** A server the shell found. One that is known opens as it was left; a new one asks how to sign in. */
async function arrive(address: string): Promise<void> {
    if (state.servers.some((server) => server.address === address)) return open(address);
    return askSignIn(address, null);
}

async function askSignIn(address: string, notice: SignInNotice): Promise<void> {
    draw({ kind: "busy" });
    try {
        draw({ kind: "signin", address, notice, offer: await api.offer() });
    } catch {
        draw({ kind: "form", typed: display(address), error: t.error_unexpected_answer });
    }
}

/** The link screen, with a new pairing number each time it is shown. */
async function askCode(address: string, error: string | null = null, code = "", name = ""): Promise<void> {
    draw({ kind: "busy" });
    try {
        const offer = await api.offer();
        if (!offer.keychain) return draw({ kind: "signin", address, notice: null, offer });
        draw({ kind: "link", address, offer, code, name: name || offer.deviceName, error });
    } catch {
        draw({ kind: "form", typed: display(address), error: t.error_unexpected_answer });
    }
}

function linkMessage(result: LinkResult): string | null {
    switch (result.kind) {
        case "cancelled":
            return null;
        case "wrong-code":
            return t.link_wrong_code;
        case "denied":
            return t.link_denied;
        case "code-spent":
            return t.link_code_spent;
        case "busy":
            return t.link_busy;
        case "no-answer":
            return t.link_no_answer;
        case "store-failed":
            return t.link_store_failed;
        case "no-keychain":
            return t.desktop_no_keychain;
        case "unreachable":
            return t.error_unreachable;
        case "server":
            return messageFor(result.result);
        default:
            return t.error_unexpected_answer;
    }
}

async function startLink(address: string, offer: LinkOffer, code: string, name: string): Promise<void> {
    draw({ kind: "waiting", address, offer });
    let result: LinkResult;
    try {
        result = await api.link(address, code, name, accepted);
    } catch {
        result = { kind: "unexpected" };
    }
    // On success the shell closes this window; anything else is shown on the link screen.
    if (result.kind !== "linked") await askCode(address, linkMessage(result), code, name);
}

async function open(address: string, inWindow = false): Promise<void> {
    draw({ kind: "busy" });
    try {
        const result = await api.open(address, accepted, inWindow);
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
                    el("small", { text: server.linked ? `${display(server.address)} · ${t.desktop_linked}` : display(server.address) }),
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
                button(t.http_continue, view.home ? "primary" : "danger", "continue", () => void arrive(view.address)),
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
    } else if (view.kind === "signin") {
        const back = button(t.action_back, "quiet", "back", () => draw({ kind: "form", typed: display(view.address), error: null }));
        const inWindow = (kind: "primary" | "quiet") => button(t.desktop_use_window, kind, "use-window", () => void open(view.address, true));
        parts.push(...header(t.desktop_signin_title));
        if (view.notice) parts.push(el("p", { class: "notice", id: "notice", text: view.notice === "revoked" ? t.link_revoked_notice : t.desktop_key_unreadable }));
        if (view.offer.keychain) {
            parts.push(
                el("p", { id: "signin-body", text: fill(t.desktop_signin_body, { address: display(view.address) }) }),
                el("p", { class: "hint", text: t.desktop_link_admin_hint }),
                el("div", { class: "row" }, [button(t.desktop_link_computer, "primary", "link", () => void askCode(view.address)), inWindow("quiet"), back]),
            );
        } else {
            // Said calmly: nothing is wrong, this computer simply has nowhere safe to keep a key.
            parts.push(el("p", { id: "no-keychain", text: t.desktop_no_keychain }), el("div", { class: "row" }, [inWindow("primary"), back]));
        }
    } else if (view.kind === "link") {
        const code = el("input", { id: "code" });
        code.type = "text";
        code.value = view.code;
        code.autocomplete = "off";
        code.spellcheck = false;
        code.maxLength = 12;
        const name = el("input", { id: "device-name" });
        name.type = "text";
        name.value = view.name;
        name.autocomplete = "off";
        name.maxLength = 100;
        const start = () => void startLink(view.address, view.offer, code.value, name.value);
        const form = el("form", { class: "card" }, [
            el("label", { class: "field" }, [document.createTextNode(t.link_code), code]),
            el("label", { class: "field" }, [document.createTextNode(t.link_device_name), name]),
            ...(view.error ? [el("p", { class: "error", id: "error", text: view.error })] : []),
            el("div", { class: "row" }, [
                button(t.link_start, "primary", "start", start),
                button(t.action_back, "quiet", "back", () => void askSignIn(view.address, null)),
            ]),
        ]);
        form.addEventListener("submit", (event) => {
            event.preventDefault();
            start();
        });
        parts.push(...header(t.desktop_link_computer), el("p", { text: t.link_intro }), el("p", { class: "hint", text: display(view.address) }), form);
        queueMicrotask(() => code.focus());
    } else if (view.kind === "waiting") {
        parts.push(
            ...header(t.desktop_link_computer),
            el("div", { class: "busy", id: "busy" }, [el("div", { class: "spinner" }), el("span", { text: t.link_waiting_for_approval })]),
            el("p", { class: "pairing", id: "pairing", text: fill(t.link_pairing_number, { number: view.offer.pairingNumber }) }),
            el("div", { class: "row" }, [button(t.action_cancel, "quiet", "cancel", () => void api.cancel().catch(() => undefined))]),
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
    if (first.signIn) void (first.signIn.link ? askCode(first.signIn.address) : askSignIn(first.signIn.address, first.signIn.notice));
    else if (first.unreachable && first.lookAgain) void retry(first.unreachable);
    else if (first.unreachable) draw({ kind: "unreachable", address: first.unreachable });
    else draw({ kind: "form", typed: "", error: null });
});
