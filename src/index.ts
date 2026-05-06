#!/usr/bin/env node
import path from "node:path";
import { Command } from "commander";
import { loadConfig } from "./config";
import { SkillRegistry } from "./skillRegistry";
import { runSkillInteractive } from "./skillRunner";
import { startServer } from "./server";

const program = new Command();

function getProjectRoot(): string {
  return process.cwd();
}

program
  .name("skills-lab")
  .description("A small lab for learning and testing LLM skills/plugins.")
  .version("0.1.0");

program
  .command("list")
  .description("列出所有已加载的 Skills")
  .action(() => {
    const root = getProjectRoot();
    const config = loadConfig(root);
    const registry = new SkillRegistry(config);
    registry.loadAll();

    const skills = registry.list();
    if (skills.length === 0) {
      console.log("未找到任何 Skills。请在 skills/ 或 builtin-skills/ 中添加 SKILL.md。");
      return;
    }

    console.log("可用的 Skills：\n");
    for (const s of skills) {
      const tags = (s.meta.tags || []).join(", ");
      const status = s.available ? "可用" : "不可用";
      const source =
        s.source === "workspace"
          ? "workspace"
          : s.source === "builtin"
          ? "builtin"
          : s.source === "user"
          ? "user"
          : "extra";

      console.log(
        `- ${s.meta.name}  [${status}]  (${source})  ${s.meta.title}  ${tags ? "- " + tags : ""}`,
      );
      if (!s.available && s.unavailableReasons.length > 0) {
        console.log(`  原因: ${s.unavailableReasons.join("；")}`);
      }
    }
  });

program
  .command("run")
  .description("运行指定的 Skill，进入交互测试模式")
  .argument("<skill-name>", "要运行的技能名（SKILL.md 中的 name 字段）")
  .action(async (skillName: string) => {
    const root = getProjectRoot();
    const config = loadConfig(root);
    const registry = new SkillRegistry(config);
    registry.loadAll();

    const skill = registry.get(skillName);
    if (!skill) {
      console.error(`未找到名为 "${skillName}" 的 Skill。可先运行 "skills-lab list" 查看列表。`);
      process.exitCode = 1;
      return;
    }

    await runSkillInteractive(config, skill);
  });

program
  .command("serve")
  .description("启动 Web 控制台后端服务（默认端口 3000）")
  .option("-p, --port <number>", "监听端口", "3000")
  .action((options: { port: string }) => {
    startServer(parseInt(options.port, 10));
  });

if (require.main === module) {
  program.parse(process.argv);
}

