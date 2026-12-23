import fs from "node:fs";
import path from "node:path";
import { readSpecs } from "vibestack/formal";
import { defineCommand } from "../runner.ts";

const QUOTED_HEADING = '(?:[^"]|"(?=[^\\s"\';),`])[^"]*")+';
const CITATION = new RegExp(`(?<![\\w/.-])(spec\\/(?:[A-Za-z0-9]+\\/)*[A-Za-z0-9]+\\.md), "(${QUOTED_HEADING})"`, "g");
const TEST_FILE = /^(?:apps|packages)\/[^/]+\/(?:test|deploy)\/(?:.+\/)?[^/]+\.test\.(?:[mc]?tsx?|vibex?)$/;
const CALLEE = /(?<![\w$.])(describe|it|test)(?![\w$])/g;
const NAMED = /^\s*(?:export\s+)?const\s+([A-Za-z_$][\w$]*)\s*=\s*(["'`])/;
const SKIPPED = /^(?:node_modules|dist|gen|generated|\..*)$/;

interface Report {
  readonly files: number;
  readonly tests: number;
  readonly dangling: readonly string[];
  readonly uncited: readonly string[];
}

const inWorkspace = (rootDir: string, file: string) => {
  const [container, name] = file.split("/");
  return fs.existsSync(path.join(rootDir, container, name, "package.json"));
};

function testFiles(rootDir: string): readonly string[] {
  const found: string[] = [];
  const walk = (rel: string) => {
    for (const entry of fs.readdirSync(path.join(rootDir, rel), { withFileTypes: true })) {
      if (SKIPPED.test(entry.name)) continue;
      const next = rel ? `${rel}/${entry.name}` : entry.name;
      if (entry.isDirectory()) walk(next);
      else if (TEST_FILE.test(next) && inWorkspace(rootDir, next)) found.push(next);
    }
  };
  for (const container of ["apps", "packages"]) if (fs.existsSync(path.join(rootDir, container))) walk(container);
  return found.sort();
}

function literalAt(line: string, start: number, quote: string): string | undefined {
  let out = "";
  for (let i = start; i < line.length; i++) {
    const char = line[i];
    if (char === "\\") {
      out += line[i + 1] ?? "";
      i++;
      continue;
    }
    if (char === quote) return out;
    out += char;
  }
  return undefined;
}

function headingsOf(rootDir: string): ReadonlySet<string> {
  const valid = new Set<string>();
  for (const spec of readSpecs(rootDir)) {
    for (const story of spec.stories) valid.add(`${spec.file}\0${story.title}`);
    for (const rule of spec.rules) valid.add(`${spec.file}\0${rule.key.slice(rule.story.length + 3)}`);
  }
  return valid;
}

const REGEX_AFTER = new Set(["", "(", ",", "=", ":", "[", "!", "&", "|", "?", "{", "}", ";", "+", "-", "*", "%", "<", ">", "~", "^"]);

interface Source {
  readonly text: string;
  readonly code: readonly boolean[];
  readonly closes: ReadonlyMap<number, number>;
}

function skipString(text: string, from: number, quote: string): number {
  for (let i = from + 1; i < text.length; i++) {
    if (text[i] === "\\") i++;
    else if (text[i] === quote) return i;
  }
  return text.length - 1;
}

function sourceOf(text: string): Source {
  const code = Array.from({ length: text.length }, () => true);
  const closes = new Map<number, number>();
  const parens: number[] = [];
  let last = "";
  const hide = (from: number, to: number) => {
    for (let i = from; i <= to; i++) code[i] = false;
    return to;
  };
  for (let i = 0; i < text.length; i++) {
    const char = text[i];
    const next = text[i + 1];
    if (char === "/" && next === "/") {
      i = hide(i, text.indexOf("\n", i) === -1 ? text.length - 1 : text.indexOf("\n", i) - 1);
      continue;
    }
    if (char === "/" && next === "*") {
      i = hide(i, text.indexOf("*/", i + 2) === -1 ? text.length - 1 : text.indexOf("*/", i + 2) + 1);
      continue;
    }
    if (QUOTES.has(char)) {
      i = hide(i, skipString(text, i, char));
      last = char;
      continue;
    }
    if (char === "/" && (REGEX_AFTER.has(last) || /(?:^|[^\w$])(?:return|typeof|case)$/.test(text.slice(Math.max(0, i - 8), i).trimEnd()))) {
      let j = i + 1;
      for (let inClass = false; j < text.length && text[j] !== "\n"; j++) {
        if (text[j] === "\\") j++;
        else if (text[j] === "[") inClass = true;
        else if (text[j] === "]") inClass = false;
        else if (text[j] === "/" && !inClass) break;
      }
      i = hide(i, j);
      last = "/";
      continue;
    }
    if (char === "(") parens.push(i);
    if (char === ")") {
      const opened = parens.pop();
      if (opened !== undefined) closes.set(opened, i);
    }
    if (!/\s/.test(char)) last = /[\w$]/.test(char) ? "a" : char;
  }
  return { text, code, closes };
}

const QUOTES = new Set(['"', "'", "`"]);

function skipSpace(source: Source, from: number): number {
  const { text, code } = source;
  let i = from;
  while (i < text.length && (/\s/.test(text[i]) || (!code[i] && !QUOTES.has(text[i])))) i++;
  return i;
}

interface Call {
  readonly kind: string;
  readonly at: number;
  readonly open: number;
  readonly close: number;
  readonly title: string;
}

function callAt(source: Source, at: number, kind: string, named: ReadonlyMap<string, string>): Call | undefined {
  const { text, closes } = source;
  let i = at + kind.length;
  let table = false;
  for (;;) {
    i = skipSpace(source, i);
    const member = /^\.\s*([A-Za-z_$][\w$]*)/.exec(text.slice(i));
    if (member === null) break;
    if (member[1] === "each" || member[1] === "for") table = true;
    i += member[0].length;
  }
  if (text[i] !== "(") return undefined;
  let open = i;
  if (table) {
    const after = skipSpace(source, (closes.get(open) ?? text.length) + 1);
    if (text[after] !== "(") return undefined;
    open = after;
  }
  const close = closes.get(open) ?? text.length;
  const first = skipSpace(source, open + 1);
  const quote = text[first];
  const literal = QUOTES.has(quote) ? text.slice(first + 1, skipString(text, first, quote)) : undefined;
  const ident = literal === undefined ? /^([A-Za-z_$][\w$]*)\s*[,)]/.exec(text.slice(first)) : null;
  const title = literal?.replace(/\\(.)/g, "$1") ?? (ident ? (named.get(ident[1]) ?? "") : "");
  return { kind, at, open, close, title };
}

function readFile(file: string, text: string, valid: ReadonlySet<string>) {
  const named = new Map<string, string>();
  const dangling: string[] = [];
  const uncited: string[] = [];
  text.split("\n").forEach((line, index) => {
    for (const [, spec, heading] of line.replaceAll('\\"', '"').matchAll(CITATION)) {
      if (!valid.has(`${spec}\0${heading}`)) dangling.push(`${file}:${index + 1}  ${spec}, "${heading}"`);
    }
    const constant = NAMED.exec(line);
    if (constant) {
      const value = literalAt(line, constant[0].length, constant[2]);
      if (value !== undefined) named.set(constant[1], value);
    }
  });
  const expand = (value: string, depth = 0): string =>
    depth > 8 ? value : value.replace(/\$\{\s*([A-Za-z_$][\w$]*)\s*\}/g, (whole, name: string) => {
      const known = named.get(name);
      return known === undefined ? whole : expand(known, depth + 1);
    });
  const cites = (value: string) => new RegExp(CITATION.source).test(expand(value));
  const source = sourceOf(text);
  const calls: Call[] = [];
  for (const found of text.matchAll(CALLEE)) {
    const at = found.index;
    if (!source.code[at]) continue;
    const call = callAt(source, at, found[1], named);
    if (call !== undefined) calls.push(call);
  }
  const describes = calls.filter((call) => call.kind === "describe");
  const citedAt = (call: Call): boolean =>
    cites(call.title) || describes.some((outer) => outer !== call && outer.open < call.at && call.at < outer.close && citedAt(outer));
  const lineOf = (at: number) => text.slice(0, at).split("\n").length;
  const tests = calls.filter((call) => call.kind !== "describe");
  for (const call of tests) if (!citedAt(call)) uncited.push(`${file}:${lineOf(call.at)}`);
  return { tests: tests.length, dangling, uncited };
}

export function checkCitations(rootDir: string): Report {
  const valid = headingsOf(rootDir);
  const files = testFiles(rootDir);
  const read = files.map((file) => readFile(file, fs.readFileSync(path.join(rootDir, file), "utf8"), valid));
  return {
    files: files.length,
    tests: read.reduce((sum, r) => sum + r.tests, 0),
    dangling: read.flatMap((r) => r.dangling),
    uncited: read.flatMap((r) => r.uncited),
  };
}

export const citationsCommand = defineCommand({
  name: "citations",
  summary: "Check that every test of a workspace package under apps/ or packages/, in test/ or deploy/, cites a story or rule that exists",
  usage: "pnpm cli citations [--json]",
  run: (_args, ctx) => {
    const report = checkCitations(ctx.rootDir);
    const lines = [
      `${String(report.tests)} tests in ${String(report.files)} files`,
      ...(report.dangling.length > 0 ? [`${String(report.dangling.length)} citations name no story or rule:`, ...report.dangling.map((at) => `  ${at}`)] : []),
      ...(report.uncited.length > 0 ? [`${String(report.uncited.length)} tests cite no story or rule:`, ...report.uncited.map((at) => `  ${at}`)] : []),
    ];
    if (report.dangling.length > 0 || report.uncited.length > 0) return { ok: false, message: lines.join("\n"), data: report };
    return { ok: true, data: report, lines };
  },
});
