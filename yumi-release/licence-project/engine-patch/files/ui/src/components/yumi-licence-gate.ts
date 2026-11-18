// YUMI AI licence screen for the dashboard.
//   locked / not activated -> full-screen panel with the reason (from the admin panel), support contact,
//                             "Check again" and a licence-key box
//   offline / plan ends soon -> slim banner at the top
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
};

type RequestingClient = {
  request<T = unknown>(method: string, params?: unknown): Promise<T>;
};

const REFRESH_MS = 60_000;
const when = (s: number | null) => (s ? new Date(s * 1000).toLocaleString() : "");

class YumiLicenceGate extends LitElement {
  static override styles = css`
    :host { position: relative; z-index: 2147483000; font-family: inherit; }
    .banner { position: fixed; top: 0; left: 0; right: 0; padding: 6px 16px; font-size: 13px; text-align: center;
      background: #fff4e0; color: #7a4b00; border-bottom: 1px solid #f0d199; }
    .banner button { margin-left: 10px; font: inherit; padding: 1px 8px; cursor: pointer; }
    .overlay { position: fixed; inset: 0; display: flex; align-items: center; justify-content: center; padding: 16px;
      background: rgba(15, 20, 30, 0.72); backdrop-filter: blur(3px); }
    .panel { width: min(480px, 100%); background: #fff; color: #1d2330; border-radius: 14px; padding: 24px;
      box-shadow: 0 20px 60px rgba(0, 0, 0, 0.35); display: grid; gap: 12px; }
    h2 { margin: 0; font-size: 20px; }
    p { margin: 0; line-height: 1.5; }
    .muted { color: #5c6577; font-size: 13px; }
    .support { background: #f3f5f8; padding: 8px 10px; border-radius: 8px; font-size: 14px; user-select: text; }
    form { display: grid; gap: 8px; }
    input { padding: 9px 10px; border: 1px solid #c9ced8; border-radius: 8px; font: inherit; text-transform: uppercase; }
    .row { display: flex; gap: 8px; flex-wrap: wrap; }
    button { padding: 8px 14px; border-radius: 8px; border: 1px solid #c9ced8; background: #fff; font: inherit; cursor: pointer; }
    button.primary { background: #4f46e5; border-color: #4f46e5; color: #fff; }
    button[disabled] { opacity: 0.6; cursor: default; }
    .error { color: #b42318; font-size: 13px; }
    @media (prefers-color-scheme: dark) {
      .panel { background: #1c2230; color: #e7eaf0; }
      .muted { color: #a3abbb; }
      .support { background: #262e3f; }
      input, button { background: #262e3f; color: #e7eaf0; border-color: #3a4459; }
      .banner { background: #3a2c12; color: #f4d39a; border-color: #5a4520; }
    }
  `;

  private _client: RequestingClient | null = null;
  private _connected = false;
  private _licence: LicencePayload | null = null;
  private _busy = false;
  private _error = "";
  private _timer: ReturnType<typeof setInterval> | undefined;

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
    if (this._connected && !was) void this.refresh();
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
  }
  override disconnectedCallback(): void {
    super.disconnectedCallback();
    if (this._timer) clearInterval(this._timer);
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
    const next = await this.call<LicencePayload>("yumi.licence.status");
    if (next) {
      this._licence = next;
      this.requestUpdate();
    }
  }

  private async checkAgain(): Promise<void> {
    this._busy = true;
    this._error = "";
    this.requestUpdate();
    const next = await this.call<LicencePayload>("yumi.licence.check");
    this._busy = false;
    if (next) this._licence = next;
    else this._error = "Could not reach YUMI AI. Is the gateway running?";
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
    const result = await this.call<{ ok: boolean; message: string | null; licence: LicencePayload }>(
      "yumi.licence.activate",
      { key },
    );
    this._busy = false;
    if (!result) this._error = "Activation failed. Check the key and your internet connection.";
    else {
      this._licence = result.licence;
      if (!result.ok) this._error = result.message ?? "Activation failed.";
      else if (input) input.value = "";
    }
    this.requestUpdate();
  }

  override render() {
    const l = this._licence;
    if (!l || !this._connected) return nothing;
    if (l.allowed) {
      if (l.code === "offline") {
        return html`<div class="banner" role="status">YUMI AI is working offline until ${when(l.offlineUntil)}.
          <button ?disabled=${this._busy} @click=${() => void this.checkAgain()}>Check again</button></div>`;
      }
      if (l.code === "expiring_soon") {
        return html`<div class="banner" role="status">${l.message}${l.support ? ` · ${l.support}` : ""}</div>`;
      }
      return nothing;
    }
    const askKey = ["not_activated", "device_removed", "invalid", "expired", "blocked", "suspended"].includes(l.code);
    return html`<div class="overlay" role="dialog" aria-modal="true" aria-labelledby="yumi-lic-title">
      <div class="panel">
        <h2 id="yumi-lic-title">${l.title}</h2>
        <p>${l.message}</p>
        ${l.support ? html`<p class="support">Support: ${l.support}</p>` : nothing}
        <div class="row">
          <button class="primary" ?disabled=${this._busy} @click=${() => void this.checkAgain()}>
            ${this._busy ? "Checking…" : "Check again"}
          </button>
        </div>
        ${askKey
          ? html`<form @submit=${(e: Event) => void this.activate(e)}>
              <label class="muted" for="yumi-lic-key">Licence key</label>
              <input id="yumi-lic-key" name="key" autocomplete="off" spellcheck="false" placeholder="YUMI-XXXXX-XXXXX-XXXXX-XXXXX" />
              <div class="row"><button type="submit" ?disabled=${this._busy}>Activate</button></div>
            </form>`
          : nothing}
        ${this._error ? html`<p class="error">${this._error}</p>` : nothing}
        <p class="muted">You can also run <code>yumi licence check</code> or <code>yumi activate KEY</code> in a terminal.</p>
      </div>
    </div>`;
  }
}

if (!customElements.get("yumi-licence-gate")) {
  customElements.define("yumi-licence-gate", YumiLicenceGate);
}
