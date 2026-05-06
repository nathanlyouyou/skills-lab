import { LoadedSkill } from "./types";
import { SkillsLabConfig } from "./config";
import { LlmClient } from "./llmClient";
import { createToolRegistry } from "./tools";
import { SessionLogger } from "./logger";
import { randomUUID } from "node:crypto";

export interface RunSkillOptions {
  once?: boolean;
}

function buildSystemPrompt(skill: LoadedSkill): string {
  return [
    "你是一个根据 Skill 文档工作的助手。",
    "下面是该 Skill 的说明文档（来自 SKILL.md）：",
    "----- SKILL DOCUMENT START -----",
    skill.markdownBody,
    "----- SKILL DOCUMENT END -----",
    "根据文档描述的职责来回答用户问题。",
  ].join("\n");
}

export async function runSkillInteractive(
  config: SkillsLabConfig,
  skill: LoadedSkill,
  opts: RunSkillOptions = {},
): Promise<void> {
  const sessionId = randomUUID();
  const logger = new SessionLogger(config, skill.meta.name, sessionId);
  const llm = new LlmClient(config);
  const tools = createToolRegistry();

  const systemPrompt = buildSystemPrompt(skill);

  // 简化版：当前示例只展示 LLM + 文档，不自动调用 Tool。
  // 后续可以在这里扩展工具调用逻辑。

  const readline = await import("node:readline");
  const rl = readline.createInterface({
    input: process.stdin,
    output: process.stdout,
  });

  console.log(`正在运行 Skill: ${skill.meta.title} (${skill.meta.name})`);
  console.log(`来源: ${skill.source}  | 可用: ${skill.available ? "是" : "否"}`);
  if (!skill.available) {
    console.log("不可用原因：", skill.unavailableReasons.join("；"));
  }
  console.log("输入你的问题，按 Ctrl+C 退出。\n");

  async function askOnce(): Promise<boolean> {
    const question = await new Promise<string>((resolve) => {
      rl.question("> ", (answer) => resolve(answer.trim()));
    });

    if (!question) {
      return false;
    }

    logger.add({
      type: "user",
      role: "user",
      message: question,
    });

    const messages = [
      { role: "system" as const, content: systemPrompt },
      { role: "user" as const, content: question },
    ];

    try {
      const result = await llm.complete(messages, { model: skill.meta.model });
      logger.add({
        type: "assistant",
        role: "assistant",
        message: result.content,
      });
      console.log(`\n${result.content}\n`);
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : "未知错误";
      logger.add({
        type: "assistant",
        role: "assistant",
        message: `LLM 调用失败：${msg}`,
      });
      console.error(`LLM 调用失败：${msg}`);
    }

    return true;
  }

  if (opts.once) {
    await askOnce();
    rl.close();
    logger.flush();
    return;
  }

  // eslint-disable-next-line no-constant-condition
  while (true) {
    const cont = await askOnce();
    if (!cont) break;
  }

  rl.close();
  logger.flush();
}
