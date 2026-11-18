import { html } from "lit";
import type { ApplicationContext } from "../../app/context.ts";
import { CONTROL_UI_BUILD_INFO } from "../../build-info.ts";
import { t } from "../../i18n/index.ts";

export function renderUpdatesPage({
  context,
}: {
  context: ApplicationContext;
  configObject: Record<string, unknown>;
  configBusy: boolean;
  updateBusy: boolean;
}) {
  const gatewayVersion =
    context.config.current.serverVersion ??
    context.gateway.snapshot.hello?.server?.version ??
    "Unavailable";

  const uiCommit = CONTROL_UI_BUILD_INFO.commit ?? "Unknown";

  return html`
    <div class="settings-page">
      <h2>${t("yumi.updates.title")}</h2>

      <p class="settings-page__hint">${t("yumi.updates.tagline")}</p>

      <div class="card" style="padding: 24px; max-width: 720px;">
        <h3>${t("yumi.updates.managedTitle")}</h3>

        <p>${t("yumi.updates.releaseNotice")}</p>

        <p>${t("yumi.updates.disabledNotice")}</p>

        <p>
          <strong>${t("yumi.updates.gatewayVersion")}</strong>
          <code>${gatewayVersion}</code>
        </p>

        <p>
          <strong>${t("yumi.updates.frontendCommit")}</strong>
          <code>${uiCommit}</code>
        </p>
      </div>
    </div>
  `;
}
