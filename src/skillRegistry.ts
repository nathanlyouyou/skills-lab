import fs from "node:fs";
import path from "node:path";
import matter from "gray-matter";
import { LoadedSkill, SkillMetadata, SkillTool } from "./types";
import { SkillsLabConfig } from "./config";
import { spawnSync } from "node:child_process";

/** OpenClaw 风格 metadata.openclaw.requires */
interface OpenClawRequires {
  bins?: string[];
  env?: string[];
  config?: string[];
  anyBins?: string[];
  os?: string[];
}

function getByPath(obj: Record<string, unknown>, pathStr: string): unknown {
  const parts = pathStr.split(".");
  let cur: unknown = obj;
  for (const p of parts) {
    if (cur == null || typeof cur !== "object") return undefined;
    cur = (cur as Record<string, unknown>)[p];
  }
  return cur;
}

function parseOpenClawMetadata(metadataRaw: unknown): { requires?: OpenClawRequires; os?: string[] } | null {
  if (metadataRaw == null) return null;
  let parsed: Record<string, unknown>;
  if (typeof metadataRaw === "string") {
    try {
      parsed = JSON.parse(metadataRaw) as Record<string, unknown>;
    } catch {
      return null;
    }
  } else if (typeof metadataRaw === "object" && metadataRaw !== null) {
    parsed = metadataRaw as Record<string, unknown>;
  } else {
    return null;
  }
  const openclaw = parsed.openclaw as Record<string, unknown> | undefined;
  if (!openclaw || typeof openclaw !== "object") return null;
  const requires = openclaw.requires as OpenClawRequires | undefined;
  const os = Array.isArray(openclaw.os) ? (openclaw.os as string[]) : undefined;
  return { requires, os };
}

function checkBinaries(binaries: string[] | undefined): string[] {
  if (!binaries || binaries.length === 0) return [];
  const missing: string[] = [];
  for (const bin of binaries) {
    const result = spawnSync("which", [bin], { encoding: "utf8" });
    if (result.status !== 0) {
      missing.push(bin);
    }
  }
  return missing;
}

/** 至少有一个 bin 在 PATH 即通过 */
function checkAnyBinaries(binaries: string[] | undefined): boolean {
  if (!binaries || binaries.length === 0) return true;
  for (const bin of binaries) {
    const result = spawnSync("which", [bin], { encoding: "utf8" });
    if (result.status === 0) return true;
  }
  return false;
}

function checkEnvVars(envVars: string[] | undefined): string[] {
  if (!envVars || envVars.length === 0) return [];
  return envVars.filter((name) => !process.env[name]);
}

function loadToolsFromDir(dirPath: string): SkillTool[] {
  const toolsPath = path.join(dirPath, "tools.json");
  if (!fs.existsSync(toolsPath)) return [];
  try {
    const raw = fs.readFileSync(toolsPath, "utf8");
    const data = JSON.parse(raw) as { tools?: unknown[] };
    if (!Array.isArray(data.tools)) return [];
    return data.tools.filter((t): t is SkillTool => {
      return (
        t != null &&
        typeof t === "object" &&
        typeof (t as SkillTool).id === "string" &&
        typeof (t as SkillTool).script === "string" &&
        Array.isArray((t as SkillTool).args)
      );
    }).map((t) => {
      const s = t as SkillTool;
      const kw = s.intentKeywords;
      const types = s.inputFileTypes;
      return {
        id: String(s.id),
        name: String(s.name ?? s.id),
        description: String(s.description ?? ""),
        script: String(s.script),
        args: s.args.map(String),
        intentKeywords: Array.isArray(kw) ? kw.map(String) : undefined,
        timeout: typeof s.timeout === "number" ? s.timeout : undefined,
        inputFileTypes: Array.isArray(types) ? types.map(String) : undefined,
      };
    });
  } catch {
    return [];
  }
}

/**
 * 从 SKILL 文档及配套 md 文档中解析出脚本命令，转为 SkillTool 列表。
 * 当前主要支持像 pdf / pptx 这类 OpenClaw 风格技能：
 * - pdf: SKILL.md + forms.md
 * - pptx: SKILL.md + editing.md + pptxgenjs.md
 */
function discoverToolsFromDocs(
  skillName: string,
  dirPath: string,
  mainMarkdown: string,
): SkillTool[] {
  let combined = mainMarkdown;

  const extraBySkill: Record<string, string[]> = {
    pdf: ["forms.md"],
    pptx: ["editing.md", "pptxgenjs.md"],
  };

  const extraFiles = extraBySkill[skillName] || [];
  for (const rel of extraFiles) {
    const p = path.join(dirPath, rel);
    if (fs.existsSync(p)) {
      try {
        combined += "\n\n" + fs.readFileSync(p, "utf8");
      } catch {
        // ignore
      }
    }
  }

  const tools: SkillTool[] = [];
  const seenIds = new Set<string>();

  const lines = combined.split("\n");
  for (const rawLine of lines) {
    const line = rawLine.trim();
    if (!line) continue;

    // 1) 解析行内反引号中的命令：`python scripts/xxx.py ...`
    const inlineRegex = /`([^`]+)`/g;
    let m: RegExpExecArray | null;
    while ((m = inlineRegex.exec(line)) != null) {
      const code = m[1].trim();
      if (
        code.startsWith("python ") ||
        code.startsWith("python3 ") ||
        code.startsWith("scripts/")
      ) {
        const parsed = parseScriptCommand(skillName, code);
        if (parsed && !seenIds.has(parsed.id)) {
          seenIds.add(parsed.id);
          tools.push(parsed);
        }
      }
    }

    // 2) 整行就是命令的情况（code block 或普通行）
    if (
      line.startsWith("python ") ||
      line.startsWith("python3 ") ||
      line.startsWith("scripts/")
    ) {
      const parsed = parseScriptCommand(skillName, line);
      if (parsed && !seenIds.has(parsed.id)) {
        seenIds.add(parsed.id);
        tools.push(parsed);
      }
    }
  }

  return tools;
}

/**
 * 解析一行命令，提取脚本路径和参数模板，并为少数已知脚本加上 intentKeywords。
 */
function parseScriptCommand(skillName: string, line: string): SkillTool | null {
  const tokens = line.split(/\s+/).filter(Boolean);
  if (tokens.length === 0) return null;

  let script = "";
  let args: string[] = [];

  if (tokens[0].startsWith("python")) {
    if (tokens.length < 2) return null;
    script = tokens[1];
    args = tokens.slice(2);
  } else if (tokens[0].startsWith("scripts/")) {
    script = tokens[0];
    args = tokens.slice(1);
  } else {
    return null;
  }

  // 只接受相对 scripts/ 路径
  if (!script.startsWith("scripts/")) return null;

  // 简单将 <file.pdf> / <input.pdf> 映射为 {uploaded_file}，<output_directory> 映射为 {output_dir}
  const mappedArgs = args.map((a) => {
    if (a.includes("<") && a.includes(">")) {
      const lower = a.toLowerCase();
      if (lower.includes("file") || lower.includes("input")) return "{uploaded_file}";
      if (lower.includes("output")) return "{output_dir}";
      return a;
    }
    return a;
  });

  const baseName = script.replace(/^scripts\//, "").replace(/\.(py|js)$/, "");
  const id = baseName;

  const tool: SkillTool = {
    id,
    name: baseName,
    description: `${skillName} skill tool: ${line}`,
    script,
    args: mappedArgs,
  };

  // 为少数关键脚本增加默认 intentKeywords
  if (skillName === "pdf" && baseName === "convert_pdf_to_images") {
    tool.name = "PDF 转图片";
    tool.description = "将 PDF 每一页转换为 PNG 图片。依赖 pdf2image 与 poppler。";
    tool.intentKeywords = ["转换成图片", "转成图片", "转为图片", "convert to images", "pdf to image"];
  }

  return tool;
}

function discoverSkillFiles(dir: string): string[] {
  if (!fs.existsSync(dir)) return [];
  const result: string[] = [];
  const entries = fs.readdirSync(dir, { withFileTypes: true });
  for (const entry of entries) {
    if (!entry.isDirectory()) continue;
    const skillDir = path.join(dir, entry.name);
    const skillFile = path.join(skillDir, "SKILL.md");
    if (fs.existsSync(skillFile)) {
      result.push(skillFile);
    }
  }
  return result;
}

export class SkillRegistry {
  private skills: Map<string, LoadedSkill> = new Map();

  constructor(private readonly config: SkillsLabConfig) {}

  loadAll(): void {
    this.skills.clear();

    const { workspace, builtin, user, extra } = this.config.skillDirs;

    const locations: { kind: LoadedSkill["source"]; dir: string }[] = [
      { kind: "builtin", dir: builtin },
      { kind: "workspace", dir: workspace },
      { kind: "user", dir: user },
      ...extra.map((d) => ({ kind: "extra" as const, dir: d })),
    ];

    for (const loc of locations) {
      const files = discoverSkillFiles(loc.dir);
      for (const file of files) {
        const loaded = this.loadFromFile(file, loc.kind);
        if (!loaded) continue;
        // Later locations override earlier ones for the same name.
        this.skills.set(loaded.meta.name, loaded);
      }
    }

    // 将本次加载的技能与工具信息写入日志，方便调试
    try {
      const summary = {
        loadedAt: new Date().toISOString(),
        skills: Array.from(this.skills.values()).map((s) => ({
          name: s.meta.name,
          source: s.source,
          available: s.available,
          toolsCount: s.tools?.length ?? 0,
          tools: (s.tools || []).map((t) => ({
            id: t.id,
            script: t.script,
            args: t.args,
          })),
        })),
      };
      const logsDir = this.config.logsDir;
      if (!fs.existsSync(logsDir)) {
        fs.mkdirSync(logsDir, { recursive: true });
      }
      const outPath = path.join(logsDir, "skills-registry.json");
      fs.writeFileSync(outPath, JSON.stringify(summary, null, 2), "utf8");
    } catch {
      // ignore logging errors
    }
  }

  /**
   * 对 frontmatter 中未加引号但含反引号的值加上双引号，避免 YAML 解析失败（如 description: `@expo/...`）
   */
  private quoteUnquotedYamlValues(raw: string): string {
    const dash = "---";
    const start = raw.indexOf(dash);
    if (start === -1) return raw;
    const afterFirst = raw.indexOf(dash, start + dash.length);
    if (afterFirst === -1) return raw;
    const front = raw.slice(0, start + dash.length);
    const block = raw.slice(start + dash.length, afterFirst);
    const rest = raw.slice(afterFirst);
    const fixed = block.replace(
      /^(\s*\w+:\s*)([^\n"'][^\n]*)$/gm,
      (_line, prefix: string, value: string) => {
        if (!value.includes("`")) return prefix + value;
        const quoted = value.replace(/\\/g, "\\\\").replace(/"/g, '\\"');
        return prefix + '"' + quoted + '"';
      },
    );
    return front + fixed + rest;
  }

  private loadFromFile(filePath: string, source: LoadedSkill["source"]): LoadedSkill | null {
    let raw = fs.readFileSync(filePath, "utf8");

    let parsed: matter.GrayMatterFile<string>;
    try {
      parsed = matter(raw);
    } catch {
      // 常见问题：description 等字段含反引号未加引号导致 YAML 解析失败（如 openclaw 部分 SKILL.md）
      raw = this.quoteUnquotedYamlValues(raw);
      try {
        parsed = matter(raw);
      } catch (err) {
        const msg = err instanceof Error ? err.message : String(err);
        // eslint-disable-next-line no-console
        console.warn(`跳过无法解析的 SKILL.md: ${filePath} - ${msg}`);
        return null;
      }
    }

    const data = parsed.data as Partial<SkillMetadata> & Record<string, unknown>;
    const markdownBody = parsed.content.trim();

    // 对第三方 Skill 更宽松一些：
    // - 至少需要 name 和 description
    // - title 缺失时用 name 代替
    // - entry 缺失时自动生成一个占位 entry（目前运行时并不强依赖 entry）
    if (!data.name || !data.description) {
      return null;
    }

    const name = String(data.name);
    const title = data.title ? String(data.title) : name;
    const description = String(data.description);
    const entry =
      data.entry != null
        ? String(data.entry)
        : `external:${name.replace(/\s+/g, "-").toLowerCase()}`;

    const meta: SkillMetadata = {
      name,
      title,
      description,
      tags: (data.tags as string[]) || [],
      requirements: data.requirements as SkillMetadata["requirements"],
      entry,
      model: data.model ? String(data.model) : undefined,
      enabled: data.enabled ?? true,
      examples: (data.examples as any[]) || [],
    };

    const dirPath = path.dirname(filePath);
    const requirements = meta.requirements || {};

    // 解析 OpenClaw 风格 metadata.openclaw.requires，与现有 requirements 合并
    const openclaw = parseOpenClawMetadata(data.metadata);
    const reqEnv = [...(requirements.env || []), ...(openclaw?.requires?.env || [])];
    const reqBins = [...(requirements.binaries || []), ...(openclaw?.requires?.bins || [])];

    const missingEnv = checkEnvVars(reqEnv);
    const missingBins = checkBinaries(reqBins);

    const unavailableReasons: string[] = [];
    if (missingEnv.length > 0) {
      unavailableReasons.push(`缺少环境变量: ${missingEnv.join(", ")}`);
    }
    if (missingBins.length > 0) {
      unavailableReasons.push(`缺少命令行工具: ${missingBins.join(", ")}`);
    }
    if (openclaw?.requires?.anyBins && !checkAnyBinaries(openclaw.requires.anyBins)) {
      unavailableReasons.push(`缺少以下之一: ${(openclaw.requires.anyBins as string[]).join(", ")}`);
    }
    const configPaths = openclaw?.requires?.config;
    if (Array.isArray(configPaths) && configPaths.length > 0) {
      const configObj = this.config as unknown as Record<string, unknown>;
      for (const p of configPaths) {
        const v = getByPath(configObj, p);
        if (v === undefined || v === null || v === false || v === "") {
          unavailableReasons.push(`配置未满足: ${p}`);
        }
      }
    }
    const allowedOs = openclaw?.requires?.os ?? openclaw?.os;
    if (Array.isArray(allowedOs) && allowedOs.length > 0 && !allowedOs.includes(process.platform)) {
      unavailableReasons.push(`当前系统 ${process.platform} 不在技能支持列表中: ${allowedOs.join(", ")}`);
    }
    if (meta.enabled === false) {
      unavailableReasons.push("技能在配置中被禁用");
    }

    const available = unavailableReasons.length === 0;

    // 1) 显式 tools.json
    let tools = loadToolsFromDir(dirPath);
    // 2) 从 SKILL 文档及配套 md 中解析命令行，自动发现脚本工具
    const discovered = discoverToolsFromDocs(name, dirPath, markdownBody);
    if (discovered.length > 0) {
      const existingIds = new Set(tools.map((t) => t.id));
      for (const t of discovered) {
        if (!existingIds.has(t.id)) {
          tools.push(t);
        }
      }
    }

    const loaded: LoadedSkill = {
      meta,
      markdownBody,
      filePath,
      dirPath,
      source,
      available,
      unavailableReasons,
      tools,
    };

    return loaded;
  }

  list(): LoadedSkill[] {
    return Array.from(this.skills.values()).sort((a, b) =>
      a.meta.name.localeCompare(b.meta.name),
    );
  }

  get(name: string): LoadedSkill | undefined {
    return this.skills.get(name);
  }
}

