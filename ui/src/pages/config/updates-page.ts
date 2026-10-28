import { html } from "lit";
import type { ApplicationContext } from "../../app/context.ts";
import { CONTROL_UI_BUILD_INFO } from "../../build-info.ts";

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
      <h2>YUMI AI Updates</h2>

      <p class="settings-page__hint">Your AI. Your Workflow. Your Control.</p>

      <div class="card" style="padding: 24px; max-width: 720px;">
        <h3>Updates managed by YUMI AI</h3>

        <p>
          YUMI AI uses its own development and release process. Updates from the original OpenClaw
          release channels are not available through this screen.
        </p>

        <p>
          In-app updates are disabled in this development build. Future YUMI releases will use our
          own approved update infrastructure.
        </p>

        <p>
          <strong>Gateway version:</strong>
          <code>${gatewayVersion}</code>
        </p>

        <p>
          <strong>Frontend commit:</strong>
          <code>${uiCommit}</code>
        </p>
      </div>
    </div>
  `;
}
