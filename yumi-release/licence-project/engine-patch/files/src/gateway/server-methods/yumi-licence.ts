// YUMI AI licence methods for the dashboard: status, check now, activate.
import { ErrorCodes, errorShape } from "../../../packages/gateway-protocol/src/index.js";
import { getLicenceManager, yumiLicencePayload } from "../../yumi/licence/gates.js";
import type { GatewayRequestHandlers } from "./types.js";

export const yumiLicenceHandlers: GatewayRequestHandlers = {
  "yumi.licence.status": async ({ respond }) => {
    try {
      respond(true, yumiLicencePayload(getLicenceManager().status()));
    } catch (error) {
      respond(false, undefined, errorShape(ErrorCodes.UNAVAILABLE, String(error)));
    }
  },
  "yumi.licence.check": async ({ respond }) => {
    try {
      respond(true, yumiLicencePayload(await getLicenceManager().checkNow()));
    } catch (error) {
      respond(false, undefined, errorShape(ErrorCodes.UNAVAILABLE, String(error)));
    }
  },
  "yumi.licence.activate": async ({ respond, params }) => {
    const key = typeof params?.key === "string" ? params.key.trim() : "";
    if (key.length < 20 || key.length > 64) {
      respond(false, undefined, errorShape(ErrorCodes.INVALID_REQUEST, "Enter the licence key you received (YUMI-XXXXX-…)."));
      return;
    }
    try {
      const result = await getLicenceManager().activate(key);
      respond(true, {
        ok: result.ok,
        error: result.error ?? null,
        message: result.message ?? null,
        licence: yumiLicencePayload(result.view),
      });
    } catch (error) {
      respond(false, undefined, errorShape(ErrorCodes.UNAVAILABLE, String(error)));
    }
  },
};
