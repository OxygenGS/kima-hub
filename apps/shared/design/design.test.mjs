import assert from "node:assert/strict";
import fs from "node:fs";
import { test } from "node:test";
import { STYLESHEET, TOKENS_FILE, asFile, color, declared, length, tokensFrom } from "./tokens.mjs";
import { argb, composeTheme } from "./compose-theme.mjs";

test("tokens.json is what the web stylesheet says today", () => {
    const fromStylesheet = asFile(tokensFrom(fs.readFileSync(STYLESHEET, "utf8")));

    assert.equal(fs.readFileSync(TOKENS_FILE, "utf8"), fromStylesheet, "Run: node apps/shared/design/tokens.mjs");
});

test("the Kima defaults are the ones the web app ships", () => {
    const tokens = JSON.parse(fs.readFileSync(TOKENS_FILE, "utf8"));

    assert.deepEqual(tokens.color.brand, { hex: "#fca200", alpha: 1 });
    assert.deepEqual(tokens.color.background, { hex: "#0a0a0a", alpha: 1 });
    assert.deepEqual(tokens.radius, { control: 12, card: 20, tile: 24 });
});

test("reads the first declaration of a property, and not a longer property that starts the same", () => {
    const css = ":root {\n  --color-brand-hover: #e69200;\n  --color-brand: #fca200;\n}\n.x { --color-brand: #000000; }";

    assert.equal(declared(css, "--color-brand"), "#fca200");
    assert.throws(() => declared(css, "--color-missing"), /not declared/);
});

test("reads hex and translucent rgb colours, and refuses what it does not understand", () => {
    assert.deepEqual(color("#FCA200"), { hex: "#fca200", alpha: 1 });
    assert.deepEqual(color("rgb(255 255 255 / 0.07)"), { hex: "#ffffff", alpha: 0.07 });
    assert.throws(() => color("oklch(0.63 0.07 195)"), /does not understand/);
    assert.throws(() => color("var(--color-brand)"), /does not understand/);
});

test("reads rem and px lengths as dp", () => {
    assert.equal(length("0.75rem"), 12);
    assert.equal(length("24px"), 24);
    assert.throws(() => length("50%"), /does not understand/);
});

test("writes colours as Compose reads them, alpha first", () => {
    assert.equal(argb({ hex: "#fca200", alpha: 1 }), "0xFFFCA200");
    assert.equal(argb({ hex: "#ffffff", alpha: 0.07 }), "0x12FFFFFF");
    assert.equal(argb({ hex: "#000000", alpha: 0 }), "0x00000000");
});

test("generates a Kotlin object with every token", () => {
    const tokens = JSON.parse(fs.readFileSync(TOKENS_FILE, "utf8"));

    const kotlin = composeTheme(tokens);

    assert.match(kotlin, /^package io\.github\.oxygengs\.kimahub\.core\.theme$/m);
    assert.match(kotlin, /^ {4}val Brand = Color\(0xFFFCA200\)$/m);
    assert.match(kotlin, /^ {4}val BorderSubtle = Color\(0x12FFFFFF\)$/m);
    assert.match(kotlin, /^ {4}val RadiusCard = 20\.dp$/m);
    assert.match(kotlin, /^ {4}val MotionEasing = CubicBezierEasing\(0\.25f, 1f, 0\.5f, 1f\)$/m);
    for (const name of Object.keys(tokens.color)) assert.ok(kotlin.includes(` val ${name[0].toUpperCase()}${name.slice(1)} = Color(`), name);
});
