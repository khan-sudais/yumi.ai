// YUMI AI updates for the dashboard: what is offered, how the last update went, and "Update now".
import { ErrorCodes, errorShape } from "../../../packages/gateway-protocol/src/index.js";
import { yumiShellName } from "../../yumi/brand-text.js";
import { getLicenceManager, yumiLicencePayload } from "../../yumi/licence/gates.js";
import {
  planYumiUpdate,
  readLastYumiUpdateResult,
  startYumiUpdateInBackground,
} from "../../yumi/update/updater.js";
import type { GatewayRequestHandlers } from "./types.js";

/** The background service can be stopped and started again by the updater; a terminal "yumi gateway run" cannot. */
const runsAsService = () => Boolean(process.env.OPENCLAW_SERVICE_MARKER?.trim());
const TERMINAL_MESSAGE = `YUMI AI is running in a terminal window (yumi gateway run). Close that window, then run “yumi update” in ${yumiShellName()}.`;

let started: { target: string; at: number } | null = null;

export const yumiUpdateHandlers: GatewayRequestHandlers = {
  "yumi.update.status": async ({ respond }) => {
    try {
      respond(true, {
        update: yumiLicencePayload(getLicenceManager().status()).update,
        lastResult: readLastYumiUpdateResult(),
        canUpdateHere: runsAsService(),
        updating: started,
      });
    } catch (error) {
      respond(false, undefined, errorShape(ErrorCodes.UNAVAILABLE, String(error)));
    }
  },
  "yumi.update.run": async ({ respond }) => {
    if (!runsAsService()) {
      respond(false, undefined, errorShape(ErrorCodes.INVALID_REQUEST, TERMINAL_MESSAGE));
      return;
    }
    if (started) {
      respond(true, { started: true, target: started.target });
      return;
    }
    try {
      const view = await getLicenceManager()
        .checkNow()
        .catch(() => getLicenceManager().status());
      const result = await planYumiUpdate({
        mode: "background",
        offer: view.update,
        service: true,
        waitPids: [process.pid],
        port: Number(process.env.OPENCLAW_GATEWAY_PORT) || null,
      });
      if (!result.ok) {
        respond(false, undefined, errorShape(ErrorCodes.INVALID_REQUEST, result.message));
        return;
      }
      started = { target: result.plan.target, at: Date.now() };
      startYumiUpdateInBackground(result.plan);
      respond(true, { started: true, target: result.plan.target, previous: result.plan.previous });
    } catch (error) {
      started = null;
      respond(false, undefined, errorShape(ErrorCodes.UNAVAILABLE, String(error)));
    }
  },
};
