import { describe, expect, it } from "vitest";
import { yumiModelTimeoutText } from "./customer-messages.js";

describe("yumiModelTimeoutText", () => {
  it("tells YUMI customers in English and Chinese what to do, without config key names", () => {
    const idle = yumiModelTimeoutText("idle", { YUMI_CLI: "1" });
    expect(idle).toContain("The AI provider did not answer in time");
    expect(idle).toContain("AI 服务商没有及时回复");
    expect(idle).not.toMatch(/timeoutSeconds|models\.providers/);
    const run = yumiModelTimeoutText("run", { OPENCLAW_PROFILE: "yumi" });
    expect(run).toContain("took too long");
    expect(run).toContain("用时过长");
  });

  it("leaves the upstream text outside YUMI", () => {
    expect(yumiModelTimeoutText("idle", {})).toBeNull();
  });
});
