import React, { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
vi.mock("@/lib/i18n/language-context", () => ({ useLanguage: () => ({ locale: "en", t: (k: string) => k }) }));

import { IconButton } from "@/components/ui/IconButton";
import { Toggle } from "@/components/ui/Toggle";
import { Chip } from "@/components/ui/Chip";
import { Surface } from "@/components/ui/Surface";
import { SectionHeader } from "@/components/ui/SectionHeader";
import { AmbientGlow, glowBackground } from "@/components/ui/AmbientGlow";
import { updateLayoutPreferences, readLayoutPreferences, LAYOUT_PREFERENCES_KEY } from "@/lib/layout-preferences";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
let host: HTMLDivElement;
let root: Root;
beforeEach(() => { localStorage.clear(); host = document.createElement("div"); document.body.appendChild(host); root = createRoot(host); });
afterEach(() => { act(() => root.unmount()); host.remove(); localStorage.clear(); });

describe("design primitives", () => {
    it("IconButton always has an accessible name and a 44px target", () => {
        act(() => root.render(<IconButton label="Open menu" icon={<svg />} />));
        const button = host.querySelector("button")!;
        expect(button.getAttribute("aria-label")).toBe("Open menu");
        expect(button.getAttribute("title")).toBe("Open menu");
        expect(button.getAttribute("type")).toBe("button");
        expect(button.className).toMatch(/\bh-11\b/);
        expect(button.className).toMatch(/\bw-11\b/);
        expect(button.className).toContain("focus-visible:outline-brand");
        // @ts-expect-error -- a label is required by the type
        void (<IconButton icon={<svg />} />);
    });

    it("Toggle is a switch that reports and flips its state", () => {
        const onChange = vi.fn();
        act(() => root.render(<Toggle checked={false} onChange={onChange} label="Night mode" />));
        const toggle = host.querySelector('[role="switch"]') as HTMLButtonElement;
        expect(toggle.getAttribute("aria-checked")).toBe("false");
        expect(toggle.getAttribute("aria-label")).toBe("Night mode");
        act(() => toggle.click());
        expect(onChange).toHaveBeenCalledWith(true);
        act(() => root.render(<Toggle checked onChange={onChange} label="Night mode" disabled />));
        expect(toggle.getAttribute("aria-checked")).toBe("true");
        expect(toggle.disabled).toBe(true);
    });

    it("Chip has toggle semantics and uses the accent only when selected", () => {
        act(() => root.render(<><Chip selected>Bass</Chip><Chip selected={false}>Flat</Chip></>));
        const [on, off] = Array.from(host.querySelectorAll("button"));
        expect(on.getAttribute("aria-pressed")).toBe("true");
        expect(off.getAttribute("aria-pressed")).toBe("false");
        expect(on.className).toContain("bg-brand");
        expect(on.className).toContain("text-brand-ink");
        expect(off.className).not.toContain("bg-brand");
    });

    it("Surface renders the requested landmark with token classes", () => {
        act(() => root.render(<Surface as="section" aria-label="Panel">x</Surface>));
        const section = host.querySelector("section")!;
        expect(section.getAttribute("aria-label")).toBe("Panel");
        expect(section.className).toContain("bg-surface-1");
        expect(section.className).toContain("border-hairline");
    });

    it("plain SectionHeader keeps the count outside the heading's accessible name", () => {
        act(() => root.render(<SectionHeader variant="plain" title="Playlist" count="12 tracks" />));
        const heading = host.querySelector("h2")!;
        expect(heading.textContent).toBe("Playlist");
        expect(host.textContent).toContain("12 tracks");
    });

    it("AmbientGlow is decorative, follows the accent and the per-device strength", () => {
        act(() => root.render(<AmbientGlow />));
        const glow = host.querySelector("[data-ambient-glow]") as HTMLElement;
        expect(glow.getAttribute("aria-hidden")).toBe("true");
        expect(glow.getAttribute("data-glow-color")).toBe("var(--color-brand)");
        expect(glow.style.getPropertyValue("--ambient-strength")).toBe("14%");

        act(() => updateLayoutPreferences({ ambientGlow: 30 }));
        expect((host.querySelector("[data-ambient-glow]") as HTMLElement).style.getPropertyValue("--ambient-strength")).toBe("30%");
        act(() => root.render(<AmbientGlow color="#336699" />));
        expect((host.querySelector("[data-ambient-glow]") as HTMLElement).getAttribute("data-glow-color")).toBe("#336699");

        act(() => updateLayoutPreferences({ ambientGlow: 0 }));
        expect(host.querySelector("[data-ambient-glow]")).toBeNull();
    });

    it("AmbientGlow renders the chosen effect and optional grain without filters", () => {
        updateLayoutPreferences({ ambientGlow: 20, glowStyle: "aurora", grain: true });
        act(() => root.render(<AmbientGlow color="#336699" />));
        const glow = host.querySelector("[data-ambient-glow]") as HTMLElement;
        expect(glow.getAttribute("data-glow-style")).toBe("aurora");
        expect(host.querySelector("[data-ambient-grain]")).not.toBeNull();
        expect(glow.style.filter).toBe("");
        expect(glowBackground("aurora", "#336699", "50% 0%").match(/radial-gradient/g)).toHaveLength(2);
        expect(glowBackground("wash", "#336699", "50% 0%")).toMatch(/^linear-gradient/);

        act(() => updateLayoutPreferences({ ambientGlow: 0 }));
        expect(host.querySelector("[data-ambient-glow]")).toBeNull();
        expect(host.querySelector("[data-ambient-grain]")).not.toBeNull();
        act(() => updateLayoutPreferences({ grain: false, glowStyle: "soft", ambientGlow: 14 }));
    });

    it("clamps stored glow strength and ignores corrupt layout preferences", () => {
        updateLayoutPreferences({ ambientGlow: 400 });
        expect(readLayoutPreferences().ambientGlow).toBe(40);
        localStorage.setItem(LAYOUT_PREFERENCES_KEY, JSON.stringify({ sidebarCollapsed: "yes", ambientGlow: "loud" }));
        expect(readLayoutPreferences()).toEqual({
            sidebarCollapsed: false, ambientGlow: 14, glowSource: "cover", glowColor: "#7c5cff", glowStyle: "soft", grain: false,
        });
        localStorage.setItem(LAYOUT_PREFERENCES_KEY, JSON.stringify({ glowSource: "disco", glowColor: "red;}", glowStyle: "aurora", grain: true }));
        expect(readLayoutPreferences()).toMatchObject({ glowSource: "cover", glowColor: "#7c5cff", glowStyle: "aurora", grain: true });
    });
});
