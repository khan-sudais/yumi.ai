// Local licence files in <state dir>/licence/ (YUMI: ~/.yumi/licence/).
//   device.key  — this computer's private device key (PEM). Never leaves the computer.
//   state.json  — last signed signal + clock bookkeeping.
//   check.lock  — prevents two processes from checking at the same moment.
import { closeSync, existsSync, mkdirSync, openSync, readFileSync, renameSync, rmSync, statSync, unlinkSync, writeFileSync, writeSync } from "node:fs";
import { join } from "node:path";

export interface StoredState {
  v: 1;
  licence_id: string;
  device_id: string;
  public_key: string;
  token: string;
  seq: number;
  /** Server-corrected time (unix s) we know has already happened; the clock may not go back past it. */
  high_water: number;
  /** server time minus this computer's time, seconds (set at every successful check). */
  offset: number;
  /** server time of the last successful check (unix s). */
  last_ok: number;
  /** corrected time of the last check attempt (unix s). */
  last_attempt: number;
  last_attempt_failed: boolean;
  last_error: string | null;
}

export type ReadResult = { kind: "none" } | { kind: "corrupt" } | { kind: "ok"; state: StoredState };

const LOCK_STALE_MS = 60_000;

function isState(s: any): s is StoredState {
  return (
    s &&
    s.v === 1 &&
    typeof s.licence_id === "string" &&
    typeof s.device_id === "string" &&
    typeof s.public_key === "string" &&
    typeof s.token === "string" &&
    Number.isSafeInteger(s.seq) &&
    typeof s.high_water === "number" &&
    typeof s.offset === "number" &&
    typeof s.last_ok === "number" &&
    typeof s.last_attempt === "number" &&
    typeof s.last_attempt_failed === "boolean"
  );
}

export class LicenceStore {
  readonly dir: string;

  constructor(stateDir: string) {
    this.dir = join(stateDir, "licence");
  }

  #ensureDir(): void {
    mkdirSync(this.dir, { recursive: true, mode: 0o700 });
  }

  #atomicWrite(name: string, data: string): void {
    this.#ensureDir();
    const target = join(this.dir, name);
    const tmp = `${target}.${process.pid}.${Date.now()}.tmp`;
    writeFileSync(tmp, data, { mode: 0o600 });
    renameSync(tmp, target);
  }

  readState(): ReadResult {
    const file = join(this.dir, "state.json");
    if (!existsSync(file)) return { kind: "none" };
    try {
      const parsed = JSON.parse(readFileSync(file, "utf8"));
      return isState(parsed) ? { kind: "ok", state: parsed } : { kind: "corrupt" };
    } catch {
      return { kind: "corrupt" };
    }
  }

  writeState(state: StoredState): void {
    this.#atomicWrite("state.json", `${JSON.stringify(state, null, 2)}\n`);
  }

  readDeviceKey(): string | null {
    try {
      return readFileSync(join(this.dir, "device.key"), "utf8");
    } catch {
      return null;
    }
  }

  writeDeviceKey(privatePem: string): void {
    this.#atomicWrite("device.key", privatePem);
  }

  clear(): void {
    for (const name of ["state.json", "device.key"]) rmSync(join(this.dir, name), { force: true });
  }

  /** Returns a release function, or null if another process holds the lock. */
  tryLock(): (() => void) | null {
    this.#ensureDir();
    const file = join(this.dir, "check.lock");
    for (let attempt = 0; attempt < 2; attempt++) {
      try {
        const fd = openSync(file, "wx", 0o600);
        writeSync(fd, `${process.pid} ${new Date().toISOString()}\n`);
        closeSync(fd);
        return () => {
          try {
            unlinkSync(file);
          } catch {}
        };
      } catch (e: any) {
        if (e?.code !== "EEXIST") return null;
        try {
          if (Date.now() - statSync(file).mtimeMs > LOCK_STALE_MS) {
            unlinkSync(file);
            continue;
          }
        } catch {
          continue;
        }
        return null;
      }
    }
    return null;
  }
}
