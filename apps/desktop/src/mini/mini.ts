/**
 * The mini player's page: cover, title, artist and three buttons. Everything is drawn with text
 * nodes and attributes; nothing a server says is ever read as markup. The cover is a `data:` picture
 * the shell made; this page fetches nothing.
 */
import type { MiniApi, MiniLabels, MiniNow } from "../shared/mini-api";

declare global {
    interface Window {
        kimahubMini: MiniApi;
    }
}

const api = window.kimahubMini;
const root = document.getElementById("app") as HTMLElement;

const SHAPES = {
    play: "M7 4.5v15l12-7.5z",
    pause: "M6.5 4.5h4v15h-4zM13.5 4.5h4v15h-4z",
    next: "M5 4.5v15l10-7.5zM16.5 4.5h2.5v15h-2.5z",
    previous: "M19 4.5v15L9 12zM5 4.5h2.5v15H5z",
    close: "M5.3 4 12 10.7 18.7 4 20 5.3 13.3 12l6.7 6.7-1.3 1.3-6.7-6.7L5.3 20 4 18.7 10.7 12 4 5.3z",
};

function icon(shape: keyof typeof SHAPES): SVGSVGElement {
    const space = "http://www.w3.org/2000/svg";
    const svg = document.createElementNS(space, "svg");
    svg.setAttribute("viewBox", "0 0 24 24");
    svg.setAttribute("aria-hidden", "true");
    const path = document.createElementNS(space, "path");
    path.setAttribute("d", SHAPES[shape]);
    svg.append(path);
    return svg;
}

function button(id: string, shape: keyof typeof SHAPES, label: string, action: () => void): HTMLButtonElement {
    const node = document.createElement("button");
    node.type = "button";
    node.id = id;
    node.title = label;
    node.setAttribute("aria-label", label);
    node.append(icon(shape));
    node.addEventListener("click", action);
    return node;
}

function build(labels: MiniLabels): (now: MiniNow) => void {
    const press = (action: Parameters<MiniApi["press"]>[0]) => () => void api.press(action).catch(() => undefined);

    const picture = document.createElement("img");
    picture.alt = "";
    const cover = button("cover", "play", labels.show, press("show"));
    cover.replaceChildren(picture);

    const title = document.createElement("div");
    title.id = "title";
    const artist = document.createElement("div");
    artist.id = "artist";
    const text = document.createElement("div");
    text.className = "text";
    text.append(title, artist);

    const previous = button("previous", "previous", labels.previous, press("previoustrack"));
    const toggle = button("toggle", "play", labels.play, press("toggle"));
    const next = button("next", "next", labels.next, press("nexttrack"));
    const buttons = document.createElement("div");
    buttons.className = "buttons";
    buttons.append(previous, toggle, next);

    const middle = document.createElement("div");
    middle.className = "middle";
    middle.append(text, buttons);
    root.replaceChildren(cover, middle, button("close", "close", labels.close, press("close")));

    return (now) => {
        title.textContent = now.active ? now.title : labels.nothing;
        artist.textContent = now.active ? now.artist : "";
        const shown = now.active && now.cover ? now.cover : "icons/window.png";
        if (picture.getAttribute("src") !== shown) picture.src = shown;
        picture.className = shown.startsWith("data:") ? "" : "logo";
        const label = now.playing ? labels.pause : labels.play;
        toggle.title = label;
        toggle.setAttribute("aria-label", label);
        toggle.dataset.playing = String(now.playing);
        toggle.replaceChildren(icon(now.playing ? "pause" : "play"));
        for (const control of [previous, toggle, next]) control.disabled = !now.active;
    };
}

void api.state().then((first) => {
    document.documentElement.lang = first.language;
    const show = build(first.labels);
    show(first.now);
    api.onNow(show);
});
