/**
 * Dialogs open over the whole viewport wherever they are rendered from. A
 * `position: fixed` overlay inside an element with a transform (an entrance
 * animation) or a container query (the music hero) resolves against that element
 * instead, so the shared dialog primitives portal to document.body, and the
 * moving entrance animations leave no transform behind once they end.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { createRoot, type Root } from "react-dom/client";
import React, { act } from "react";
import { translate } from "@/lib/i18n/translations";
import { ConfirmDialog } from "@/components/ui/ConfirmDialog";
import { Modal } from "@/components/ui/Modal";

vi.mock("@/lib/i18n/language-context", () => ({
    useLanguage: () => ({ locale: "en", t: (key: string) => translate("en", key) }),
}));

// eslint-disable-next-line @typescript-eslint/no-explicit-any
(globalThis as any).IS_REACT_ACT_ENVIRONMENT = true;

let host: HTMLDivElement;
let root: Root;

beforeEach(() => {
    host = document.createElement("div");
    // The page wrapper as the entrance animation used to leave it.
    host.style.transform = "translateY(0)";
    host.style.containerType = "inline-size";
    document.body.appendChild(host);
    root = createRoot(host);
});

afterEach(() => {
    act(() => root.unmount());
    host.remove();
});

function render(node: React.ReactNode) {
    act(() => root.render(node));
}

function overlayOf(dialog: Element): Element {
    let el: Element = dialog;
    while (el.parentElement && el.parentElement !== document.body) el = el.parentElement;
    return el;
}

describe("shared dialogs", () => {
    it("renders ConfirmDialog under document.body, outside the transformed page wrapper", () => {
        render(<ConfirmDialog isOpen onClose={() => {}} onConfirm={() => {}} title="Delete" message="Sure?" />);
        const dialog = document.querySelector('[role="dialog"]');
        expect(dialog).not.toBeNull();
        expect(host.contains(dialog)).toBe(false);
        expect(overlayOf(dialog!).parentElement).toBe(document.body);
        expect(overlayOf(dialog!).className).toContain("fixed inset-0");
    });

    it("renders Modal under document.body, outside the transformed page wrapper", () => {
        render(<Modal isOpen onClose={() => {}} title="Title"><p>Body</p></Modal>);
        const dialog = document.querySelector('[role="dialog"]');
        expect(dialog).not.toBeNull();
        expect(host.contains(dialog)).toBe(false);
        expect(overlayOf(dialog!).parentElement).toBe(document.body);
    });

    it("removes the portalled dialog when it closes", () => {
        render(<Modal isOpen onClose={() => {}} title="Title"><p>Body</p></Modal>);
        render(<Modal isOpen={false} onClose={() => {}} title="Title"><p>Body</p></Modal>);
        expect(document.querySelector('[role="dialog"]')).toBeNull();
    });

    for (const file of ["components/ui/PlaylistSelector.tsx", "components/MoodMixer.tsx", "components/whats-new/WhatsNewWindow.tsx"]) {
        it(`${file} portals its overlay`, () => {
            const source = readFileSync(resolve(__dirname, "../..", file), "utf8");
            expect(source).toMatch(/<DialogPortal>\s*<div\s+className="fixed inset-0/);
        });
    }
});

describe("entrance animations", () => {
    const css = readFileSync(resolve(__dirname, "../../app/globals.css"), "utf8");

    for (const name of ["rise", "pop", "panel-up"]) {
        it(`${name} fills only backwards and ends on the element's own styles`, () => {
            const token = css.match(new RegExp(`--animate-${name}:([^;]+);`))?.[1] ?? "";
            expect(token).toMatch(/\bbackwards\b/);
            expect(token).not.toMatch(/\b(both|forwards)\b/);
            const keyframes = css.match(new RegExp(`@keyframes ${name} \\{([\\s\\S]*?)\\n    \\}`))?.[1] ?? "";
            expect(keyframes).toContain("from");
            expect(keyframes).not.toMatch(/\bto\b|100%/);
        });
    }
});
