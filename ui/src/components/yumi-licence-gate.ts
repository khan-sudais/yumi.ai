// YUMI AI licence screen for the dashboard.
//   locked / not activated -> full-screen panel with the reason (from the admin panel), support contact,
//                             "Check again" and a licence-key box
//   offline / plan ends soon -> slim banner at the top
//   update offered           -> slim banner with "Update now" (voluntary) or a full-screen panel (required)
//   active                   -> nothing
import { LitElement, css, html, nothing } from "lit";

type LicencePayload = {
  state: "active" | "grace" | "locked";
  code: string;
  allowed: boolean;
  title: string;
  message: string;
  support: string | null;
  plan: string | null;
  paidUntil: number | null;
  offlineUntil: number | null;
  update: {
    current: string;
    latest: string;
    min: string | null;
    notesEn: string | null;
    notesZh: string | null;
    available: boolean;
    required: boolean;
  } | null;
};

type UpdateStatus = {
  lastResult: { at: string; result: "ok" | "rolled-back" | "failed"; detail: string } | null;
};

type RequestingClient = {
  request<T = unknown>(method: string, params?: unknown): Promise<T>;
};

const REFRESH_MS = 60_000;
const when = (s: number | null) => (s ? new Date(s * 1000).toLocaleString() : "");

// Language follows the dashboard (it sets <html lang>): 简体中文 for zh, otherwise English.
const isZh = () =>
  (document.documentElement.lang || navigator.language || "").toLowerCase().startsWith("zh");

const ZH_TITLES: Record<string, string> = {
  not_activated: "激活 YUMI AI",
  invalid: "授权数据有问题",
  clock_changed: "请检查电脑的日期和时间",
  blocked: "YUMI AI 已被停用",
  suspended: "YUMI AI 已暂停使用",
  expired: "你的 YUMI AI 套餐已到期",
  device_removed: "这台电脑已从授权中移除",
  offline_too_long: "需要检查授权",
  update_required: "需要更新 YUMI AI",
};

// Standard English texts (YUMI and the licence server defaults) -> Chinese. Texts the owner typed in the
// admin panel are shown exactly as written.
const ZH_MESSAGES: Record<string, string> = {
  "Enter your licence key to start using YUMI AI.": "请输入授权码，开始使用 YUMI AI。",
  "The licence data on this computer is damaged or was changed. Click “Check again”, or enter your licence key again.":
    "这台电脑上的授权数据已损坏或被修改。请点击“重新检查”，或重新输入授权码。",
  "This computer’s clock was moved back. Set the correct date and time, connect to the internet, then click “Check again”.":
    "这台电脑的时钟被调回了。请设置正确的日期和时间，连接网络后点击“重新检查”。",
  "Your YUMI AI licence is blocked. Please contact support.":
    "你的 YUMI AI 授权已被停用，请联系客服。",
  "Your YUMI AI licence is suspended. Please contact support.":
    "你的 YUMI AI 授权已暂停，请联系客服。",
  "Your YUMI AI plan has ended. Please renew to continue.":
    "你的 YUMI AI 套餐已到期，请续费后继续使用。",
  "This computer was removed from your YUMI AI licence.": "这台电脑已从你的 YUMI AI 授权中移除。",
  "Your YUMI AI payment is overdue. Please renew to continue using YUMI AI.":
    "你的 YUMI AI 款项已逾期，请续费后继续使用。",
  "Your YUMI AI plan has ended. Please renew to continue using YUMI AI.":
    "你的 YUMI AI 套餐已到期，请续费后继续使用。",
  "Your YUMI AI licence has been suspended. Please contact support.":
    "你的 YUMI AI 授权已被暂停，请联系客服。",
  "This YUMI AI licence was refunded and is no longer active.": "此 YUMI AI 授权已退款，不再有效。",
  "Your YUMI AI licence was blocked because the terms of use were broken. Please contact support.":
    "由于违反使用条款，你的 YUMI AI 授权已被停用，请联系客服。",
  "This licence is already in use on the maximum number of devices. Remove a device or upgrade your plan.":
    "此授权已在允许的最多台电脑上使用。请移除一台电脑或升级套餐。",
  "This computer was removed from your YUMI AI licence. Enter your licence key again or contact support.":
    "这台电脑已从你的 YUMI AI 授权中移除。请重新输入授权码或联系客服。",
  "This YUMI AI installation looks copied from another computer. Please contact support.":
    "这个 YUMI AI 安装看起来是从另一台电脑复制的，请联系客服。",
  "Your YUMI AI licence is not active. Please contact support.":
    "你的 YUMI AI 授权当前无效，请联系客服。",
};

function zhMessage(l: LicencePayload): string {
  const m = l.message ?? "";
  if (ZH_MESSAGES[m]) return ZH_MESSAGES[m];
  if (m.startsWith("Your YUMI AI plan ended on "))
    return `你的 YUMI AI 套餐已于 ${when(l.paidUntil)} 到期，请续费后继续使用。`;
  if (m.startsWith("Your YUMI AI plan ends on "))
    return `你的 YUMI AI 套餐将于 ${when(l.paidUntil)} 到期，请及时续费。`;
  if (m.startsWith("YUMI AI could not reach the licence server since "))
    return "YUMI AI 已有一段时间无法连接授权服务器。请连接网络后点击“重新检查”。";
  if (l.code === "update_required" && l.update)
    return `此版本的 YUMI AI（${l.update.current}）已不能继续使用。请更新到 ${l.update.latest} 后继续。`;
  return m;
}

// Answers of yumi.update.run that YUMI itself writes (errors from the download servers are shown as they are).
const ZH_UPDATE_ERRORS: Array<[RegExp, string]> = [
  [
    /^YUMI AI is running in a terminal window/,
    "YUMI AI 正在终端窗口中运行（yumi gateway run）。请关闭该窗口，然后在命令提示符中运行 “yumi update”。",
  ],
  [
    /^No download server could be reached/,
    "无法连接下载服务器（registry.npmmirror.com、registry.npmjs.org）。请检查网络连接。",
  ],
  [
    /do not have the exact YUMI AI .* file yet/,
    "下载服务器还没有这个版本的 YUMI AI（新版本发布后，国内镜像最多需要一小时同步）。请稍后再试。",
  ],
  [
    /^This YUMI AI was not installed with/,
    "这个 YUMI AI 不是用 “npm install -g yumi-ai” 安装的，无法自行更新。请用原来的安装方式更新。",
  ],
];
const zhUpdateError = (m: string) => ZH_UPDATE_ERRORS.find(([re]) => re.test(m))?.[1] ?? m;
const DISMISS_KEY = "yumi-update-later";

const TEXT = {
  en: {
    checkAgain: "Check again",
    checking: "Checking…",
    key: "Licence key",
    activate: "Activate",
    support: "Support",
    offline: (d: string) => `YUMI AI is working offline until ${d}.`,
    noGateway: "Could not reach YUMI AI. Is the gateway running?",
    activationFailed: "Activation failed. Check the key and your internet connection.",
    hintBefore: "You can also run ",
    hintMiddle: " or ",
    hintAfter: " in a terminal.",
    keyWord: "KEY",
    updateAvailable: (v: string, cur: string) =>
      `YUMI AI ${v} is available (this computer has ${cur}).`,
    updateNow: "Update now",
    later: "Later",
    updating: (v: string) => `Updating YUMI AI to ${v}…`,
    updatingBody:
      "YUMI AI stops, installs the new version and starts again. This can take up to about 10 minutes (longer on a slow connection). Keep this page open; it reloads by itself.",
    updateFailed: (cur: string) =>
      `The last update did not finish. YUMI AI ${cur} is still installed and working.`,
    whatsNew: "What’s new",
  },
  zh: {
    checkAgain: "重新检查",
    checking: "检查中…",
    key: "授权码",
    activate: "激活",
    support: "客服",
    offline: (d: string) => `YUMI AI 正在离线工作，可使用至 ${d}。`,
    noGateway: "无法连接 YUMI AI，请确认 YUMI 正在运行。",
    activationFailed: "激活失败。请检查授权码和网络连接。",
    hintBefore: "也可以在终端中运行 ",
    hintMiddle: " 或 ",
    hintAfter: "。",
    keyWord: "授权码",
    updateAvailable: (v: string, cur: string) => `YUMI AI ${v} 已发布（这台电脑是 ${cur}）。`,
    updateNow: "立即更新",
    later: "稍后",
    updating: (v: string) => `正在把 YUMI AI 更新到 ${v}…`,
    updatingBody:
      "YUMI AI 会先停止，安装新版本后再自动启动，最多可能需要约 10 分钟（网络慢时更久）。请保持此页面打开，完成后会自动刷新。",
    updateFailed: (cur: string) => `上次更新没有完成。YUMI AI ${cur} 仍在使用，可以正常工作。`,
    whatsNew: "更新内容",
  },
};

class YumiLicenceGate extends LitElement {
  static override styles = css`
    :host {
      position: relative;
      z-index: 2147483000;
      font-family: inherit;
    }
    .banner {
      position: fixed;
      top: 0;
      left: 0;
      right: 0;
      padding: 6px 16px;
      font-size: 13px;
      text-align: center;
      background: #fff4e0;
      color: #7a4b00;
      border-bottom: 1px solid #f0d199;
    }
    .banner button {
      margin-left: 10px;
      font: inherit;
      padding: 1px 8px;
      cursor: pointer;
    }
    .overlay {
      position: fixed;
      inset: 0;
      display: flex;
      align-items: center;
      justify-content: center;
      padding: 16px;
      background: rgba(15, 20, 30, 0.72);
      backdrop-filter: blur(3px);
    }
    .panel {
      width: min(480px, 100%);
      background: #fff;
      color: #1d2330;
      border-radius: 14px;
      padding: 24px;
      box-shadow: 0 20px 60px rgba(0, 0, 0, 0.35);
      display: grid;
      gap: 12px;
    }
    h2 {
      margin: 0;
      font-size: 20px;
    }
    p {
      margin: 0;
      line-height: 1.5;
    }
    .muted {
      color: #5c6577;
      font-size: 13px;
    }
    .support {
      background: #f3f5f8;
      padding: 8px 10px;
      border-radius: 8px;
      font-size: 14px;
      user-select: text;
    }
    form {
      display: grid;
      gap: 8px;
    }
    input {
      padding: 9px 10px;
      border: 1px solid #c9ced8;
      border-radius: 8px;
      font: inherit;
      text-transform: uppercase;
    }
    .row {
      display: flex;
      gap: 8px;
      flex-wrap: wrap;
    }
    button {
      padding: 8px 14px;
      border-radius: 8px;
      border: 1px solid #c9ced8;
      background: #fff;
      font: inherit;
      cursor: pointer;
    }
    button.primary {
      background: #4f46e5;
      border-color: #4f46e5;
      color: #fff;
    }
    button[disabled] {
      opacity: 0.6;
      cursor: default;
    }
    .error {
      color: #b42318;
      font-size: 13px;
    }
    .banner.update {
      background: #eef2ff;
      color: #312e81;
      border-color: #c7d2fe;
    }
    .notes {
      white-space: pre-wrap;
    }
    @media (prefers-color-scheme: dark) {
      .panel {
        background: #1c2230;
        color: #e7eaf0;
      }
      .muted {
        color: #a3abbb;
      }
      .support {
        background: #262e3f;
      }
      input,
      button {
        background: #262e3f;
        color: #e7eaf0;
        border-color: #3a4459;
      }
      .banner {
        background: #3a2c12;
        color: #f4d39a;
        border-color: #5a4520;
      }
      .banner.update {
        background: #1e2547;
        color: #c7d2fe;
        border-color: #3b4a8a;
      }
    }
  `;

  private _client: RequestingClient | null = null;
  private _connected = false;
  private _licence: LicencePayload | null = null;
  private _busy = false;
  private _error = "";
  private _timer: ReturnType<typeof setInterval> | undefined;
  private _updating: string | null = null;
  private _updatingSince = 0;
  private _updateError = "";
  private _lastFailed = false;
  private _langObserver: MutationObserver | undefined;

  private get tx() {
    return isZh() ? TEXT.zh : TEXT.en;
  }

  set client(value: RequestingClient | null | undefined) {
    const changed = value !== this._client;
    this._client = value ?? null;
    if (changed) void this.refresh();
  }
  get client(): RequestingClient | null {
    return this._client;
  }
  set connected(value: boolean | undefined) {
    const was = this._connected;
    this._connected = value === true;
    // Back after an update: the gateway now serves the new dashboard files, so load them.
    if (this._connected && !was && this._updating) location.reload();
    else if (this._connected && !was) void this.refresh();
    if (this._connected !== was) this.requestUpdate();
  }
  get connected(): boolean {
    return this._connected;
  }

  override connectedCallback(): void {
    // The element is defined after the page starts, so the app may already have set these as plain
    // properties; move them onto the setters.
    for (const prop of ["client", "connected"] as const) {
      if (Object.prototype.hasOwnProperty.call(this, prop)) {
        const value = (this as Record<string, unknown>)[prop];
        delete (this as Record<string, unknown>)[prop];
        (this as Record<string, unknown>)[prop] = value;
      }
    }
    super.connectedCallback();
    this._timer = setInterval(() => void this.refresh(), REFRESH_MS);
    this._langObserver = new MutationObserver(() => this.requestUpdate());
    this._langObserver.observe(document.documentElement, {
      attributes: true,
      attributeFilter: ["lang"],
    });
  }
  override disconnectedCallback(): void {
    super.disconnectedCallback();
    if (this._timer) clearInterval(this._timer);
    this._langObserver?.disconnect();
  }

  private async call<T>(method: string, params?: unknown): Promise<T | null> {
    if (!this._client || !this._connected) return null;
    try {
      return await this._client.request<T>(method, params);
    } catch {
      return null;
    }
  }

  async refresh(): Promise<void> {
    // YUMI is still connected long after "Update now", so the update never stopped it (the helper could not run):
    // reload to show the current state and the result. While YUMI is down, the reconnect above reloads instead
    // (a reload now would only show the browser's "cannot reach this page").
    if (this._updating && this._connected && Date.now() - this._updatingSince > 10 * 60_000)
      location.reload();
    const next = await this.call<LicencePayload>("yumi.licence.status");
    if (next) {
      this._licence = next;
      if (next.update?.available) {
        const st = await this.call<UpdateStatus>("yumi.update.status");
        const r = st?.lastResult;
        this._lastFailed = Boolean(
          r && r.result !== "ok" && Date.now() - Date.parse(r.at) < 24 * 3600 * 1000,
        );
      }
      this.requestUpdate();
    }
  }

  private async updateNow(): Promise<void> {
    const target = this._licence?.update?.latest;
    if (!target || this._busy) return;
    this._busy = true;
    this._updateError = "";
    this.requestUpdate();
    try {
      const r = await this._client?.request<{ started: boolean; target: string }>(
        "yumi.update.run",
      );
      if (r?.started) {
        this._updating = r.target;
        this._updatingSince = Date.now();
      }
    } catch (error) {
      const m = error instanceof Error ? error.message : String(error);
      this._updateError = isZh() ? zhUpdateError(m) : m;
    }
    this._busy = false;
    this.requestUpdate();
  }

  private later(version: string): void {
    try {
      localStorage.setItem(DISMISS_KEY, version);
    } catch {}
    this.requestUpdate();
  }

  private dismissed(version: string): boolean {
    try {
      return localStorage.getItem(DISMISS_KEY) === version;
    } catch {
      return false;
    }
  }

  private notes(u: NonNullable<LicencePayload["update"]>) {
    const n = isZh() ? (u.notesZh ?? u.notesEn) : (u.notesEn ?? u.notesZh);
    return n ? html`<p class="notes"><b>${this.tx.whatsNew}:</b> ${n}</p>` : nothing;
  }

  private async checkAgain(): Promise<void> {
    this._busy = true;
    this._error = "";
    this.requestUpdate();
    const next = await this.call<LicencePayload>("yumi.licence.check");
    this._busy = false;
    if (next) this._licence = next;
    else this._error = this.tx.noGateway;
    this.requestUpdate();
  }

  private async activate(event: Event): Promise<void> {
    event.preventDefault();
    const input = this.renderRoot.querySelector<HTMLInputElement>("input[name=key]");
    const key = input?.value.trim() ?? "";
    if (!key) return;
    this._busy = true;
    this._error = "";
    this.requestUpdate();
    const result = await this.call<{
      ok: boolean;
      message: string | null;
      licence: LicencePayload;
    }>("yumi.licence.activate", { key });
    this._busy = false;
    if (!result) this._error = this.tx.activationFailed;
    else {
      this._licence = result.licence;
      if (!result.ok) this._error = result.message ?? "Activation failed.";
      else if (input) input.value = "";
    }
    this.requestUpdate();
  }

  private renderUpdating(target: string) {
    return html`<div
      class="overlay"
      role="dialog"
      aria-modal="true"
      aria-labelledby="yumi-upd-title"
    >
      <div class="panel" aria-busy="true">
        <h2 id="yumi-upd-title">${this.tx.updating(target)}</h2>
        <p>${this.tx.updatingBody}</p>
      </div>
    </div>`;
  }

  override render() {
    const l = this._licence;
    if (this._updating) return this.renderUpdating(this._updating);
    if (!l || !this._connected) return nothing;
    const tx = this.tx;
    const zh = isZh();
    const u = l.update;
    if (l.allowed) {
      if (l.code === "offline") {
        return html`<div class="banner" role="status">
          ${tx.offline(when(l.offlineUntil))}
          <button ?disabled=${this._busy} @click=${() => void this.checkAgain()}>
            ${tx.checkAgain}
          </button>
        </div>`;
      }
      if (l.code === "expiring_soon") {
        return html`<div class="banner" role="status">
          ${zh ? zhMessage(l) : l.message}${l.support ? ` · ${l.support}` : ""}
        </div>`;
      }
      if (u?.available && (!this.dismissed(u.latest) || this._updateError)) {
        return html`<div class="banner update" role="status">
          ${this._lastFailed ? html`${tx.updateFailed(u.current)} ` : nothing}${tx.updateAvailable(u.latest, u.current)}
          ${(zh ? (u.notesZh ?? u.notesEn) : (u.notesEn ?? u.notesZh)) ?? ""}
          <button ?disabled=${this._busy} @click=${() => void this.updateNow()}>
            ${tx.updateNow}
          </button>
          <button ?disabled=${this._busy} @click=${() => this.later(u.latest)}>${tx.later}</button>
          ${this._updateError ? html`<span class="error"> ${this._updateError}</span>` : nothing}
        </div>`;
      }
      return nothing;
    }
    const askKey = [
      "not_activated",
      "device_removed",
      "invalid",
      "expired",
      "blocked",
      "suspended",
    ].includes(l.code);
    return html`<div
      class="overlay"
      role="dialog"
      aria-modal="true"
      aria-labelledby="yumi-lic-title"
    >
      <div class="panel">
        <h2 id="yumi-lic-title">${zh ? (ZH_TITLES[l.code] ?? l.title) : l.title}</h2>
        <p>${zh ? zhMessage(l) : l.message}</p>
        ${l.code === "update_required" && u ? this.notes(u) : nothing}
        ${l.code === "update_required" && this._lastFailed && u ? html`<p class="error">${tx.updateFailed(u.current)}</p>` : nothing}
        ${l.support ? html`<p class="support">${tx.support}: ${l.support}</p>` : nothing}
        <div class="row">
          ${
            l.code === "update_required" && u
              ? html`<button
                  class="primary"
                  ?disabled=${this._busy}
                  @click=${() => void this.updateNow()}
                >
                  ${tx.updateNow}
                </button>`
              : nothing
          }
          <button
            class=${l.code === "update_required" ? "" : "primary"}
            ?disabled=${this._busy}
            @click=${() => void this.checkAgain()}
          >
            ${this._busy ? tx.checking : tx.checkAgain}
          </button>
        </div>
        ${this._updateError ? html`<p class="error">${this._updateError}</p>` : nothing}
        ${
          askKey
            ? html`<form @submit=${(e: Event) => void this.activate(e)}>
                <label class="muted" for="yumi-lic-key">${tx.key}</label>
                <input
                  id="yumi-lic-key"
                  name="key"
                  autocomplete="off"
                  spellcheck="false"
                  placeholder="YUMI-XXXXX-XXXXX-XXXXX-XXXXX"
                />
                <div class="row">
                  <button type="submit" ?disabled=${this._busy}>${tx.activate}</button>
                </div>
              </form>`
            : nothing
        }
        ${this._error ? html`<p class="error">${this._error}</p>` : nothing}
        ${
          l.code === "update_required"
            ? html`<p class="muted">${tx.hintBefore}<code>yumi update</code>${tx.hintAfter}</p>`
            : html`<p class="muted">
                ${tx.hintBefore}<code>yumi licence check</code>${tx.hintMiddle}<code
                  >yumi activate ${tx.keyWord}</code
                >${tx.hintAfter}
              </p>`
        }
      </div>
    </div>`;
  }
}

if (!customElements.get("yumi-licence-gate")) {
  customElements.define("yumi-licence-gate", YumiLicenceGate);
}
