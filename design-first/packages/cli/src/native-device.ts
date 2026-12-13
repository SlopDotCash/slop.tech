// spec/builds/index.md, "Story: Create the app"
import { createHash, randomBytes } from "node:crypto";
import { execFile } from "node:child_process";
import type { ServerResponse } from "node:http";
import { copyFile, mkdtemp, open, readFile, rm } from "node:fs/promises";
import { join } from "node:path";
import { promisify } from "node:util";
import { Schema, type Option } from "effect";
import { digest, packages, preview, selectProfile, tool, type Build, type Settings } from "./native-host.ts";

type DeviceJob = Build & {
  readonly artifacts: ReadonlyArray<{ name: string; sha256: string; url: string }>;
  readonly status: string;
};
type Session = {
  id: string;
  fingerprint: string;
  jobId: string;
  platform: string;
  artifactUrl: string;
  started: number;
  last: number;
  until: number;
  access: string;
  stop: () => Promise<void>;
  frame: () => Promise<Buffer>;
  ended?: number;
  closing?: Promise<void>;
  capturing?: Promise<Buffer>;
};

interface PreviewUpload {
  readonly bytes: AsyncIterable<unknown>;
  readonly size: number;
}

async function start(config: Settings, input: typeof preview.Type, job: DeviceJob, signal: AbortSignal, upload?: PreviewUpload) {
  signal.throwIfAborted();
  const { device, template } = selectProfile(config, job);
  if (!device || device.startsWith("-")) throw new Error("An isolated test device is required");
  const work = await mkdtemp(join(config.directory, "preview-"));
  const file = join(upload ? work : join(config.directory, input.jobId), input.artifactName);
  const vm = "vc-run-" + randomBytes(12).toString("hex");
  const cleanups: (() => Promise<unknown>)[] = [() => rm(work, { recursive: true, force: true })];
  const stop = async () => {
    let failed = false;
    for (const cleanup of cleanups.reverse()) {
      try { await cleanup(); } catch { failed = true; }
    }
    if (failed) throw new Error("Preview cleanup failed");
  };
  const run = (program: string, args: string[]) => tool(program, args, work, AbortSignal.any([signal, AbortSignal.timeout(120_000)]));
  const cleanup = (program: string, args: string[]) => tool(program, args, work, AbortSignal.timeout(120_000));
  const frame = async (program: string, args: string[]) => (await promisify(execFile)(program, args, {
    cwd: work, encoding: "buffer", maxBuffer: 24 * 1024 * 1024, timeout: 15000, signal, killSignal: "SIGKILL",
    env: { PATH: process.env.PATH, HOME: process.env.HOME, USER: process.env.USER, SystemRoot: process.env.SystemRoot },
  })).stdout;
  try {
    if (upload) {
      const hash = createHash("sha256");
      let size = 0;
      const handle = await open(file, "wx", 0o600);
      try {
        for await (const bytes of upload.bytes) {
          signal.throwIfAborted();
          if (!(bytes instanceof Uint8Array) || (size += bytes.length) > upload.size) throw new Error("Unexpected preview size");
          hash.update(bytes);
          await handle.writeFile(bytes);
        }
      } finally { await handle.close(); }
      if (size !== upload.size || hash.digest("hex") !== input.sha256) throw new Error("Preview checksum mismatch");
    } else if (digest(await readFile(file)) !== input.sha256) throw new Error("Preview checksum mismatch");
    if (job.target === "ios") {
      if (!/^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i.test(device)) throw new Error("Use a simulator UDID");
      const simulator = async (...args: string[]) => (await run("xcrun", ["simctl", ...args])).stdout.trim();
      const template = (await simulator("list", "devices", "available")).split("\n").find((line) => line.includes("(" + device + ")"));
      if (!template?.trim().startsWith("vc-preview-") || !template.includes("(Shutdown)")) throw new Error("Use a dedicated, stopped simulator");
      const clone = await simulator("clone", device, vm);
      if (!/^[0-9A-F-]{36}$/i.test(clone)) throw new Error("Could not clone the simulator");
      cleanups.push(() => cleanup("xcrun", ["simctl", "delete", clone]));
      await run("ditto", ["-x", "-k", file, work]);
      await simulator("bootstatus", clone, "-b");
      cleanups.push(() => cleanup("xcrun", ["simctl", "shutdown", clone]));
      await simulator("install", clone, join(work, "App.app"));
      await simulator("launch", clone, job.appId);
      return { frame: () => frame("xcrun", ["simctl", "io", clone, "screenshot", "--type=png", "-"]), stop };
    }
    if (job.target === "android") {
      if (!/^system-images;android-[0-9]+;[A-Za-z0-9_-]+;[A-Za-z0-9_-]+$/.test(device)) throw new Error("Choose an installed Android SDK system image");
      const port = "5554";
      const serial = "emulator-" + port;
      const connected = async () => (await run("adb", ["devices", "-l"])).stdout.split("\n").find((line) => line.split(/\s/)[0] === serial);
      if (await connected()) throw new Error("The Android preview port is occupied");
      const env = { ANDROID_AVD_HOME: work };
      await tool("avdmanager", ["create", "avd", "-n", vm, "-k", device, "-d", "pixel", "-p", join(work, vm + ".avd")],
        work, AbortSignal.any([signal, AbortSignal.timeout(30_000)]), env);
      const running = tool("setpriv", ["--pdeathsig", "KILL", "emulator", "-avd", vm, "-port", port, "-no-window",
        "-no-audio", "-no-boot-anim", "-no-snapshot"], work, signal, env);
      cleanups.push(async () => {
        running.child.kill("SIGKILL");
        await running.catch(() => undefined);
      });
      const identify = async () => {
        const name = (await run("adb", ["-s", serial, "emu", "avd", "name"])).stdout.split(/\r?\n/)[0];
        if (name !== vm) throw new Error("Preview emulator changed");
      };
      await Promise.race([
        run("adb", ["-s", serial, "wait-for-device"]),
        running.then(() => { throw new Error("Preview emulator stopped"); }),
      ]);
      const transport = /\btransport_id:(\d+)\b/.exec(await connected() ?? "")?.[1];
      if (!transport) throw new Error("No preview emulator connection");
      await identify();
      const adb = (...args: string[]) => run("adb", ["-t", transport, ...args]);
      await adb("shell", 'until [ "$(getprop sys.boot_completed)" = 1 ]; do sleep 1; done');
      await identify();
      await adb("install", file);
      const activity = await adb("shell", "am", "start", "-W", "-n", job.appId + "/.MainActivity");
      if (!/Status:\s*ok/i.test(activity.stdout)) throw new Error("Android launch failed");
      return {
        frame: async () => {
          await identify();
          return await frame("adb", ["-t", transport, "exec-out", "screencap", "-p"]);
        },
        stop,
      };
    }
    const [adapter, base] = device.split(":");
    if (!/^(adapter|tart|vbox):vc-preview-[A-Za-z0-9_-]+$/.test(device)) throw new Error("Use an isolated preview VM");
    if (adapter === "adapter") {
      const args = [job.target, job.appId, base, file];
      const launcher = join(template, process.platform === "win32" ? "preview.exe" : "preview");
      cleanups.push(() => cleanup(launcher, ["close", ...args]));
      await run(launcher, ["launch", ...args]);
      return { frame: () => frame(launcher, ["capture", ...args]), stop };
    }
    if (job.target === "macos") {
      if (adapter !== "tart" || work.includes(":")) throw new Error("Use a dedicated Tart VM");
      await copyFile(file, join(work, "preview.dmg"));
      await run("tart", ["clone", base, vm]);
      cleanups.push(() => cleanup("tart", ["delete", vm]));
      const running = tool("tart", ["run", vm, "--no-graphics", "--no-clipboard", "--dir=" + work + ":ro"], work, signal);
      cleanups.push(async () => {
        await cleanup("tart", ["stop", vm]).catch(() => undefined);
        await running.catch(() => undefined);
      });
      await Promise.race([
        run("tart", ["ip", vm, "--resolver=agent", "--wait=90"]),
        running.then(() => { throw new Error("VM stopped before startup"); }),
      ]);
      await run("tart", ["exec", vm, "/bin/sh", "-ec",
        'hdiutil attach -nobrowse -readonly -mountpoint /Volumes/Preview "/Volumes/My Shared Files/preview.dmg"; open /Volumes/Preview/*.app']);
      return {
        frame: () => frame("tart", ["exec", vm, "/bin/sh", "-ec", "screencapture -x -t png /tmp/view.png; cat /tmp/view.png"]),
        stop,
      };
    }
    if (adapter !== "vbox") throw new Error("Use a dedicated VirtualBox VM");
    const vbox = (...args: string[]) => run("VBoxManage", args);
    await vbox("clonevm", base, "--name", vm, "--register");
    cleanups.push(() => cleanup("VBoxManage", ["unregistervm", vm, "--delete"]));
    const info = (await vbox("showvminfo", vm, "--machinereadable")).stdout;
    if (info.includes("SharedFolderName") || !info.includes('VMState="poweroff"')) throw new Error("Use a powered-off VM without shared folders");
    await vbox("modifyvm", vm, "--clipboard-mode=disabled", "--drag-and-drop=disabled");
    await vbox("startvm", vm, "--type", "headless");
    cleanups.push(() => cleanup("VBoxManage", ["controlvm", vm, "poweroff"]));
    await vbox("guestcontrol", vm, "waitrunlevel", "--timeout=90000", "desktop");
    const auth = ["--username=preview", "--passwordfile=" + join(config.directory, base + ".password")];
    const guest = (method: string, ...args: string[]) => vbox("guestcontrol", vm, method, ...auth, ...args);
    if (job.target === "windows") {
      const home = "C:\\Users\\preview";
      const launch = [
        "$ErrorActionPreference='Stop'",
        "$file=Join-Path $HOME '" + input.artifactName + "'",
        "$dir=Join-Path $HOME 'App'",
        "$result=Start-Process msiexec.exe -ArgumentList @('/a',$file,'/qn',('TARGETDIR='+$dir)) -PassThru -Wait",
        "if($result.ExitCode -ne 0){exit 1}",
        "$apps=@(Get-ChildItem $dir -Recurse -Filter *.exe)",
        "if($apps.Length -ne 1){exit 1}",
        "$action=New-ScheduledTaskAction -Execute $apps[0].FullName",
        "$principal=New-ScheduledTaskPrincipal -UserId preview -LogonType Interactive",
        "Register-ScheduledTask -TaskName Preview -Action $action -Principal $principal -Force",
        "Start-ScheduledTask -TaskName Preview",
      ].join("; ");
      await guest("copyto", "--target-directory=" + home, file);
      await guest("run", "--exe=C:\\Windows\\System32\\WindowsPowerShell\\v1.0\\powershell.exe", "--",
        "-NoProfile", "-NonInteractive", "-EncodedCommand", Buffer.from(launch, "utf16le").toString("base64"));
    } else {
      const app = "/home/preview/" + input.artifactName;
      await guest("copyto", "--target-directory=/home/preview", file);
      await guest("run", "--exe=/bin/chmod", "--", "700", app);
      await guest("start", "--exe=/usr/bin/env", "--", "DISPLAY=:0", "XAUTHORITY=/home/preview/.Xauthority", "APPIMAGE_EXTRACT_AND_RUN=1", app);
    }
    return {
      frame: async () => {
        const path = join(work, "view.png");
        await vbox("controlvm", vm, "screenshotpng", path);
        return await readFile(path);
      },
      stop,
    };
  } catch (error) {
    await stop();
    throw error;
  }
}

export function devices(config: Settings) {
  const sessions = new Map<string, Session>();
  let reserved: string | undefined;
  const show = (session: Session) => ({
    id: session.id, platform: session.platform, status: session.ended ? "ended" : "running",
    streamUrl: config.origin + session.access, artifactUrl: session.artifactUrl,
    billedSeconds: Math.ceil(((session.ended ?? Date.now()) - session.started) / 1000),
    idleSeconds: Math.floor(((session.ended ?? Date.now()) - session.last) / 1000),
    recordingUrl: null,
  });
  async function end(id: string, expectedJob?: string) {
    const session = sessions.get(id);
    if (!session || (expectedJob !== undefined && session.jobId !== expectedJob)) throw new Error("Unknown session");
    if (!session.closing) {
      session.ended = Math.min(Date.now(), session.until);
      session.closing = session.stop().finally(() => { reserved = undefined; });
    }
    await session.closing;
    return show(session);
  }
  return {
    end,
    close: () => Promise.all([...sessions.keys()].map((id) => end(id))),
    get: (id: string) => { const session = sessions.get(id); return session && show(session); },
    active: (jobId: string) => reserved === jobId,
    current: (jobId: string) => {
      const session = [...sessions.values()].find((s) => s.jobId === jobId && !s.ended && s.until > Date.now());
      return session && show(session);
    },
    async open(id: string, raw: unknown, find: (id: string) => Option.Option<DeviceJob>, upload?: PreviewUpload) {
      const input = Schema.decodeUnknownSync(preview)(raw);
      if (input.budget.action !== "preview") throw new Error("Preview budget required");
      const fingerprint = digest(JSON.stringify(input));
      const known = sessions.get(id);
      if (known && fingerprint === known.fingerprint) return show(known);
      const stored = find(input.jobId);
      if (known || reserved || stored._tag === "None" || stored.value.status !== "succeeded" || input.target !== stored.value.target || input.clientReference !== stored.value.clientReference ||
          input.platform !== (input.target === "ios" || input.target === "android" ? input.target : "desktop")) throw new Error("Device unavailable");
      const file = stored.value.artifacts.find((item) => item.name === input.artifactName && item.sha256 === input.sha256);
      if (!file || !file.name.endsWith(packages[input.target][0])) throw new Error("Unverified preview");
      reserved = input.jobId;
      const started = Date.now();
      const ttl = Math.min(input.budget.maxSeconds, input.idleTimeoutSeconds) * 1000;
      const deadline = AbortSignal.timeout(ttl);
      try {
        const installed = await start(config, input, stored.value, deadline, upload);
        if (deadline.aborted) {
          await installed.stop();
          deadline.throwIfAborted();
        }
        const session: Session = { id, fingerprint, jobId: input.jobId, platform: input.platform, started, last: started, until: started + ttl,
          artifactUrl: file.url, access: "/preview/" + randomBytes(32).toString("hex"), ...installed };
        sessions.set(id, session);
        deadline.addEventListener("abort", () => { void end(id).catch(() => undefined); }, { once: true });
        return show(session);
      } catch (error) {
        reserved = undefined;
        throw error;
      }
    },
    async view(path: string, response: ServerResponse) {
      const session = [...sessions.values()].find((item) => item.access === path);
      if (!session || session.ended || session.until <= Date.now()) {
        response.writeHead(410);
        response.end();
        return;
      }
      session.capturing ??= session.frame().finally(() => { session.capturing = undefined; });
      const image = await session.capturing;
      if (!image.subarray(0, 8).equals(Buffer.from("89504e470d0a1a0a", "hex")) || session.ended || Date.now() >= session.until) throw new Error("Invalid screen");
      session.last = Date.now();
      response.writeHead(200, {
        "content-type": "text/html; charset=utf-8", "cache-control": "private, no-store", "referrer-policy": "no-referrer",
        "content-security-policy": "default-src 'none'; img-src data:; frame-ancestors 'none'; base-uri 'none'",
        "x-content-type-options": "nosniff",
      });
      response.end('<!doctype html><meta name="viewport" content="width=device-width,initial-scale=1"><meta http-equiv="refresh" content="1">' +
        '<title>Device preview</title><img alt="Device preview" width="100%" src="data:image/png;base64,' + image.toString("base64") + '">');
    },
  };
}
