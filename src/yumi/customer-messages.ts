// YUMI AI: plain words for problems customers see in a chat. The chat shows the message as is, in English and
// Chinese (YUMI does not know the dashboard language on the server side). Technical details stay in the log file.

function isYumi(env: NodeJS.ProcessEnv): boolean {
  return env.YUMI_CLI === "1" || env.OPENCLAW_PROFILE?.trim() === "yumi";
}

/**
 * The AI did not answer in time. "idle": the provider sent nothing for the idle limit; "run": the whole request ran
 * past its limit. Null outside YUMI (the upstream text, which names config keys, stays).
 */
export function yumiModelTimeoutText(
  kind: "idle" | "run",
  env: NodeJS.ProcessEnv = process.env,
): string | null {
  if (!isYumi(env)) {
    return null;
  }
  return kind === "idle"
    ? "The AI provider did not answer in time, so YUMI AI stopped waiting. Check the internet connection and your AI provider account (balance, API key), then send your message again.\n" +
        "AI 服务商没有及时回复，YUMI AI 已停止等待。请检查网络连接和 AI 服务商账户（余额、API 密钥），然后重新发送消息。"
    : "This request took too long and was stopped. Send your message again, or split a big task into smaller steps.\n" +
        "这次请求用时过长，已被停止。请重新发送消息，或把大的任务分成几个小步骤。";
}
