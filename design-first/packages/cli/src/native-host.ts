// spec/builds/index.md, "Story: Create the app"
import { createHash } from "node:crypto";
import { execFile, spawn } from "node:child_process";
import { constants } from "node:fs";
import { access, cp, mkdir, mkdtemp, readFile, rm, writeFile, lstat, readdir, realpath } from "node:fs/promises";
import { delimiter, join, isAbsolute, resolve, basename, sep } from "node:path";
import { tmpdir } from "node:os";
import { Schema } from "effect";
import { NativeBudget } from "@repo/native";

const text = Schema.NonEmptyString;
const integer = Schema.Int.check(Schema.isGreaterThan(0));
export const target = Schema.Literals(["ios", "android", "linux", "windows", "macos"]);
export const profile = Schema.Struct({
  org: text, project: text, appId: text, target, template: text,
  device: Schema.optional(text), product: Schema.optional(text),
  signing: Schema.optional(Schema.Record(Schema.String, Schema.String)),
});
export const settings = Schema.Struct({
  origin: text, directory: text, profiles: Schema.Array(profile),
});
export type Settings = typeof settings.Type;
export type Profile = typeof profile.Type;
export const spec = Schema.Struct({
  org: text, project: text, appId: text, target, platform: Schema.Literals(["macos", "windows", "linux"]),
  clientReference: text, build: integer, ref: Schema.String.check(Schema.isPattern(/^[0-9a-f]{40}$/)),
  version: Schema.String.check(Schema.isPattern(/^[0-9]+(\.[0-9]+){0,3}$/)),
  unsigned: Schema.Boolean,
});
const credentials = Schema.Record(Schema.String, Schema.String);
export const request = Schema.Struct({
  ...spec.fields, budget: NativeBudget,
  files: Schema.Array(Schema.Struct({ path: text, base64: Schema.String })),
  signingSecrets: Schema.optional(credentials),
});
export const release = Schema.Struct({
  budget: NativeBudget,
  appId: text, clientReference: text, version: text, sha256: text, name: text,
  track: Schema.Literals(["AppStore", "TestFlightExternal", "MacAppStore", "GooglePlay", "PlayClosedTesting", "MicrosoftStore", "SnapCandidate", "SnapStore"]),
  signingSecrets: credentials,
});
export const preview = Schema.Struct({
  budget: NativeBudget,
  platform: Schema.Literals(["ios", "android", "desktop"]), clientReference: text, target,
  jobId: text, artifactName: text, sha256: text, idleTimeoutSeconds: integer,
});
export type Build = typeof spec.Type;
export type Submission = Omit<typeof release.Type, "budget">;
export const hosts = { ios: "macos", android: "linux", macos: "macos", windows: "windows", linux: "linux" } as const;
export const packages = {
  ios: [".app.zip", ".ipa"], android: [".apk", ".aab"],
  macos: [".dmg", ".pkg"], windows: [".msi", ".msix"], linux: [".AppImage", ".snap"],
} as const;
export const channels = {
  AppStore: "ios", TestFlightExternal: "ios", MacAppStore: "macos", GooglePlay: "android",
  PlayClosedTesting: "android", MicrosoftStore: "windows", SnapCandidate: "linux", SnapStore: "linux",
} as const;
export const digest = (bytes: string | Uint8Array) => createHash("sha256").update(bytes).digest("hex");
export const host = process.platform === "darwin" ? "macos" : process.platform === "win32" ? "windows" : process.platform;

export function selectProfile(config: Settings, input: Pick<Build, "org" | "project" | "target" | "appId">) {
  const matches = config.profiles.filter((p) => p.org === input.org && p.project === input.project && p.target === input.target && p.appId === input.appId);
  if (matches.length !== 1 || hosts[input.target] !== host) throw new Error("No matching local signing profile");
  return matches[0];
}

export function checkSettings(input: unknown) {
  const config = Schema.decodeUnknownSync(settings)(input);
  const url = new URL(config.origin);
  if (!isAbsolute(config.directory) || !config.profiles.length || url.origin !== config.origin ||
      (url.protocol !== "https:" && (url.protocol !== "http:" || url.hostname !== "127.0.0.1"))) throw new Error("Invalid host configuration");
  for (const item of config.profiles) {
    if (!isAbsolute(item.template) || !/^[A-Za-z0-9][A-Za-z0-9._-]*$/.test(item.appId)) throw new Error("Invalid signing profile");
    selectProfile(config, item);
  }
  return config;
}

async function installed(binary: string) {
  const dirs = (process.env.PATH ?? "").split(delimiter).filter(isAbsolute);
  const candidates = process.platform === "win32" && !binary.endsWith(".exe") ? [binary + ".exe", binary + ".cmd"] : [binary];
  for (const dir of dirs) {
    for (const candidate of candidates) {
      if (await access(join(dir, candidate), constants.X_OK).then(() => true, () => false)) return true;
    }
  }
  return false;
}

export async function readiness(item: Profile) {
  const targets = {
    ios: {
      tools: ["pnpm", "xcodebuild", "xcrun", "ditto", "fastlane"],
      paths: ["node_modules/.bin/cap", "ios/App/App.xcodeproj/project.pbxproj", "ExportOptions.plist"],
    },
    android: {
      tools: ["pnpm", "java", "jarsigner", "bundletool", "adb", "avdmanager", "emulator", "setpriv", "fastlane"],
      paths: ["node_modules/.bin/cap", "android/gradlew"],
    },
    macos: { tools: ["codesign", "xcrun", "productbuild", "pkgutil", "fastlane"], paths: ["src-tauri/tauri.store.conf.json"] },
    windows: { tools: ["signtool.exe", "MakeAppx.exe", "msstore"], paths: ["store.map"] },
    linux: { tools: ["snapcraft", "unsquashfs"], paths: [] },
  };
  const { tools, paths }: { tools: string[]; paths: string[] } = targets[item.target];
  const desktop = item.target !== "ios" && item.target !== "android";
  const missing: string[] = [];
  if (desktop) {
    tools.push("cargo", "cargo-tauri");
    paths.push("src-tauri/Cargo.toml");
    if (!item.signing?.TAURI_PRIVATE_KEY && !item.signing?.TAURI_PRIVATE_KEY_PATH) missing.push("update signing key");
  }
  if (!item.device) missing.push("preview device");
  if (item.target === "windows" && !item.product) missing.push("Partner Center product ID");
  if (item.target === "macos" && !item.signing?.INSTALLER_IDENTITY) missing.push("Mac installer identity");
  if (item.target === "linux") {
    const recipe = ["snap/snapcraft.yaml", "snapcraft.yaml", ".snapcraft.yaml"];
    const exists = await Promise.all(recipe.map((file) => access(join(item.template, file)).then(() => true, () => false)));
    if (!exists.some(Boolean)) missing.push("Snapcraft recipe");
  }
  for (const name of tools) if (!await installed(name)) missing.push(name);
  for (const name of paths) {
    if (!await access(join(item.template, name), constants.R_OK).then(() => true, () => false)) missing.push(name);
  }
  return { target: item.target, appId: item.appId, missing };
}

export async function stageClient(files: typeof request.Type["files"], destination: string) {
  if (files.length > 2000 || files.length === 0) throw new Error("Empty or oversized client");
  const paths = new Map<string, string>();
  let size = 0;
  await mkdir(destination, { recursive: false });
  for (const file of files) {
    const name = file.path.replace(/^\//, "");
    const bytes = Buffer.from(file.base64, "base64");
    size += bytes.byteLength;
    const segments = name.split("/");
    if (size > 32 * 1024 * 1024 || bytes.toString("base64") !== file.base64 || paths.has(name.toLowerCase()) ||
        segments.some((segment) => !/^[a-zA-Z0-9_@-][a-zA-Z0-9_@.+ -]*$/.test(segment) ||
          /[ .]$|^(con|nul|aux|prn|com[1-9]|lpt[1-9])(\.|$)/i.test(segment))) throw new Error("Invalid client asset");
    paths.set(name.toLowerCase(), digest(bytes));
    const path = join(destination, ...segments);
    await mkdir(resolve(path, ".."), { recursive: true });
    await writeFile(path, bytes, { flag: "wx" });
  }
  if (!paths.has("index.html") || !(await lstat(join(destination, "index.html"))).size) throw new Error("Missing index");
  return async () => {
    const pending = new Map(paths);
    for (const name of await readdir(destination, { recursive: true })) {
      const path = join(destination, name);
      const info = await lstat(path);
      if (info.isDirectory()) continue;
      const key = name.split(sep).join("/").toLowerCase();
      if (!info.isFile() || digest(await readFile(path)) !== pending.get(key)) throw new Error("Client changed during packaging");
      pending.delete(key);
    }
    if (pending.size) throw new Error("Incomplete client during packaging");
  };
}

export function tool(executable: string, args: string[], cwd: string, signal: AbortSignal, extra: NodeJS.ProcessEnv = {}) {
  signal.throwIfAborted();
  const env: NodeJS.ProcessEnv = { ...extra };
  for (const key of ["PATH", "HOME", "USER", "USERPROFILE", "LANG", "SystemRoot", "TEMP", "TMP", "TMPDIR", "LOCALAPPDATA", "APPDATA", "JAVA_HOME", "ANDROID_HOME", "ANDROID_SDK_ROOT", "DEVELOPER_DIR", "RUSTUP_HOME", "CARGO_HOME", "PNPM_HOME", "DISPLAY", "XDG_RUNTIME_DIR"]) {
    if (process.env[key]) env[key] = process.env[key];
  }
  const child = spawn(executable, args, { cwd, env, detached: process.platform !== "win32", windowsHide: true, stdio: ["ignore", "pipe", "pipe"] });
  const stop = () => {
    if (child.pid === undefined) return;
    if (process.platform === "win32") {
      execFile("taskkill", ["/pid", String(child.pid), "/t", "/f"], { windowsHide: true }, () => { child.kill("SIGKILL"); });
    } else {
      try { process.kill(-child.pid, "SIGKILL"); } catch { child.kill("SIGKILL"); }
    }
  };
  const finished = new Promise<{ stdout: string; stderr: string }>((resolve, reject) => {
    const stdout: Buffer[] = [];
    const stderr: Buffer[] = [];
    let size = 0;
    const collect = (chunks: Buffer[]) => (chunk: Buffer) => {
      size += chunk.length;
      if (size > 32 * 1024 * 1024) stop();
      else chunks.push(chunk);
    };
    child.stdout.on("data", collect(stdout));
    child.stderr.on("data", collect(stderr));
    child.once("error", reject);
    child.once("close", (code) => {
      if (code !== 0 || signal.aborted || size > 32 * 1024 * 1024) reject(new Error("Native command failed or exceeded its budget"));
      else resolve({ stdout: Buffer.concat(stdout).toString(), stderr: Buffer.concat(stderr).toString() });
    });
    signal.addEventListener("abort", stop, { once: true });
    if (signal.aborted) stop();
  }).finally(() => {
    signal.removeEventListener("abort", stop);
    if (process.platform !== "win32") stop();
  });
  return Object.assign(finished, { child });
}

async function find(root: string, suffix: string) {
  const entries = await readdir(root, { recursive: true });
  const names = entries.filter((name) => name.endsWith(suffix) && !name.split(sep).slice(0, -1).some((part) => part.startsWith(".") || part.endsWith(suffix)));
  if (names.length !== 1) throw new Error("Missing or ambiguous output " + suffix);
  const path = await realpath(join(root, names[0]));
  if (!path.startsWith((await realpath(root)) + sep)) throw new Error("Output outside build");
  return path;
}

export async function packageClient(input: Omit<typeof request.Type, "budget">, profile: Profile, output: string, signal: AbortSignal) {
  const work = await mkdtemp(join(tmpdir(), "native-"));
  try {
    const root = join(work, "shell");
    await cp(profile.template, root, {
      recursive: true,
      filter: (src) => !["dist", "src-tauri/target", "android/app/build", "ios/App/build"].some((dir) => src === join(profile.template, dir)),
    });
    await rm(join(root, "dist"), { recursive: true, force: true });
    const verifyClient = await stageClient(input.files, join(root, "dist"));
    const { target, appId, build, version } = input;
    const azure = input.signingSecrets;
    const windowsIdentity = target === "windows" && !input.unsigned && azure ? {
      AZURE_TENANT_ID: azure.AZURE_TENANT_ID, AZURE_CLIENT_ID: azure.AZURE_CLIENT_ID, AZURE_CLIENT_SECRET: azure.AZURE_CLIENT_SECRET,
    } : {};
    const keys = profile.signing ?? {};
    const buildEnv = Object.fromEntries(Object.entries(keys).filter(([key]) =>
      !/^(ASC_|PLAY_|TESTFLIGHT_|SNAPCRAFT_|RELEASE_NOTES|TAURI_PRIVATE_KEY)/.test(key)));
    const run = (name: string, args: string[], cwd = root) => tool(name, args, cwd, signal, {
      ...buildEnv, ...windowsIdentity, APP_ID: appId, BUILD_NUMBER: String(build), APP_VERSION: version, CI: "true",
    });
    const save = async (src: string, ext: string) => {
      await verifyClient();
      const bytes = await readFile(src);
      if (!bytes.length) throw new Error("Empty package");
      const name = target + "-" + build + ext;
      await writeFile(join(output, name), bytes, { flag: "wx", mode: 0o600 });
      const signature = !input.unsigned && ext === packages[target][0] && target !== "android" && target !== "ios"
        ? (await readFile(src + ".sig", "utf8")).trim() : undefined;
      if (signature === "") throw new Error("Missing update signature");
      return { name, size: bytes.length, sha256: digest(bytes), signature };
    };
    const artifacts = [];
    if (target === "ios" || target === "android") {
      await run("pnpm", ["exec", "cap", "sync", target]);
      if (target === "ios") {
        const options = ["-project", "ios/App/App.xcodeproj", "-scheme", "App", "-configuration", "Release",
          "PRODUCT_BUNDLE_IDENTIFIER=" + appId, "CURRENT_PROJECT_VERSION=" + build, "MARKETING_VERSION=" + version];
        const derived = join(work, "derived");
        await run("xcodebuild", [...options, "-derivedDataPath", derived, "-destination", "generic/platform=iOS Simulator", "CODE_SIGNING_ALLOWED=NO", "build"]);
        const app = join(derived, "Build/Products/Release-iphonesimulator/App.app");
        const zipped = join(work, "App.app.zip");
        await run("ditto", ["-c", "-k", "--keepParent", app, zipped]);
        artifacts.push(await save(zipped, ".app.zip"));
        if (!input.unsigned) {
          const archive = join(work, "App.xcarchive");
          const exported = join(work, "export");
          await run("xcodebuild", [...options, "-destination", "generic/platform=iOS", "-archivePath", archive, "archive"]);
          await run("xcodebuild", ["-exportArchive", "-archivePath", archive, "-exportOptionsPlist", "ExportOptions.plist", "-exportPath", exported]);
          artifacts.push(await save(await find(exported, ".ipa"), ".ipa"));
        }
      } else {
        const android = join(root, "android");
        await run("./gradlew", ["--no-daemon", "clean", "assembleDebug", ...(input.unsigned ? [] : ["bundleRelease"])], android);
        const dir = join(android, "app/build/outputs");
        artifacts.push(await save(await find(join(dir, "apk/debug"), ".apk"), ".apk"));
        if (!input.unsigned) {
          const bundle = await find(join(dir, "bundle/release"), ".aab");
          const verification = await run("jarsigner", ["-J-Duser.language=en", "-J-Duser.country=US", "-verify", bundle]);
          if (!/jar verified\./i.test(verification.stdout) || /unsigned entries|jar is unsigned/i.test(verification.stdout + verification.stderr)) {
            throw new Error("Unsigned Android App Bundle");
          }
          const manifest = (await run("bundletool", ["dump", "manifest", "--bundle=" + bundle, "--module=base"])).stdout;
          if (!manifest.includes('package="' + appId + '"') || !manifest.includes('android:versionCode="' + build + '"') ||
              !manifest.includes('android:versionName="' + version + '"')) throw new Error("Wrong Android bundle identity");
          artifacts.push(await save(bundle, ".aab"));
        }
      }
    } else {
      const folder = join(root, "src-tauri/target/release/bundle");
      const format = target === "linux" ? "appimage" : target === "windows" ? "msi" : "dmg";
      const identityConfig = { version, identifier: appId, build: {
        frontendDist: "../dist", beforeBuildCommand: null, beforeBundleCommand: null,
      } };
      const override = JSON.stringify(identityConfig);
      const tauri = ["tauri", "build", "--ci", "--config", override, "--bundles", format];
      await verifyClient();
      await run("cargo", tauri);
      const ext = packages[target][0];
      const installer = await find(join(folder, format), ext);
      if (!input.unsigned) {
        if (target === "windows") await run("signtool.exe", ["verify", "/pa", installer]);
        if (target === "macos") {
          await run("codesign", ["--verify", "--strict", installer]);
          await run("xcrun", ["stapler", "validate", installer]);
        }
        if (!keys.TAURI_PRIVATE_KEY && !keys.TAURI_PRIVATE_KEY_PATH) throw new Error("Missing update signing key");
        await tool("cargo", ["tauri", "signer", "sign", installer], root, signal, {
          TAURI_PRIVATE_KEY: keys.TAURI_PRIVATE_KEY, TAURI_PRIVATE_KEY_PATH: keys.TAURI_PRIVATE_KEY_PATH,
          TAURI_PRIVATE_KEY_PASSWORD: keys.TAURI_PRIVATE_KEY_PASSWORD ?? "",
        });
      }
      artifacts.push(await save(installer, ext));
      if (!input.unsigned) {
        const store = join(work, "store" + packages[target][1]);
        if (target === "macos") {
          const identity = profile.signing?.INSTALLER_IDENTITY;
          if (!identity) throw new Error("Missing installer identity");
          const overrides = Schema.decodeUnknownSync(Schema.fromJsonString(Schema.Record(Schema.String, Schema.Unknown)))(
            await readFile(join(root, "src-tauri/tauri.store.conf.json"), "utf8"),
          );
          const config = JSON.stringify({ ...overrides, ...identityConfig });
          await verifyClient();
          await run("cargo", ["tauri", "build", "--ci", "--config", config, "--bundles", "app"]);
          const macApp = await find(join(folder, "macos"), ".app");
          await run("codesign", ["--verify", "--deep", "--strict", macApp]);
          await run("productbuild", ["--component", macApp, "/Applications", "--sign", identity, store]);
          await run("pkgutil", ["--check-signature", store]);
        } else if (target === "windows") {
          await run("MakeAppx.exe", ["pack", "/f", "store.map", "/p", store]);
          const unpacked = join(work, "msix");
          await run("MakeAppx.exe", ["unpack", "/p", store, "/d", unpacked]);
          const manifest = await readFile(join(unpacked, "AppxManifest.xml"), "utf8");
          const identity = /<Identity\b[^>]+>/.exec(manifest)?.[0];
          if (!identity?.includes('Name="' + appId + '"') || !identity.includes('Version="' + version + '.0"')) {
            throw new Error("Wrong Microsoft Store package identity");
          }
        } else {
          await run("snapcraft", ["pack", "--output", store]);
          const { stdout } = await run("unsquashfs", ["-cat", store, "meta/snap.yaml"]);
          const value = (name: string) => stdout.split("\n").find((line) => line.startsWith(name + ":"))
            ?.slice(name.length + 1).trim().replace(/^['"]|['"]$/g, "");
          if (value("name") !== appId || value("version") !== version) throw new Error("Wrong Snap package identity");
        }
        artifacts.push(await save(store, packages[target][1]));
      }
    }
    return artifacts;
  } finally {
    await rm(work, { recursive: true, force: true });
  }
}

export function verifySubmission(input: Submission, profile: Profile) {
  const keys = { ...profile.signing, ...input.signingSecrets };
  const required = {
    AppStore: ["ASC_KEY_ID", "ASC_ISSUER_ID", "ASC_PRIVATE_KEY"],
    MacAppStore: ["ASC_KEY_ID", "ASC_ISSUER_ID", "ASC_PRIVATE_KEY"],
    TestFlightExternal: ["ASC_KEY_ID", "ASC_ISSUER_ID", "ASC_PRIVATE_KEY", "TESTFLIGHT_GROUP", "RELEASE_NOTES"],
    PlayClosedTesting: ["PLAY_SERVICE_ACCOUNT_JSON"],
    GooglePlay: ["PLAY_SERVICE_ACCOUNT_JSON"],
    SnapStore: ["SNAPCRAFT_STORE_CREDENTIALS"],
    SnapCandidate: ["SNAPCRAFT_STORE_CREDENTIALS"],
    MicrosoftStore: [],
  };
  if (required[input.track].some((name) => !keys[name]?.trim())) throw new Error("Missing release credential");
  if (channels[input.track] === "android") {
    Schema.decodeUnknownSync(Schema.fromJsonString(Schema.Struct({ client_email: text, private_key: text })))(keys.PLAY_SERVICE_ACCOUNT_JSON);
  }
  if (input.track === "MicrosoftStore" && !profile.product) throw new Error("Missing Partner Center product");
}

export async function submit(input: Submission, profile: Profile, artifact: string, signal: AbortSignal, promote?: { readonly revision?: string }) {
  const folder = await mkdtemp(join(tmpdir(), "submit-"));
  const secrets = { ...profile.signing, ...input.signingSecrets };
  const required = (name: string) => {
    const value = secrets[name];
    if (!value) throw new Error("Missing " + name);
    return value;
  };
  try {
    const run = (program: string, args: string[], env: NodeJS.ProcessEnv = {}) => tool(program, args, folder, signal, {
      FASTLANE_SKIP_UPDATE_CHECK: "1", FASTLANE_OPT_OUT_USAGE: "1", CI: "1", ...env,
    });
    const key = join(folder, "credentials.json");
    switch (input.track) {
      case "AppStore":
      case "TestFlightExternal":
      case "MacAppStore": {
        await writeFile(key, JSON.stringify({
          key_id: required("ASC_KEY_ID"), issuer_id: required("ASC_ISSUER_ID"), key: required("ASC_PRIVATE_KEY"),
        }), { mode: 0o600 });
        const common = ["--api_key_path", key, "--app_identifier", input.appId];
        if (input.track === "TestFlightExternal") {
          await run("fastlane", ["pilot", "upload", ...common, "--ipa", artifact, "--distribute_external", "true", "--groups", required("TESTFLIGHT_GROUP"), "--changelog", required("RELEASE_NOTES")]);
        } else {
          await run("fastlane", ["deliver", ...common, "--force", "--skip_screenshots", "--skip_metadata", "--submit_for_review",
            ...(input.track === "MacAppStore" ? ["--platform", "osx", "--pkg", artifact] : promote ? ["--skip_binary_upload", "--build_number", required("BUILD_NUMBER"), "--app_version", input.version] : ["--ipa", artifact])]);
        }
        break;
      }
      case "PlayClosedTesting":
      case "GooglePlay": {
        await writeFile(key, required("PLAY_SERVICE_ACCOUNT_JSON"), { mode: 0o600 });
        await run("fastlane", ["supply", "--package_name", input.appId, "--json_key", key, "--skip_upload_metadata", "--skip_upload_images", "--skip_upload_screenshots", "--skip_upload_changelogs",
          ...(promote ? ["--track", "beta", "--track_promote_to", "production", "--version_code", required("BUILD_NUMBER"), "--skip_upload_aab", "--skip_upload_apk"] :
            ["--aab", artifact, "--track", input.track === "GooglePlay" ? "production" : "beta"])]);
        break;
      }
      case "SnapCandidate":
      case "SnapStore": {
        const env = { SNAPCRAFT_STORE_CREDENTIALS: required("SNAPCRAFT_STORE_CREDENTIALS") };
        if (promote) {
          if (!promote.revision || !/^\d+$/.test(promote.revision)) throw new Error("No verified Snap candidate");
          await run("snapcraft", ["release", input.appId, promote.revision, "stable"], env);
          return promote.revision;
        }
        const result = await run("snapcraft", ["upload", artifact, "--release", input.track === "SnapStore" ? "stable" : "candidate"], env);
        return /[Rr]evision\s+(\d+)/.exec(result.stdout + result.stderr)?.[1];
      }
      case "MicrosoftStore": {
        const packageFile = join(folder, basename(artifact));
        await cp(artifact, packageFile);
        await run("msstore", ["publish", folder, "--inputFile", packageFile, "--appId", profile.product ?? input.appId]);
        break;
      }
    }
    return undefined;
  } finally {
    await rm(folder, { recursive: true, force: true });
  }
}
