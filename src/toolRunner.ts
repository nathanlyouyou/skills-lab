import path from "node:path";
import fs from "node:fs";
import { spawn } from "node:child_process";
import { LoadedSkill, SkillTool } from "./types";
import { SkillsLabConfig } from "./config";

export interface ToolRunContext {
  /** 本次会话 ID */
  sessionId: string;
  /** 上传文件的临时路径（首个为主输入，如 PDF） */
  uploadedFilePath?: string;
  /** 工具产物的输出目录（会话维度，由调用方创建） */
  outputDir: string;
  /** 运行时回调 base URL（如 http://localhost:3000），供 Python 脚本内 llm() 调用 */
  runtimeBaseUrl?: string;
  /** 含 skills_runtime 的目录路径，加入 PYTHONPATH 后脚本可 from skills_runtime.llm import llm */
  runtimePythonPath?: string;
}

export interface ToolRunResult {
  success: boolean;
  stdout: string;
  stderr: string;
  /** 产出文件相对 outputDir 的路径列表 */
  artifacts: string[];
  error?: string;
  /** 退出码 */
  exitCode: number | null;
}

const PLACEHOLDERS = {
  uploaded_file: "uploadedFilePath",
  output_dir: "outputDir",
  session_id: "sessionId",
} as const;

/**
 * 在技能目录下按 tools.json 白名单执行脚本。
 * 要求 config.safety.allowLocalScripts 为 true，且脚本路径在技能目录内。
 */
export async function runSkillTool(
  config: SkillsLabConfig,
  skill: LoadedSkill,
  tool: SkillTool,
  context: ToolRunContext,
): Promise<ToolRunResult> {
  if (!config.safety.allowLocalScripts) {
    return {
      success: false,
      stdout: "",
      stderr: "",
      artifacts: [],
      exitCode: null,
      error: "本地脚本执行已禁用，请在配置中开启 allowLocalScripts 或设置 SKILLS_LAB_ALLOW_SCRIPTS=1",
    };
  }

  const scriptPath = path.resolve(skill.dirPath, tool.script);
  const skillDirNorm = path.resolve(skill.dirPath) + path.sep;
  if (!scriptPath.startsWith(skillDirNorm)) {
    return {
      success: false,
      stdout: "",
      stderr: "",
      artifacts: [],
      exitCode: null,
      error: `脚本路径必须在技能目录内: ${tool.script}`,
    };
  }
  if (!fs.existsSync(scriptPath)) {
    return {
      success: false,
      stdout: "",
      stderr: "",
      artifacts: [],
      exitCode: null,
      error: `脚本不存在: ${scriptPath}`,
    };
  }

  const timeoutMs = tool.timeout ?? 60_000;
  const args = tool.args.map((arg) => {
    let s = arg;
    if (context.uploadedFilePath) s = s.replace(/\{uploaded_file\}/g, context.uploadedFilePath);
    s = s.replace(/\{output_dir\}/g, context.outputDir);
    s = s.replace(/\{session_id\}/g, context.sessionId);
    return s;
  });

  const isPython = /\.py$/i.test(scriptPath);
  const cmd = isPython ? "python3" : "node";
  const execArgs = isPython ? [scriptPath, ...args] : [scriptPath, ...args];

  const env: NodeJS.ProcessEnv = { ...process.env };
  if (context.runtimeBaseUrl) env.SKILLS_LAB_BASE_URL = context.runtimeBaseUrl;
  env.SKILLS_LAB_OUTPUT_DIR = context.outputDir;
  env.SKILLS_LAB_SESSION_ID = context.sessionId;
  if (context.uploadedFilePath) env.SKILLS_LAB_UPLOADED_FILE = context.uploadedFilePath;
  if (context.runtimePythonPath) {
    const existing = process.env.PYTHONPATH ?? "";
    env.PYTHONPATH = existing ? `${context.runtimePythonPath}${path.delimiter}${existing}` : context.runtimePythonPath;
  }

  return new Promise((resolve) => {
    const proc = spawn(cmd, execArgs, {
      cwd: skill.dirPath,
      env,
      stdio: ["ignore", "pipe", "pipe"],
    });

    let stdout = "";
    let stderr = "";
    proc.stdout?.on("data", (chunk) => { stdout += chunk.toString(); });
    proc.stderr?.on("data", (chunk) => { stderr += chunk.toString(); });

    const timer = setTimeout(() => {
      proc.kill("SIGTERM");
      resolve({
        success: false,
        stdout,
        stderr,
        artifacts: [],
        exitCode: null,
        error: `执行超时（${timeoutMs}ms）`,
      });
    }, timeoutMs);

    proc.on("close", (code, signal) => {
      clearTimeout(timer);
      const artifacts: string[] = [];
      try {
        if (fs.existsSync(context.outputDir)) {
          const names = fs.readdirSync(context.outputDir);
          for (const name of names) {
            const full = path.join(context.outputDir, name);
            if (fs.statSync(full).isFile()) artifacts.push(name);
          }
        }
      } catch {
        // ignore
      }
      resolve({
        success: code === 0,
        stdout,
        stderr,
        artifacts,
        exitCode: code,
        error: code !== 0 ? `退出码 ${code}${signal ? ` (${signal})` : ""}` : undefined,
      });
    });

    proc.on("error", (err) => {
      clearTimeout(timer);
      resolve({
        success: false,
        stdout,
        stderr,
        artifacts: [],
        exitCode: null,
        error: err.message,
      });
    });
  });
}

/**
 * 根据用户消息与技能的 tools 做简单意图匹配，返回命中的工具或 undefined。
 */
export function matchToolByIntent(skill: LoadedSkill, userMessage: string): SkillTool | undefined {
  const text = userMessage.trim().toLowerCase();
  for (const tool of skill.tools) {
    const keywords = tool.intentKeywords;
    if (!keywords?.length) continue;
    for (const kw of keywords) {
      if (text.includes(kw.trim().toLowerCase())) return tool;
    }
  }
  return undefined;
}
