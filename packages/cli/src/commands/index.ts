import { appCheckCommand } from "./app-check.ts";
import { githubActionsCommand } from "./github-actions.ts";
import { defineLazyCommand, type RegisteredCommand } from "../runner.ts";
import { snapshotsCommand } from "./snapshots.ts";
import { nativeCommand } from "./native.ts";
import { cellsCommand } from "./cells.ts";
import { citationsCommand } from "./citations.ts";
import { guestsCommand } from "./guests.ts";
import { seedCommand } from "./seed.ts";
import { staffCommand } from "./staff.ts";
import { statusCommand } from "./status.ts";
import { stripeWebhookCommand } from "./stripe-webhook.ts";
import { twinCommand } from "./twin.ts";

const deployCommand = defineLazyCommand({
  name: "deploy",
  summary: "Plan, deploy, verify, or destroy Cloudflare infrastructure via Alchemy",
  usage: "pnpm cli deploy [--stage <name>] [--dry-run | --destroy | --verify [--url <url> [--dist <directory>]]] [--json]\n       pnpm cli deploy --stage <name> --check-connections <request.json> [--json]",
  flags: {
    stage: {
      kind: "string",
      short: "s",
      once: true,
      description: "Target stage (defaults to worktree-scoped dev_<user>_<worktree>)",
    },
    dist: {
      kind: "string", once: true,
      description: "Compare the homepage and examples at --url with this Studio web build",
    },
    "check-connections": {
      kind: "string", once: true,
      description: "Check the setup request from Build against the operator configuration without deploying",
    },
    "dry-run": {
      kind: "boolean",
      description: "Run `alchemy plan` without mutating cloud resources",
    },
    verify: {
      kind: "boolean",
      description: "Deploy and verify live HTTP endpoints, or use --url to verify without deploying",
    },
    destroy: {
      kind: "boolean",
      description: "Destroy resources for the target stage",
    },
    url: {
      kind: "string",
      once: true,
      description: "Verify an existing release at this base URL (requires --verify)",
    },
  },
  load: async () => (await import("./deploy.ts")).runDeploy,
});

const deviceCommand = defineLazyCommand({
  name: "device",
  summary: "Serve the app on the local network with hot reload, and print a QR code for a phone",
  usage: "pnpm cli device [--app <path>] [--port <number>] [--host <address>] [--ios] [--android] [--target <device>] [--https] [--json]",
  flags: {
    app: {
      kind: "string",
      short: "a",
      description: "App package to serve (defaults to apps/web)",
    },
    port: {
      kind: "string",
      short: "p",
      description: "Port to serve on, and no other (defaults to the app's Vite port, or the next free one)",
    },
    host: {
      kind: "string",
      description: "IPv4 address to serve on (defaults to every network address, Wi-Fi and Ethernet listed first)",
    },
    ios: {
      kind: "boolean",
      description: "Open the app in an iOS Simulator, booting one if none is",
    },
    android: {
      kind: "boolean",
      description: "Open the app in an Android emulator, or a phone attached over USB, booting the only AVD if none is attached",
    },
    target: {
      kind: "string",
      description: "The simulator's name or UDID, or the AVD's name or adb serial, to open with --ios or --android",
    },
    https: {
      kind: "boolean",
      description: "Serve over HTTPS with a self-signed certificate, for what a phone's browser allows only on a secure page",
    },
  },
  load: async () => (await import("./device.ts")).runDevice,
});

export const commands: readonly RegisteredCommand[] = [
  appCheckCommand,
  deployCommand, githubActionsCommand, nativeCommand, snapshotsCommand, statusCommand, deviceCommand, twinCommand, seedCommand, cellsCommand, staffCommand, citationsCommand, guestsCommand, stripeWebhookCommand,
];
