import { mkdirSync, readFileSync, readdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { Script } from "node:vm";

const root = import.meta.dirname;
const src = join(root, "src");
const read = (name) => readFileSync(join(src, name), "utf8");

const args = process.argv.slice(2);
const option = (name) => (args.includes(name) ? args[args.indexOf(name) + 1] : undefined);
const only = option("--screens")?.split(",");
const out = option("--out") ?? root;
mkdirSync(out, { recursive: true });

const screens = readdirSync(join(src, "screens"))
  .filter((name) => name.endsWith(".js") && (!only || only.includes(name.slice(0, -3))))
  .sort();
const css = readdirSync(join(src, "screens")).filter((name) => name.endsWith(".css") && (!only || only.includes(name.slice(0, -4)))).sort();
const script = [read("core.js"), read("data.js"), ...screens.map((name) => read(join("screens", name))), read("demo.js"), read("boot.js")]
  .join("\n")
  .replaceAll("</script", "<\\/script");

new Script(script, { filename: "prototype.js" });

const [meta, mount] = read("page.html").trim().split(/\n(?=<div )/);
const head = `${meta}
<style>
${[read("styles.css"), ...css.map((name) => read(join("screens", name)))].map((text) => text.trim()).join("\n")}
</style>`;
const body = `${mount}
<script>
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
<style>html{color-scheme:light}body{margin:0}img{max-width:100%}[hidden]{display:none!important}</style>
${head}
</head>
<body>
${body}
</body>
</html>
`,
);

process.stdout.write(`built ${screens.length} screens, ${((head.length + body.length) / 1024).toFixed(0)} KB\n`);
