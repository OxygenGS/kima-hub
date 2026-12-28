import DOMPurify from "dompurify";

/**
 * Text that came from outside (a podcast feed, an audiobook server, an artist biography) made safe to
 * show as formatted text. DOMPurify's defaults remove script but keep forms, style sheets and the
 * `class` and `style` attributes, and with the app's own class names a feed could lay a full-page
 * "sign in again" form over the app, or restyle it. Here only text formatting and links are left.
 */
const FORBIDDEN_TAGS = [
    "style", "form", "input", "button", "select", "textarea", "option", "label", "fieldset",
    "svg", "math", "video", "audio", "iframe", "object", "embed", "link", "meta", "base", "dialog",
];
const FORBIDDEN_ATTRIBUTES = ["style", "class", "id", "name", "srcset", "action", "formaction"];

let linkHookInstalled = false;

function installLinkHook(): void {
    if (linkHookInstalled || typeof window === "undefined") return;
    linkHookInstalled = true;
    // A link in such text opens in its own tab and learns nothing about the page it came from.
    DOMPurify.addHook("afterSanitizeAttributes", (node) => {
        if (node instanceof Element && node.tagName === "A" && node.hasAttribute("href")) {
            node.setAttribute("target", "_blank");
            node.setAttribute("rel", "noopener noreferrer nofollow");
        }
    });
}

// The same description is rendered again on every tick of the player; cleaning it once is enough.
const cache = new Map<string, string>();
const CACHE_LIMIT = 300;

export function sanitizeRichText(html: string | null | undefined): string {
    if (!html) return "";
    const known = cache.get(html);
    if (known !== undefined) return known;
    installLinkHook();
    const clean = DOMPurify.sanitize(html, {
        FORBID_TAGS: FORBIDDEN_TAGS,
        FORBID_ATTR: FORBIDDEN_ATTRIBUTES,
        ALLOW_DATA_ATTR: false,
    });
    if (cache.size >= CACHE_LIMIT) cache.clear();
    cache.set(html, clean);
    return clean;
}
