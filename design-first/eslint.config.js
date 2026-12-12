import { existsSync, readdirSync } from "node:fs";
import path from "node:path";
import js from "@eslint/js";
import react from "@eslint-react/eslint-plugin";
import tailwind from "eslint-plugin-better-tailwindcss";
import boundaries from "eslint-plugin-boundaries";
import reactHooks from "eslint-plugin-react-hooks";
import refresh from "eslint-plugin-react-refresh";
import tseslint from "typescript-eslint";
import vibelang from "vibelang/eslint";
import { STACK_IMPORT_PATTERNS, vibestackConfig } from "vibestack/eslint";

const root = import.meta.dirname;
const areas = readdirSync(path.join(root, "packages")).filter((name) => existsSync(path.join(root, "spec", name)));

const relativeOf = (context) => path.relative(root, context.filename).split(path.sep).join("/");

function onImports(check) {
  const named = (specifiers) => specifiers.flatMap((s) => (s.type === "ImportSpecifier" || s.type === "ExportSpecifier") ? [s.imported?.name ?? s.local.name] : []);
  return {
    ImportDeclaration: (node) => check(node, node.source.value, named(node.specifiers)),
    ExportNamedDeclaration: (node) => node.source && check(node, node.source.value, named(node.specifiers)),
    ExportAllDeclaration: (node) => check(node, node.source.value, []),
    ImportExpression: (node) => node.source.type === "Literal" && check(node, node.source.value, []),
  };
}

function landsIn(context, source) {
  if (!source.startsWith(".")) return undefined;
  return path.relative(root, path.resolve(path.dirname(context.filename), source)).split(path.sep).join("/");
}

const rule = (description, create) => ({ meta: { type: "problem", docs: { description }, schema: [] }, create });

const vc = {
  rules: {
    "no-area-imports": rule("An area imports only @vc/kit, its own gen/ and @repo/*; @vc/kit imports no area and no app.", (context) => {
      const [, owner] = relativeOf(context).match(/^packages\/([^/]+)\/src\//) ?? [];
      if (owner !== "kit" && !areas.includes(owner)) return {};
      return onImports((node, source) => {
        const vcName = source.match(/^@vc\/([^/]+)/)?.[1];
        const landed = landsIn(context, source);
        const outside = landed !== undefined && !landed.startsWith(`packages/${owner}/`);
        const platform = /^(?:node|cloudflare):/.test(source);
        if ((vcName !== undefined && (owner === "kit" || vcName !== "kit")) || outside || platform) {
          context.report({ node, message: `packages/${owner} may not import ${source}: ${owner === "kit" ? "@vc/kit knows no area and no app" : "an area imports only @vc/kit, its own gen/ and @repo/*"} (vc/no-area-imports).` });
        }
      });
    }),
    "control-no-area-machine": rule("apps/control never imports an area's Machine, apply or authenticated.", (context) => {
      if (!relativeOf(context).startsWith("apps/control/src/")) return {};
      const forbidden = new Set(["Machine", "apply", "authenticated"]);
      return onImports((node, source, names) => {
        const fromArea = areas.some((area) => source === `@vc/${area}`) || source.includes("/gen/");
        for (const name of names.filter((n) => fromArea && forbidden.has(n))) {
          context.report({ node, message: `apps/control may not import ${name} from ${source}: control sends no area event; wires and tools carry it (vc/control-no-area-machine).` });
        }
      });
    }),
    "verified-in-auth": rule("verifiedFrom is imported only by a *.auth.* module.", (context) => {
      const file = relativeOf(context);
      if (file.startsWith("packages/kit/") || /\.auth\.(?:vibe|vibex|ts|tsx)$/.test(file)) return {};
      return onImports((node, source, names) => {
        if (source === "@vc/kit" && names.includes("verifiedFrom")) {
          context.report({ node, message: "verifiedFrom may be imported only from a *.auth.* module (vc/verified-in-auth)." });
        }
      });
    }),
    "no-emulator-in-prod": rule("Production source files never import @vc/twins, vibestack/emulate, emulate, or @emulators/*.", (context) => {
      const file = relativeOf(context);
      const isProdSource = /^(?:apps|packages)\/[^/]+\/src\//.test(file);
      const allowed = /^packages\/(?:twins|harness|cli)\//.test(file);
      if (!isProdSource || allowed) return {};
      return onImports((node, source) => {
        if (
          source === "@vc/twins" ||
          source.startsWith("@vc/twins/") ||
          source === "vibestack/emulate" ||
          source === "emulate" ||
          source.startsWith("@emulators/")
        ) {
          context.report({ node, message: `${file} may not import ${source}: emulator code must never enter production bundles (vc/no-emulator-in-prod).` });
        }
      });
    }),
  },
};

const neverInWeb = {
  group: ["@vc/harness", "@vc/twins", "vibestack/emulate", "emulate", "@emulators/*"],
  message: "apps/web never imports @vc/harness, @vc/twins, or emulator packages (design.md §1).",
};

export default vibestackConfig({
  root,
  design: "packages/design-system",
  plugins: { js, tseslint, vibelang, react, reactHooks, refresh, boundaries, tailwind },
  ignores: ["prototype/**"],
  commented: {
    "packages/ui/.storybook/preview.ts": 1, "packages/ui/src/components/Button.meta.tsx": 4, "packages/ui/src/components/Button.tsx": 1,
    "packages/ui/src/components/Card.meta.tsx": 1, "packages/ui/src/components/Dialog.meta.tsx": 2, "packages/ui/src/components/Progress.tsx": 1,
    "packages/ui/src/lib/cn.ts": 2, "packages/ui/vite.config.ts": 1, "packages/ui/vitest.config.ts": 1,
  },
  extra: [
    {
      files: ["apps/**/*.{ts,tsx,vibe,vibex}", "packages/**/*.{ts,tsx,vibe,vibex}"],
      plugins: { vc },
      rules: {
        "vc/no-area-imports": "error",
        "vc/control-no-area-machine": "error",
        "vc/verified-in-auth": "error",
        "vc/no-emulator-in-prod": "error",
      },
    },
    {
      files: ["apps/web/**/*.{ts,tsx}"],
      rules: { "no-restricted-imports": ["error", { patterns: [...STACK_IMPORT_PATTERNS, neverInWeb] }] },
    },
  ],
});

if (import.meta.main) {
  const { spawnSync } = await import("node:child_process");
  const { mkdirSync, rmSync, statSync } = await import("node:fs");
  const { constants } = await import("node:os");
  const { default: process } = await import("node:process");
  const eslintBin = path.join(root, "node_modules", ".bin", process.platform === "win32" ? "eslint.cmd" : "eslint");
  const cacheDir = path.join(root, ".cache", "eslint");
  if (existsSync(cacheDir) && !statSync(cacheDir).isDirectory()) rmSync(cacheDir, { force: true });
  mkdirSync(cacheDir, { recursive: true });
  const cacheFlags = (name) => ["--cache", "--cache-strategy", "content", "--cache-location", path.join(cacheDir, `${name}.json`)];
  const extraArgs = process.argv.slice(2);
  let passes;
  if (extraArgs.length > 0) {
    passes = [["--max-warnings", "0", ...extraArgs]];
  } else {
    const vibeGlob = "**/*.{vibe,vibex}";
    const workspaces = ["apps", "packages"].flatMap((base) =>
      readdirSync(path.join(root, base), { withFileTypes: true })
        .filter((entry) => entry.isDirectory())
        .map((entry) => `${base}/${entry.name}`)
        .sort(),
    );
    const groups = [];
    for (let i = 0; i < workspaces.length; i += 6) groups.push(workspaces.slice(i, i + 6));
    passes = [
      [vibeGlob, "--no-error-on-unmatched-pattern", "--max-warnings", "0", ...cacheFlags("vibe")],
      ...groups.map((group, index) => [...group, "--ignore-pattern", vibeGlob, "--no-error-on-unmatched-pattern", "--max-warnings", "0", ...cacheFlags(`group-${index}`)]),
      [".", "--ignore-pattern", vibeGlob, "--ignore-pattern", "apps/**", "--ignore-pattern", "packages/**", "--max-warnings", "0", ...cacheFlags("root")],
    ];
  }
  let status = 0;
  for (const args of passes) {
    const result = spawnSync(eslintBin, args, { stdio: "inherit", cwd: root });
    if (result.error) throw result.error;
    if (result.signal) {
      status = 128 + (constants.signals[result.signal] ?? 1);
      break;
    }
    status = Math.max(status, result.status ?? 2);
  }
  process.exitCode = status;
}
