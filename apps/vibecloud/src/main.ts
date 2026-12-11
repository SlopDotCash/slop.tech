#!/usr/bin/env node
import { runVibecloudCli } from "./cli.ts";

async function readStdinIfPiped(): Promise<string> {
  if (process.stdin.isTTY) return "";
  const chunks: Buffer[] = [];
  for await (const chunk of process.stdin) {
    chunks.push(typeof chunk === "string" ? Buffer.from(chunk, "utf8") : (chunk as Buffer));
  }
  return Buffer.concat(chunks).toString("utf8");
}

const argv = process.argv.slice(2);
const needsStdin = argv[0] === "git-credential";
const stdin = needsStdin ? await readStdinIfPiped() : "";

process.exitCode = await runVibecloudCli({
  argv,
  cwd: process.cwd(),
  stdin,
  env: process.env,
  io: {
    writeOut: (text) => {
      process.stdout.write(text);
    },
    writeErr: (text) => {
      process.stderr.write(text);
    },
  },
});
