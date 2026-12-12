import { mkdirSync, readFileSync, readdirSync, writeFileSync } from "node:fs";
import { createRequire } from "node:module";
import { build } from "vite";
import vibelang from "vibelang-vite";
import { join, relative } from "node:path";

const root = import.meta.dirname;
const src = join(root, "src");
const read = (name) => readFileSync(join(src, name), "utf8");

const args = process.argv.slice(2);
const option = (name) => (args.includes(name) ? args[args.indexOf(name) + 1] : undefined);
const only = option("--screens")?.split(",");
const out = option("--out") ?? root;
mkdirSync(out, { recursive: true });

const web = join(root, "../apps/web");
const app = createRequire(join(web, "package.json"));
const { default: tailwind } = await import(app.resolve("@tailwindcss/vite"));
const assets = relative(out, join(web, "public")).replaceAll("\\", "/");
const bundle = await build({
  configFile: false,
  resolve: { dedupe: ["react", "react-dom"] },
  root: web,
  logLevel: "error",
  publicDir: false,
  define: { "process.env.NODE_ENV": '"production"' },
  plugins: [
    {
      name: "portable-studio",
      enforce: "pre",
      transform(code, id) {
        if (id.endsWith("/Showcase.tsx")) return code.replaceAll('"/showcase/', '"' + assets + '/showcase/');
        if (id.endsWith("/packs.vibe")) return code.replace('"/guest/', '"' + assets + '/guest/');
        if (id.endsWith("/Icon.tsx")) return code.replace('"/icon.svg#brand"', '"' + assets + '/icon.svg#brand"');
        if (id.endsWith("/Guest.tsx")) return code.replaceAll('"/#made"', '"?#made"').replace('"/examples/"', '"?example="');
      },
    },
    vibelang(),
    tailwind(),
  ],
  build: {
    write: false,
    lib: { entry: join(src, "Studio.tsx"), name: "Studio", formats: ["iife"] },
  },
});
const { output } = Array.isArray(bundle) ? bundle[0] : bundle;
const studio = output.find((chunk) => chunk.type === "chunk" && chunk.isEntry).code;
const css = output.find((chunk) => chunk.fileName.endsWith(".css")).source.replaceAll("/fonts/", assets + "/fonts/");

const screens = readdirSync(join(src, "screens"))
  .filter((name) => name.endsWith(".js") && (!only || only.includes(name.slice(0, -3))))
  .sort();
const script = [read("core.js"), read("data.js"), ...screens.map((name) => read(join("screens", name))), read("demo.js"), read("boot.js")]
  .join("\n")
  .replaceAll("</script", "<\\/script");

const head = `${read("head.html").trim()}
<style id="components">${css}</style>
<style id="simulation">
${read("styles.css").trim()}
</style>`;
const body = `<div id="app"></div>
<script>
${studio.replaceAll("</script", "<\\/script")}
${script}
</script>`;

writeFileSync(join(out, "artifact.html"), `${head}\n${body}\n`);
writeFileSync(
  join(out, "index.html"),
  `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover">
<style>body{margin:0}img{max-width:100%}[hidden]{display:none!important}</style>
${head}
</head>
<body>
${body}
</body>
</html>
`,
);

process.stdout.write(`built ${screens.length} screens, ${((head.length + body.length) / 1024).toFixed(0)} KB\n`);
