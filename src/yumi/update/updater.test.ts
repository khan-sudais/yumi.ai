import { spawnSync } from "node:child_process";
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { createServer, type AddressInfo } from "node:net";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { UpdateView } from "../licence/decide.js";
import { YUMI_UPDATE_HELPER_SCRIPT } from "./helper-script.js";
import {
  planYumiUpdate,
  resolveYumiRegistries,
  readLastYumiUpdateResult,
  startYumiUpdateInBackground,
  resolveGlobalInstall,
  type YumiUpdatePlan,
} from "./updater.js";

const INT = (n: number) => `sha512-${Buffer.alloc(64, n).toString("base64")}`;
const MIRROR = "https://registry.npmmirror.com";
const NPMJS = "https://registry.npmjs.org";

function fakeFetch(
  servers: Record<
    string,
    { delayMs?: number; latest: string; versions: Record<string, string> } | "down"
  >,
): typeof fetch {
  return (async (url: string | URL) => {
    const base = String(url).replace(/\/yumi-ai$/, "");
    const s = servers[base];
    if (!s || s === "down") throw new TypeError("fetch failed");
    await new Promise((r) => setTimeout(r, s.delayMs ?? 0));
    const versions = Object.fromEntries(
      Object.entries(s.versions).map(([v, integrity]) => [v, { dist: { integrity } }]),
    );
    return new Response(JSON.stringify({ "dist-tags": { latest: s.latest }, versions }), {
      status: 200,
    });
  }) as typeof fetch;
}

const offer = (over: Partial<UpdateView> = {}): UpdateView => ({
  current: "1.0.0",
  latest: "1.1.0",
  integrity: INT(1),
  min: null,
  notes_en: null,
  notes_zh: null,
  available: true,
  required: false,
  ...over,
});

const base = {
  mode: "background" as const,
  service: true,
  pkgRoot: "/usr/lib/node_modules/yumi-ai",
  node: "/usr/bin/node",
  npmCli: "/usr/lib/node_modules/npm/bin/npm-cli.js",
  previous: "1.0.0",
  stateDir: "/tmp/yumi-state",
};

describe("Windows: secret-free settings and the WMI start", () => {
  it("keeps system and npm settings for the helper's commands, never API keys or npm tokens", async () => {
    vi.stubEnv("OPENCLAW_PROFILE", "yumi");
    vi.stubEnv("OPENAI_API_KEY", "sk-secret");
    vi.stubEnv("npm_config__authToken", "npm-secret");
    vi.stubEnv("npm_config_registry", "https://registry.npmmirror.com/");
    vi.stubEnv("APPDATA", "C:\\Users\\a\\AppData\\Roaming");
    try {
      const r = await planYumiUpdate({
        ...base,
        platform: "win32",
        offer: offer(),
        fetchImpl: fakeFetch({
          [MIRROR]: { latest: "1.1.0", versions: { "1.1.0": INT(1) } },
          [NPMJS]: "down",
        }),
      });
      const env = r.ok ? r.plan.childEnv : null;
      expect(env).toMatchObject({
        npm_config_registry: "https://registry.npmmirror.com/",
        APPDATA: "C:\\Users\\a\\AppData\\Roaming",
      });
      expect(JSON.stringify(env)).not.toMatch(/secret/);
      expect(r.ok && r.plan.windowsTaskName).toBe("YUMI AI Gateway");
    } finally {
      vi.unstubAllEnvs();
    }
  });

  it("starts the helper through WMI (Win32_Process.Create) so ending the service cannot end it", () => {
    const dir = mkdtempSync(join(tmpdir(), "yumi-wmi-test-"));
    try {
      const bin = join(dir, "bin");
      mkdirSync(bin);
      // Stand-in for powershell.exe: records its arguments and answers like Invoke-CimMethod (the new process id).
      writeFileSync(
        join(bin, "powershell.exe"),
        `#!/bin/sh\nprintf '%s' "$*" > "${join(dir, "ps.txt")}"\necho 4242\n`,
        { mode: 0o755 },
      );
      const plan = {
        ...({} as YumiUpdatePlan),
        node: "C:\\Program Files\\nodejs\\node.exe",
        log: join(dir, "state", "logs", "yumi-update.log"),
        env: { PATH: `${bin}:${process.env.PATH ?? ""}` },
      } as YumiUpdatePlan;
      const started = startYumiUpdateInBackground(plan, "win32");
      expect(started).toEqual({ method: "wmi", pid: 4242 });
      const ps = readFileSync(join(dir, "ps.txt"), "utf8");
      expect(ps).toContain("Invoke-CimMethod -ClassName Win32_Process -MethodName Create");
      expect(ps).toContain('"C:\\Program Files\\nodejs\\node.exe"');
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });
});

describe("update helper on a Mac", () => {
  function macPlan(dir: string, launchctlExit: number): YumiUpdatePlan {
    const bin = join(dir, "bin");
    mkdirSync(bin, { recursive: true });
    // Stand-in for launchctl: records its arguments and a copy of the job file it was given.
    writeFileSync(
      join(bin, "launchctl"),
      `#!/bin/sh\nprintf '%s\\n' "$*" > "${join(dir, "launchctl.txt")}"\ncp "$3" "${join(dir, "job.plist")}"\nexit ${launchctlExit}\n`,
      { mode: 0o755 },
    );
    return {
      ...({} as YumiUpdatePlan),
      node: "/Users/test/YUMI Node/bin/node",
      log: join(dir, "state", "logs", "yumi-update.log"),
      env: { PATH: `${bin}:${process.env.PATH ?? ""}` },
    } as YumiUpdatePlan;
  }

  it("starts the helper as its own launchd job, outside YUMI's service, so the service can be stopped", () => {
    const dir = mkdtempSync(join(tmpdir(), "yumi-launchd-test-"));
    try {
      const started = startYumiUpdateInBackground(macPlan(dir, 0), "darwin");
      expect(started).toEqual({ method: "launchd", pid: null });
      const args = readFileSync(join(dir, "launchctl.txt"), "utf8").trim().split(" ");
      expect(args[0]).toBe("bootstrap");
      expect(args[1]).toBe(`gui/${process.getuid?.()}`);
      const job = readFileSync(join(dir, "job.plist"), "utf8");
      const label = /<key>Label<\/key><string>(ai\.yumi\.update\.[0-9.]+)<\/string>/.exec(job)?.[1];
      expect(label).toBeDefined();
      // node, helper script, its parameters, and the job's own label (so the helper can unload it at the end).
      expect(job).toContain("<string>/Users/test/YUMI Node/bin/node</string>");
      expect(job).toMatch(/yumi-update-helper\.mjs<\/string><string>[^<]+params\.json<\/string>/);
      expect(job).toContain(`<string>${label}</string></array>`);
      expect(job).toContain("<key>RunAtLoad</key><true/><key>AbandonProcessGroup</key><true/>");
      expect(job).not.toContain("KeepAlive");
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });

  it("falls back to a detached helper when launchd refuses the job", () => {
    const dir = mkdtempSync(join(tmpdir(), "yumi-launchd-test-"));
    try {
      // "true" stands in for node, so no real helper runs in the background.
      const plan = { ...macPlan(dir, 5), node: "true" };
      const started = startYumiUpdateInBackground(plan, "darwin");
      expect(started.method).toBe("detached");
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });
});

describe("resolveGlobalInstall", () => {
  it("finds the npm -g prefix on Windows and Linux/macOS, refuses other layouts", () => {
    expect(
      resolveGlobalInstall(
        "C:\\Users\\a\\AppData\\Roaming\\npm\\node_modules\\yumi-ai".replaceAll("\\", "/"),
        "win32",
      ),
    ).toEqual({
      pkgRoot: "C:/Users/a/AppData/Roaming/npm/node_modules/yumi-ai",
      prefix: "C:/Users/a/AppData/Roaming/npm",
    });
    expect(resolveGlobalInstall("/usr/local/lib/node_modules/yumi-ai", "linux")).toEqual({
      pkgRoot: "/usr/local/lib/node_modules/yumi-ai",
      prefix: "/usr/local",
    });
    expect(resolveGlobalInstall("/home/a/src/yumi.ai", "linux")).toBeNull();
    expect(resolveGlobalInstall(null, "linux")).toBeNull();
  });
});

describe("resolveYumiRegistries", () => {
  it("uses YUMI_UPDATE_REGISTRIES when set, otherwise the China mirror and npmjs.org", () => {
    expect(resolveYumiRegistries({})).toEqual([MIRROR, NPMJS]);
    expect(
      resolveYumiRegistries({ YUMI_UPDATE_REGISTRIES: " http://127.0.0.1:4873/ , not a url" }),
    ).toEqual(["http://127.0.0.1:4873"]);
  });
});

describe("planYumiUpdate", () => {
  it("does not hand this process's YUMI_VERSION to the new version (it would report the old number)", async () => {
    vi.stubEnv("YUMI_VERSION", "1.0.0");
    vi.stubEnv("YUMI_AGENT_EXEC", "1");
    try {
      const r = await planYumiUpdate({
        ...base,
        offer: offer(),
        fetchImpl: fakeFetch({
          [MIRROR]: { latest: "1.1.0", versions: { "1.1.0": INT(1) } },
          [NPMJS]: "down",
        }),
      });
      expect(r.ok && r.plan.env.YUMI_VERSION).toBeUndefined();
      expect(r.ok && r.plan.env.YUMI_AGENT_EXEC).toBeUndefined();
    } finally {
      vi.unstubAllEnvs();
    }
  });

  it("uses the signed offer; only registries with exactly that fingerprint; fastest first", async () => {
    const r = await planYumiUpdate({
      ...base,
      offer: offer(),
      fetchImpl: fakeFetch({
        [MIRROR]: { delayMs: 5, latest: "1.1.0", versions: { "1.0.0": INT(0), "1.1.0": INT(1) } },
        [NPMJS]: { delayMs: 60, latest: "1.1.0", versions: { "1.0.0": INT(0), "1.1.0": INT(1) } },
      }),
    });
    expect(r.ok && r.plan).toMatchObject({
      target: "1.1.0",
      previous: "1.0.0",
      integrity: INT(1),
      registries: [MIRROR, NPMJS],
      prefix: "/usr",
    });
  });

  it("refuses with the exact command when YUMI's files belong to the administrator (sudo install)", async () => {
    const fetchImpl = fakeFetch({
      [MIRROR]: "down",
      [NPMJS]: { latest: "1.1.0", versions: { "1.1.0": INT(1) } },
    });
    const mac = await planYumiUpdate({
      ...base,
      offer: offer(),
      fetchImpl,
      platform: "darwin",
      canReplace: () => false,
    });
    expect(mac).toEqual({
      ok: false,
      message:
        "YUMI AI was installed with administrator rights (sudo), so it cannot update itself. In Terminal run: sudo npm install -g yumi-ai@1.1.0",
    });
    const win = await planYumiUpdate({
      ...base,
      offer: offer(),
      fetchImpl,
      platform: "win32",
      canReplace: () => false,
    });
    expect(!win.ok && win.message).toContain("Open Command Prompt as administrator");
  });

  it("drops a mirror that serves a different file, and refuses when nobody has the signed file", async () => {
    const r = await planYumiUpdate({
      ...base,
      offer: offer(),
      fetchImpl: fakeFetch({
        [MIRROR]: { latest: "0.0.0-stage", versions: { "1.1.0": INT(9) } },
        [NPMJS]: { latest: "1.1.0", versions: { "1.1.0": INT(1) } },
      }),
    });
    expect(r.ok && r.plan.registries).toEqual([NPMJS]);
    const none = await planYumiUpdate({
      ...base,
      offer: offer(),
      fetchImpl: fakeFetch({ [MIRROR]: { latest: "1.0.0", versions: {} }, [NPMJS]: "down" }),
    });
    expect(none).toMatchObject({
      ok: false,
      message: expect.stringContaining("do not have the exact YUMI AI 1.1.0 file yet"),
    });
  });

  it("without an offer: npm's latest and npmjs.org's fingerprint; up to date is not an error", async () => {
    const fetchImpl = fakeFetch({
      [MIRROR]: { latest: "1.1.0", versions: { "1.1.0": INT(1) } },
      [NPMJS]: { latest: "1.1.0", versions: { "1.1.0": INT(1) } },
    });
    const r = await planYumiUpdate({ ...base, offer: null, fetchImpl });
    expect(r.ok && r.plan).toMatchObject({ target: "1.1.0", integrity: INT(1) });
    const same = await planYumiUpdate({ ...base, previous: "1.1.0", offer: null, fetchImpl });
    expect(same).toMatchObject({ ok: false, upToDate: true });
  });

  it("explains a non-global install and missing npm", async () => {
    expect(
      await planYumiUpdate({ ...base, pkgRoot: "/home/a/yumi.ai", offer: null }),
    ).toMatchObject({ ok: false, message: expect.stringContaining("npm install -g yumi-ai") });
    expect(await planYumiUpdate({ ...base, npmCli: null, offer: null })).toMatchObject({
      ok: false,
      message: expect.stringContaining("npm was not found"),
    });
  });
});

// ---------------------------------------------------------------- the real helper against a fake npm and a fake YUMI

const FAKE_NPM = `
import fs from "node:fs";
import path from "node:path";
const a = process.argv.slice(2);
const spec = a.find((x) => x.startsWith("yumi-ai@")).slice(8);
const reg = a.find((x) => x.startsWith("--registry=")).slice(11);
const prefix = a[a.indexOf("--prefix") + 1];
fs.appendFileSync(process.env.FAKE_CALLS, "npm " + spec + " " + reg + "\\n");
fs.appendFileSync(process.env.FAKE_CALLS + ".npm-args", JSON.stringify(a) + "\\n");
const fail = (process.env.FAKE_FAIL || "").split(",");
if (fail.includes(spec) || fail.includes(reg)) { console.error("npm ERR! EBUSY"); process.exit(1); }
const dir = path.join(prefix, "lib", "node_modules", "yumi-ai");
fs.mkdirSync(dir, { recursive: true });
fs.writeFileSync(path.join(dir, "package.json"), JSON.stringify({ name: "yumi-ai", version: spec }));
`;
const FAKE_YUMI = `
import fs from "node:fs";
const v = JSON.parse(fs.readFileSync(new URL("./package.json", import.meta.url), "utf8")).version;
const a = process.argv.slice(2);
if (a[0] === "--version") { if (process.env.FAKE_BROKEN === v) process.exit(1); console.log("YUMI AI " + v + " (engine x)"); process.exit(0); }
fs.appendFileSync(process.env.FAKE_CALLS, a.join(" ") + " (" + v + ")\\n");
`;

describe("update helper (real script)", () => {
  let dir: string;
  afterEach(() => rmSync(dir, { recursive: true, force: true }));

  function setup(
    env: Record<string, string>,
    extra: Partial<
      Pick<
        YumiUpdatePlan,
        "windowsTaskName" | "port" | "startWaitS" | "taskCheckS" | "waitPids" | "childEnv"
      >
    > = {},
    opts: { childEnvOnly?: boolean } = {},
  ) {
    dir = mkdtempSync(join(tmpdir(), "yumi-upd-test-"));
    const prefix = join(dir, "prefix");
    const pkgRoot = join(prefix, "lib", "node_modules", "yumi-ai");
    mkdirSync(pkgRoot, { recursive: true });
    writeFileSync(
      join(pkgRoot, "package.json"),
      JSON.stringify({ name: "yumi-ai", version: "1.0.0" }),
    );
    writeFileSync(join(pkgRoot, "yumi.mjs"), FAKE_YUMI);
    // npm -g replaces the package folder, so the fake YUMI entry has to survive: keep it next to package.json.
    writeFileSync(join(dir, "npm-cli.mjs"), FAKE_NPM);
    // Like the real updater: the helper runs from its own folder and removes that folder when done.
    const run = join(dir, "run");
    mkdirSync(run);
    writeFileSync(join(run, "helper.mjs"), YUMI_UPDATE_HELPER_SCRIPT);
    const calls = join(dir, "calls.txt");
    writeFileSync(calls, "");
    const plan: YumiUpdatePlan = {
      mode: "background",
      previous: "1.0.0",
      target: "1.1.0",
      integrity: INT(1),
      registries: [MIRROR, NPMJS],
      node: process.execPath,
      npmCli: join(dir, "npm-cli.mjs"),
      entry: join(pkgRoot, "yumi.mjs"),
      pkgRoot,
      prefix,
      log: join(dir, "state", "logs", "yumi-update.log"),
      service: true,
      windowsTaskName: null,
      port: null,
      startWaitS: 600,
      taskCheckS: 30,
      waitPids: [],
      installTimeoutS: 60,
      env: {},
      childEnv: null,
      ...extra,
    };
    // Stand-in for schtasks.exe (Windows Task Scheduler), found on PATH like the real one.
    const bin = join(dir, "bin");
    mkdirSync(bin);
    writeFileSync(
      join(bin, "schtasks.exe"),
      '#!/bin/sh\necho "schtasks $*" >> "$FAKE_CALLS"\n[ "$1" = /Run ] && echo run >> "$FAKE_CALLS.runs"\nexit 0\n',
      { mode: 0o755 },
    );
    // Stand-in for the task state check: "running" (4) once /Run was requested FAKE_RUNS_NEEDED times, else "ready" (3).
    writeFileSync(
      join(bin, "powershell.exe"),
      '#!/bin/sh\nprintf "%s\\n" "$*" > "$FAKE_CALLS.ps"\nn=$(cat "$FAKE_CALLS.runs" 2>/dev/null | wc -l)\nif [ "$n" -ge "${FAKE_RUNS_NEEDED:-1}" ]; then echo 4; else echo 3; fi\n',
      { mode: 0o755 },
    );
    if (opts.childEnvOnly) plan.childEnv = { FAKE_CALLS: calls };
    const { env: _unused, ...onDisk } = plan;
    writeFileSync(join(run, "params.json"), JSON.stringify(onDisk));
    const r = spawnSync(process.execPath, [join(run, "helper.mjs"), join(run, "params.json")], {
      encoding: "utf8",
      env: opts.childEnvOnly
        ? { PATH: process.env.PATH ?? "" }
        : {
            ...process.env,
            PATH: `${bin}${process.platform === "win32" ? ";" : ":"}${process.env.PATH ?? ""}`,
            FAKE_CALLS: calls,
            ...env,
          },
    });
    const version = JSON.parse(readFileSync(join(pkgRoot, "package.json"), "utf8")).version;
    expect(existsSync(run)).toBe(false);
    return {
      code: r.status,
      calls: readFileSync(calls, "utf8").trim().split("\n"),
      version,
      last: readLastYumiUpdateResult(join(dir, "state")),
      log: readFileSync(join(dir, "state", "logs", "yumi-update.log"), "utf8"),
    };
  }

  it("stops YUMI, installs from the fastest registry, checks the version, starts YUMI", () => {
    const r = setup({});
    expect(r.code).toBe(0);
    expect(r.version).toBe("1.1.0");
    expect(r.calls).toEqual([
      "gateway stop --force (1.0.0)",
      `npm 1.1.0 ${MIRROR}`,
      "gateway start (1.1.0)",
    ]);
    expect(r.last).toMatchObject({ result: "ok", detail: "1.1.0" });
    // npm 12 runs install scripts only when allowed by name (YUMI's own clean-up after an update included).
    const npmArgs = JSON.parse(
      readFileSync(join(dir, "calls.txt.npm-args"), "utf8").trim(),
    ) as string[];
    expect(npmArgs).toContain(
      "--allow-scripts=yumi-ai,koffi,esbuild,protobufjs,baileys,@google/genai",
    );
  });

  it("falls back to the next registry when the first one fails", () => {
    const r = setup({ FAKE_FAIL: MIRROR });
    expect(r.code).toBe(0);
    expect(r.calls).toEqual([
      "gateway stop --force (1.0.0)",
      `npm 1.1.0 ${MIRROR}`,
      `npm 1.1.0 ${NPMJS}`,
      "gateway start (1.1.0)",
    ]);
  });

  it("puts the previous version back when the new one cannot be installed, and starts YUMI again", () => {
    const r = setup({ FAKE_FAIL: "1.1.0" });
    expect(r.code).toBe(3);
    expect(r.version).toBe("1.0.0");
    expect(r.calls.at(-1)).toBe("gateway start (1.0.0)");
    expect(r.last).toMatchObject({ result: "rolled-back" });
  });

  it.runIf(process.platform !== "win32")(
    "Windows service: stops and starts the scheduled task with schtasks.exe and waits until YUMI answers",
    async () => {
      const server = createServer();
      await new Promise<void>((r) => server.listen(0, "127.0.0.1", r));
      const port = (server.address() as AddressInfo).port;
      try {
        const r = setup({}, { windowsTaskName: "YUMI AI Gateway", port });
        expect(r.code).toBe(0);
        expect(r.calls).toEqual([
          "schtasks /End /TN YUMI AI Gateway",
          `npm 1.1.0 ${MIRROR}`,
          "schtasks /Run /TN YUMI AI Gateway",
        ]);
        expect(r.log).toMatch(/YUMI AI is running again/);
      } finally {
        server.close();
      }
    },
  );

  it.runIf(process.platform !== "win32")(
    "Windows service: starts the task again when Windows ignored the first start (task stayed not running)",
    () => {
      const r = setup(
        { FAKE_RUNS_NEEDED: "2" },
        { windowsTaskName: "YUMI AI Gateway", taskCheckS: 1 },
      );
      expect(r.code).toBe(0);
      expect(r.calls.filter((c) => c === "schtasks /Run /TN YUMI AI Gateway")).toHaveLength(2);
      expect(r.log).toMatch(/the YUMI AI task did not start \(task state 3\); starting it again/);
      expect(r.log).toMatch(/the YUMI AI task is running \(start attempt 2\)/);
      // The state is read through Task Scheduler's COM object (same on every Windows language).
      const ps = readFileSync(join(dir, "calls.txt.ps"), "utf8");
      expect(ps).toContain("GetFolder('\\').GetTask($env:YUMI_TASK_NAME).State");
    },
    20_000,
  );

  it.runIf(process.platform !== "win32")(
    "when YUMI is started but not answering yet, says it may still be loading (the update itself worked)",
    async () => {
      // A port nobody listens on: open a server only to learn a free port, then close it.
      const server = createServer();
      await new Promise<void>((r) => server.listen(0, "127.0.0.1", r));
      const port = (server.address() as AddressInfo).port;
      await new Promise<void>((r) => server.close(() => r()));
      const r = setup({}, { windowsTaskName: "YUMI AI Gateway", port, startWaitS: 1 });
      expect(r.code).toBe(0);
      expect(r.calls.at(-1)).toBe("schtasks /Run /TN YUMI AI Gateway");
      expect(r.log).toMatch(
        /was started but is not answering yet after \d+ s\. It may still be loading\./,
      );
      expect(r.log).not.toMatch(/did not come back/);
      expect(r.last).toMatchObject({ result: "ok" });
    },
    20_000,
  );

  it.runIf(process.platform !== "win32")(
    "waits for the given processes, and its commands get the safe settings it was given (Windows: started by WMI)",
    () => {
      // Started through a shell so the finished process is reaped by the system (a child of this blocked test would not be).
      const sleeperPid = Number(
        spawnSync(
          "sh",
          ["-c", `"${process.execPath}" -e "setTimeout(() => {}, 1500)" >/dev/null 2>&1 & echo $!`],
          {
            encoding: "utf8",
          },
        ).stdout.trim(),
      );
      const started = Date.now();
      const r = setup({}, { waitPids: [sleeperPid] }, { childEnvOnly: true });
      expect(Date.now() - started).toBeGreaterThanOrEqual(1000);
      expect(r.code).toBe(0);
      expect(r.calls).toContain(`npm 1.1.0 ${MIRROR}`);
    },
  );

  it("puts the previous version back when the new one is installed but does not run", () => {
    const r = setup({ FAKE_BROKEN: "1.1.0" });
    expect(r.code).toBe(3);
    expect(r.version).toBe("1.0.0");
    expect(r.calls).toContain(`npm 1.0.0 ${MIRROR}`);
    expect(r.calls.at(-1)).toBe("gateway start (1.0.0)");
  });
});
