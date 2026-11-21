// Licence manager: runs inside the YUMI gateway. Checks in with the licence server on a timer,
// keeps the last signed signal on disk, and answers "may YUMI work right now?" instantly (no network).
import { hostname, platform, release as osRelease } from "node:os";
import { performance } from "node:perf_hooks";
import { decide } from "./decide.js";
import type { LicenceView } from "./decide.js";
import {
  fingerprint,
  newDeviceKey,
  newNonce,
  publicRawFromPrivatePem,
  signReplace,
  signRequest,
  verifySignal,
} from "./signal.js";
import type { LicenceSignal } from "./signal.js";
import { LicenceStore } from "./store.js";
import type { StoredState } from "./store.js";

export interface LicenceManagerOptions {
  /** YUMI state dir (~/.yumi). Licence files live in <stateDir>/licence. */
  stateDir: string;
  serverUrl: string;
  /** { kid: base64url Ed25519 public key } — built into YUMI. */
  trustedKeys: Readonly<Record<string, string>>;
  appVersion: string;
  /** Wall clock, ms (tests inject a fake clock). */
  now?: () => number;
  /** Monotonic clock, ms (retry spacing that clock changes cannot fool). */
  mono?: () => number;
  fetchImpl?: typeof fetch;
  timeoutMs?: number;
  tickMs?: number;
  random?: () => number;
}

export interface ActivateResult {
  ok: boolean;
  error?: string;
  message?: string;
  view: LicenceView;
}

type Loaded = { state: StoredState | null; signal: LicenceSignal | null; invalid: boolean };
type HttpResult = { reached: boolean; status: number; json: any };

const NETWORK_MESSAGE =
  "Cannot reach the YUMI AI licence server. Check your internet connection and try again.";
const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v));

export class LicenceManager {
  #o: Required<LicenceManagerOptions>;
  #store: LicenceStore;
  #listeners = new Set<(view: LicenceView) => void>();
  #cache: { view: LicenceView; at: number } | null = null;
  #lastKey = "";
  #timer: ReturnType<typeof setInterval> | null = null;
  #firstTimer: ReturnType<typeof setTimeout> | null = null;
  #inflight: Promise<LicenceView> | null = null;
  #lastAttemptMono = Number.NEGATIVE_INFINITY;
  #jitter = 1;
  #lastHighWaterWrite = 0;

  constructor(opts: LicenceManagerOptions) {
    const url = new URL(opts.serverUrl);
    const local =
      url.hostname === "localhost" || url.hostname === "127.0.0.1" || url.hostname === "[::1]";
    if (url.protocol !== "https:" && !(url.protocol === "http:" && local)) {
      throw new Error("licence server must use https");
    }
    this.#o = {
      now: () => Date.now(),
      mono: () => performance.now(),
      fetchImpl: globalThis.fetch,
      timeoutMs: 15_000,
      tickMs: 30_000,
      random: Math.random,
      ...opts,
    };
    this.#store = new LicenceStore(opts.stateDir);
  }

  get licenceDir(): string {
    return this.#store.dir;
  }

  // ---------- reading & deciding (no network) ----------

  #load(): Loaded {
    const r = this.#store.readState();
    if (r.kind === "none") return { state: null, signal: null, invalid: false };
    if (r.kind === "corrupt") return { state: null, signal: null, invalid: true };
    const st = r.state;
    const v = verifySignal(st.token, this.#o.trustedKeys);
    let keyMatches = false;
    try {
      const pem = this.#store.readDeviceKey();
      keyMatches = pem !== null && publicRawFromPrivatePem(pem) === st.public_key;
    } catch {
      keyMatches = false;
    }
    if (
      !v.ok ||
      !keyMatches ||
      v.signal.dev !== st.device_id ||
      v.signal.lic !== st.licence_id ||
      v.signal.dfp !== fingerprint(st.public_key)
    ) {
      return { state: st, signal: null, invalid: true };
    }
    return { state: st, signal: v.signal, invalid: false };
  }

  #emit(view: LicenceView): void {
    const key = `${view.state}|${view.code}|${view.message}`;
    if (key === this.#lastKey) return;
    this.#lastKey = key;
    for (const fn of this.#listeners) {
      try {
        fn(view);
      } catch {}
    }
  }

  #evaluate(): LicenceView {
    const l = this.#load();
    const localNow = this.#o.now() / 1000;
    const now = localNow + (l.state?.offset ?? 0);
    const view = decide({
      now,
      state: l.state,
      signal: l.signal,
      invalid: l.invalid,
      appVersion: this.#o.appVersion,
    });
    // Remember how far time has moved (clock-rollback protection). Written at most every 5 minutes.
    if (
      l.state &&
      l.signal &&
      view.code !== "clock_changed" &&
      now > l.state.high_water + 60 &&
      now - this.#lastHighWaterWrite >= 300
    ) {
      const release = this.#store.tryLock();
      if (release) {
        try {
          const fresh = this.#store.readState();
          if (
            fresh.kind === "ok" &&
            fresh.state.token === l.state.token &&
            now > fresh.state.high_water
          ) {
            fresh.state.high_water = Math.floor(now);
            this.#store.writeState(fresh.state);
            this.#lastHighWaterWrite = now;
          }
        } catch {
        } finally {
          release();
        }
      }
    }
    this.#cache = { view, at: this.#o.mono() };
    this.#emit(view);
    return view;
  }

  /** Fresh decision (reads disk). */
  status(): LicenceView {
    return this.#evaluate();
  }

  /** Fast decision for hot paths (cached up to 5 s). */
  current(): LicenceView {
    if (this.#cache && this.#o.mono() - this.#cache.at < 5_000) return this.#cache.view;
    return this.#evaluate();
  }

  isAllowed(): boolean {
    return this.current().allowed;
  }

  onChange(fn: (view: LicenceView) => void): () => void {
    this.#listeners.add(fn);
    return () => this.#listeners.delete(fn);
  }

  // ---------- timers ----------

  #intervalS(view: LicenceView, signal: LicenceSignal | null): number {
    if (!signal) return 300;
    if (!view.allowed || view.code === "offline") return clamp(signal.check_every_locked, 60, 3600);
    return clamp(signal.check_every, 300, 86_400) * this.#jitter;
  }

  #tick = (): void => {
    const view = this.#evaluate();
    const l = this.#load();
    if (!l.state) return; // not activated: nothing to check
    if (this.#o.mono() - this.#lastAttemptMono >= this.#intervalS(view, l.signal) * 1000) {
      void this.checkNow().catch(() => {});
    }
  };

  start(): void {
    if (this.#timer) return;
    this.#evaluate();
    this.#timer = setInterval(this.#tick, this.#o.tickMs);
    this.#timer.unref?.();
    this.#firstTimer = setTimeout(this.#tick, 2_000);
    this.#firstTimer.unref?.();
  }

  stop(): void {
    if (this.#timer) clearInterval(this.#timer);
    if (this.#firstTimer) clearTimeout(this.#firstTimer);
    this.#timer = null;
    this.#firstTimer = null;
  }

  // ---------- network ----------

  async #request(path: string, body: string, privatePem: string): Promise<HttpResult> {
    try {
      const res = await this.#o.fetchImpl(new URL(path, this.#o.serverUrl), {
        method: "POST",
        headers: {
          "content-type": "application/json",
          "x-yumi-signature": signRequest(privatePem, path, body),
          "user-agent": `yumi-ai/${this.#o.appVersion}`,
        },
        body,
        redirect: "error",
        signal: AbortSignal.timeout(this.#o.timeoutMs),
      });
      const text = (await res.text()).slice(0, 16_384);
      let json: any = null;
      try {
        json = JSON.parse(text);
      } catch {}
      return { reached: true, status: res.status, json };
    } catch {
      return { reached: false, status: 0, json: null };
    }
  }

  #verifyAnswer(res: HttpResult, nonce: string, publicRaw: string): LicenceSignal | null {
    if (res.status !== 200 || typeof res.json?.token !== "string") return null;
    const v = verifySignal(res.json.token, this.#o.trustedKeys);
    if (!v.ok || v.signal.nonce !== nonce || v.signal.dfp !== fingerprint(publicRaw)) return null;
    return v.signal;
  }

  /** Check in with the licence server now (single-flight). */
  checkNow(): Promise<LicenceView> {
    if (!this.#inflight) {
      this.#inflight = this.#doCheck().finally(() => {
        this.#inflight = null;
      });
    }
    return this.#inflight;
  }

  async #doCheck(): Promise<LicenceView> {
    this.#lastAttemptMono = this.#o.mono();
    this.#jitter = 0.9 + this.#o.random() * 0.2;
    const release = this.#store.tryLock();
    if (!release) return this.#evaluate(); // another YUMI process is checking right now
    try {
      const r = this.#store.readState();
      const pem = this.#store.readDeviceKey();
      if (r.kind !== "ok" || !pem) return this.#evaluate();
      const st = r.state;
      const nonce = newNonce();
      const body = JSON.stringify({
        device_id: st.device_id,
        last_seq: st.seq,
        nonce,
        app_version: this.#o.appVersion,
      });
      const res = await this.#request("/v1/refresh", body, pem);
      const localNow = this.#o.now() / 1000;
      const signal = this.#verifyAnswer(res, nonce, st.public_key);
      if (signal && signal.dev === st.device_id && signal.lic === st.licence_id) {
        st.token = res.json.token;
        st.seq = signal.seq;
        st.offset = signal.iat - localNow;
        st.high_water = signal.iat;
        st.last_ok = signal.iat;
        st.last_attempt = signal.iat;
        st.last_attempt_failed = false;
        st.last_error = null;
      } else {
        st.last_attempt = Math.floor(localNow + st.offset);
        st.last_attempt_failed = true;
        st.last_error = !res.reached
          ? "network"
          : res.status === 200
            ? "untrusted_response"
            : String(res.json?.error ?? `http_${res.status}`).slice(0, 40);
      }
      this.#store.writeState(st);
      return this.#evaluate();
    } finally {
      release();
    }
  }

  /** `yumi activate <key>` and the dashboard activation box. */
  async activate(licenceKey: string): Promise<ActivateResult> {
    let release: (() => void) | null = null;
    for (let i = 0; i < 20 && !release; i++) {
      release = this.#store.tryLock();
      if (!release) await new Promise((r) => setTimeout(r, 250));
    }
    if (!release)
      return {
        ok: false,
        error: "busy",
        message: "A licence check is running. Try again in a minute.",
        view: this.#evaluate(),
      };
    try {
      const old = this.#store.readState();
      const oldPem = this.#store.readDeviceKey();
      const { privatePem, publicRaw } = newDeviceKey();
      const nonce = newNonce();
      const payload: Record<string, unknown> = {
        licence_key: String(licenceKey ?? "").slice(0, 64),
        device_public_key: publicRaw,
        device_name: hostname().slice(0, 120),
        os: `${platform()} ${osRelease()}`.slice(0, 60),
        app_version: this.#o.appVersion,
        nonce,
      };
      if (old.kind === "ok" && oldPem) {
        try {
          payload.replaces = {
            device_id: old.state.device_id,
            sig: signReplace(oldPem, publicRaw),
          };
        } catch {}
      }
      const body = JSON.stringify(payload);
      const res = await this.#request("/v1/activate", body, privatePem);
      if (!res.reached)
        return { ok: false, error: "network", message: NETWORK_MESSAGE, view: this.#evaluate() };
      const signal = this.#verifyAnswer(res, nonce, publicRaw);
      if (!signal) {
        const error =
          res.status === 200
            ? "untrusted_response"
            : String(res.json?.error ?? `http_${res.status}`).slice(0, 40);
        const message =
          res.status === 200
            ? "The licence server answer could not be verified."
            : typeof res.json?.message === "string"
              ? res.json.message.slice(0, 300)
              : "Activation failed. Please try again or contact support.";
        return { ok: false, error, message, view: this.#evaluate() };
      }
      const localNow = this.#o.now() / 1000;
      this.#store.writeDeviceKey(privatePem);
      this.#store.writeState({
        v: 1,
        licence_id: signal.lic,
        device_id: signal.dev,
        public_key: publicRaw,
        token: res.json.token,
        seq: signal.seq,
        high_water: signal.iat,
        offset: signal.iat - localNow,
        last_ok: signal.iat,
        last_attempt: signal.iat,
        last_attempt_failed: false,
        last_error: null,
      });
      this.#lastAttemptMono = this.#o.mono();
      const view = this.#evaluate();
      return {
        ok: view.allowed,
        error: view.allowed ? undefined : view.code,
        message: view.message,
        view,
      };
    } finally {
      release();
    }
  }

  /** `yumi licence deactivate`: frees this computer's seat. */
  async deactivate(): Promise<{ ok: boolean; message: string }> {
    const r = this.#store.readState();
    const pem = this.#store.readDeviceKey();
    if (r.kind === "none" && !pem) {
      return { ok: true, message: "YUMI AI is not activated on this computer." };
    }
    let told = false;
    if (r.kind === "ok" && pem) {
      const res = await this.#request(
        "/v1/deactivate",
        JSON.stringify({ device_id: r.state.device_id, nonce: newNonce() }),
        pem,
      );
      told = res.status === 200 && res.json?.ok === true;
    }
    this.#store.clear();
    this.#evaluate();
    return told
      ? {
          ok: true,
          message: "YUMI AI was deactivated on this computer. The device seat is free again.",
        }
      : {
          ok: false,
          message:
            "YUMI AI was deactivated on this computer, but the licence server could not be told. Ask support to remove this device if the seat is still in use.",
        };
  }
}
