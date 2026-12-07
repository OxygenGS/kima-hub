// Keeps the files in apps/shared/contract in step with the server. A normal run compares and fails on any
// difference; a run with UPDATE_CONTRACT_FIXTURES=1 rewrites them, but refuses to drop or change something
// an app may already rely on unless ALLOW_CONTRACT_BREAK=1 says the break is meant.

import fs from "fs";
import path from "path";
import { z } from "zod";
import { CLIENT_CONTRACT, ContractEntry, ContractName } from "../../contracts";
import { CLIENT_API_LEVEL, CLIENT_PRODUCT, MIN_CLIENT_API_LEVEL } from "../../contracts/apiLevel";

export const CONTRACT_DIR = path.resolve(__dirname, "../../../../apps/shared/contract");
const FIXTURES = path.join(CONTRACT_DIR, "fixtures");
const SCHEMAS = path.join(CONTRACT_DIR, "schemas");

const UPDATE = process.env.UPDATE_CONTRACT_FIXTURES === "1";
const ALLOW_BREAK = process.env.ALLOW_CONTRACT_BREAK === "1";

const HOW_TO_UPDATE =
    "If the change is meant, run `npm run contract:update` in backend/ and commit the files it changes. " +
    "Read apps/shared/contract/README.md first: installed apps depend on these answers.";

/** Every date in a fixture reads as this one, so a run today writes the same file as a run next year. */
export const FIXTURE_DATE = "2026-01-01T12:00:00.000Z";
const ISO_DATE = /^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d(\.\d+)?Z$/;

type Json = null | boolean | number | string | Json[] | { [key: string]: Json };

function withFixedDates(value: Json): Json {
    if (typeof value === "string") return ISO_DATE.test(value) ? FIXTURE_DATE : value;
    if (Array.isArray(value)) return value.map(withFixedDates);
    if (value && typeof value === "object") {
        return Object.fromEntries(Object.entries(value).map(([key, inner]) => [key, withFixedDates(inner)]));
    }
    return value;
}

function setAt(target: Json, dottedPath: string, replacement: Json) {
    const keys = dottedPath.split(".");
    let node = target;
    for (const key of keys.slice(0, -1)) {
        if (!node || typeof node !== "object" || Array.isArray(node) || !(key in node)) {
            throw new Error(`No "${dottedPath}" in the answer to replace`);
        }
        node = node[key];
    }
    const last = keys[keys.length - 1];
    if (!node || typeof node !== "object" || Array.isArray(node) || !(last in node)) {
        throw new Error(`No "${dottedPath}" in the answer to replace`);
    }
    node[last] = replacement;
}

function firstDifference(expected: string, actual: string): string {
    const want = expected.split("\n");
    const have = actual.split("\n");
    let line = 0;
    while (line < want.length && line < have.length && want[line] === have[line]) line++;
    const around = (lines: string[]) => lines.slice(Math.max(0, line - 2), line + 3).join("\n");
    return `First difference at line ${line + 1}.\n--- the file\n${around(have)}\n--- the server now\n${around(want)}`;
}

function keep(file: string, content: string) {
    const relative = path.relative(path.resolve(CONTRACT_DIR, "../../.."), file);
    const current = fs.existsSync(file) ? fs.readFileSync(file, "utf8") : null;
    if (current === content) return;
    if (UPDATE) {
        fs.mkdirSync(path.dirname(file), { recursive: true });
        fs.writeFileSync(file, content);
        return;
    }
    if (current === null) throw new Error(`${relative} does not exist. ${HOW_TO_UPDATE}`);
    throw new Error(`${relative} no longer matches the server. ${HOW_TO_UPDATE}\n${firstDifference(content, current)}`);
}

const asFile = (value: unknown) => `${JSON.stringify(value, null, 2)}\n`;

interface Answer {
    status: number;
    body: unknown;
    headers: Record<string, string>;
}

interface Example {
    /** The request as sent, for the reader of the fixture. */
    request: { path: string; body?: Json; headers?: Record<string, string> };
    /** Values that differ from run to run (keys, tokens, generated ids), by dotted path, and what to write instead. */
    replace?: Record<string, Json>;
    /**
     * For answers that differ from run to run by design (a random order, a date inside an id): puts the
     * checked answer in one fixed form before it is kept. The schema is held against the real answer.
     */
    settle?: (body: any) => unknown;
}

/**
 * Holds a real answer against its contract entry, and keeps it as the example for that entry.
 * Returns the answer reduced to the contract's fields.
 */
export function holdToContract(name: ContractName, answer: Answer, example: Example): unknown {
    const entry: ContractEntry = CLIENT_CONTRACT[name];
    const route = `${entry.method} ${example.request.path}`;
    if (answer.status !== entry.status) {
        throw new Error(`${route} answered ${answer.status}, the client contract says ${entry.status}: ${JSON.stringify(answer.body)}`);
    }

    const schema = entry.body ?? entry.headers;
    if (!schema) throw new Error(`Contract entry ${name} has neither a body nor headers`);
    const parsed = schema.safeParse(entry.body ? answer.body : answer.headers);
    if (!parsed.success) {
        throw new Error(
            `${route} no longer answers as the client contract "${name}" promises. Installed apps read this answer, ` +
                `so change the server back, or make the change in a way older apps survive.\n${z.prettifyError(parsed.error)}`,
        );
    }

    const copy = JSON.parse(JSON.stringify(parsed.data));
    const kept = withFixedDates((example.settle ? JSON.parse(JSON.stringify(example.settle(copy))) : copy) as Json);
    for (const [dottedPath, replacement] of Object.entries(example.replace ?? {})) setAt(kept, dottedPath, replacement);

    keep(
        path.join(FIXTURES, `${name}.json`),
        asFile({
            name,
            since: entry.since,
            request: { method: entry.method, auth: entry.auth, ...example.request },
            status: entry.status,
            ...(entry.body ? { body: kept } : { headers: kept }),
        }),
    );
    return parsed.data;
}

function jsonSchemaOf(entry: ContractEntry) {
    return z.toJSONSchema((entry.body ?? entry.headers)!, {
        io: "input",
        // zod spells out a date as a long pattern and an integer as its safe range: true, and noise to a reader.
        override: ({ jsonSchema }) => {
            if (jsonSchema.format === "date-time") delete jsonSchema.pattern;
            if (jsonSchema.type === "integer") {
                if (jsonSchema.minimum === Number.MIN_SAFE_INTEGER) delete jsonSchema.minimum;
                if (jsonSchema.maximum === Number.MAX_SAFE_INTEGER) delete jsonSchema.maximum;
            }
        },
    });
}

type SchemaNode = {
    type?: string | string[];
    properties?: Record<string, SchemaNode>;
    required?: string[];
    items?: SchemaNode;
    oneOf?: SchemaNode[];
    anyOf?: SchemaNode[];
    enum?: unknown[];
    const?: unknown;
};

/** One line per promise a schema makes: which fields exist, their types, and which are always there. */
export function promisesOf(node: SchemaNode, at = "(answer)"): string[] {
    const lines: string[] = [];
    const type = Array.isArray(node.type) ? [...node.type].sort().join("|") : node.type;
    const value = node.const !== undefined ? ` = ${JSON.stringify(node.const)}` : node.enum ? ` in ${JSON.stringify(node.enum)}` : "";
    if (type) lines.push(`${at}: ${type}${value}`);
    for (const [key, inner] of Object.entries(node.properties ?? {})) {
        if (node.required?.includes(key)) lines.push(`${at}.${key} is always present`);
        lines.push(...promisesOf(inner, `${at}.${key}`));
    }
    if (node.items) lines.push(...promisesOf(node.items, `${at}[]`));
    (node.oneOf ?? node.anyOf ?? []).forEach((inner, index) => lines.push(...promisesOf(inner, `${at}<case ${index + 1}>`)));
    return lines;
}

/** Keeps the JSON Schema of one entry. A schema may gain promises; it may not lose or change one. */
export function keepSchema(name: ContractName) {
    const file = path.join(SCHEMAS, `${name}.schema.json`);
    const next = jsonSchemaOf(CLIENT_CONTRACT[name]);
    if (UPDATE && !ALLOW_BREAK && fs.existsSync(file)) {
        const before = promisesOf(JSON.parse(fs.readFileSync(file, "utf8")));
        const after = new Set(promisesOf(next as SchemaNode));
        const broken = before.filter((line) => !after.has(line));
        if (broken.length > 0) {
            throw new Error(
                `The contract "${name}" would stop promising:\n  ${broken.join("\n  ")}\n` +
                    "Installed apps may rely on that. Add fields instead of changing them. If the break is truly meant " +
                    "(and apps/shared/contract/README.md is followed), run again with ALLOW_CONTRACT_BREAK=1.",
            );
        }
    }
    keep(file, asFile(next));
}

/** Keeps the list of everything in the contract, for tools and app builds that want to walk it. */
export function keepManifest() {
    keep(
        path.join(CONTRACT_DIR, "contract.json"),
        asFile({
            product: CLIENT_PRODUCT,
            apiLevel: CLIENT_API_LEVEL,
            minClientApiLevel: MIN_CLIENT_API_LEVEL,
            answers: Object.entries(CLIENT_CONTRACT).map(([name, entry]: [string, ContractEntry]) => ({
                name,
                method: entry.method,
                path: entry.path,
                auth: entry.auth,
                status: entry.status,
                since: entry.since,
                fixture: `fixtures/${name}.json`,
                schema: `schemas/${name}.schema.json`,
            })),
        }),
    );
}

/** Fails on a file no contract entry stands behind; an update run removes it. */
export function keepOnlyKnownFiles() {
    const known = new Set(Object.keys(CLIENT_CONTRACT));
    const strays: string[] = [];
    for (const [dir, suffix] of [[FIXTURES, ".json"], [SCHEMAS, ".schema.json"]] as const) {
        if (!fs.existsSync(dir)) continue;
        for (const file of fs.readdirSync(dir)) {
            if (file.endsWith(suffix) && known.has(file.slice(0, -suffix.length))) continue;
            if (UPDATE) fs.rmSync(path.join(dir, file));
            else strays.push(path.join(path.basename(dir), file));
        }
    }
    if (strays.length > 0) {
        throw new Error(`Files in apps/shared/contract that no contract entry stands behind: ${strays.join(", ")}. ${HOW_TO_UPDATE}`);
    }
}
