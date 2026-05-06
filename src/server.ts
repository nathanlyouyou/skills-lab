import express, { Request, Response } from "express";
import cors from "cors";
import multer from "multer";
import path from "node:path";
import fs from "node:fs";
import { loadConfig } from "./config";
import { SkillRegistry } from "./skillRegistry";
import { LlmClient } from "./llmClient";
import { SessionLogger } from "./logger";
import { runSkillTool, matchToolByIntent, ToolRunContext } from "./toolRunner";
import { randomUUID } from "node:crypto";
import { buildSystemPrompt, getArtifactsDir, log, parseChatHistory, safeSegment } from "./serverHelpers";

const PROJECT_ROOT = process.cwd();

export function createServer() {
  const config = loadConfig(PROJECT_ROOT);
  const registry = new SkillRegistry(config);
  registry.loadAll();

  const app = express();
  app.use(cors());
  app.use(express.json({ limit: "4mb" }));

  // Multer: 上传文件暂存到内存（原型阶段，生产可换磁盘）
  const upload = multer({
    storage: multer.memoryStorage(),
    limits: { fileSize: 10 * 1024 * 1024 }, // 10MB
  });

  // ── 静态前端 ──────────────────────────────────────────────────
  const frontendDist = path.join(PROJECT_ROOT, "src/frontend/dist");
  if (fs.existsSync(frontendDist)) {
    app.use(express.static(frontendDist));
  }

  // ── GET /api/skills ───────────────────────────────────────────
  app.get("/api/skills", (_req: Request, res: Response) => {
    const skills = registry.list().map((s) => ({
      name: s.meta.name,
      title: s.meta.title,
      description: s.meta.description,
      tags: s.meta.tags || [],
      source: s.source,
      available: s.available,
      unavailableReasons: s.unavailableReasons,
      requirements: s.meta.requirements,
      examples: s.meta.examples || [],
      tools: s.tools || [],
    }));
    res.json({ skills });
  });

  // ── GET /api/skills/:name ─────────────────────────────────────
  app.get("/api/skills/:name", (req: Request, res: Response) => {
    const skillName = String(req.params["name"]);
    const skill = registry.get(skillName);
    if (!skill) {
      res.status(404).json({ error: `Skill "${skillName}" not found` });
      return;
    }
    res.json({
      name: skill.meta.name,
      title: skill.meta.title,
      description: skill.meta.description,
      tags: skill.meta.tags || [],
      source: skill.source,
      available: skill.available,
      unavailableReasons: skill.unavailableReasons,
      requirements: skill.meta.requirements,
      examples: skill.meta.examples || [],
      markdownBody: skill.markdownBody,
      entry: skill.meta.entry,
      model: skill.meta.model,
      tools: skill.tools || [],
    });
  });

  // ── POST /api/runtime/llm（供 Python skills_runtime 回调，走当前配置的 LLM）──
  app.post("/api/runtime/llm", async (req: Request, res: Response) => {
    try {
      const body = req.body as { messages?: Array<{ role: string; content: string }>; model?: string; temperature?: number; max_tokens?: number };
      const messages = body?.messages;
      if (!Array.isArray(messages) || messages.length === 0) {
        res.status(400).json({ error: "messages (array) required" });
        return;
      }
      const llm = new LlmClient(config);
      const result = await llm.complete(
        messages.map((m) => ({ role: m.role as "user" | "system" | "assistant", content: m.content })),
        { model: body.model, temperature: body.temperature, maxTokens: body.max_tokens },
      );
      res.json({ content: result.content });
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      res.status(500).json({ error: msg });
    }
  });

  // ── GET /api/skills/artifacts/:skill/:sessionId ─────────────────
  app.get("/api/skills/artifacts/:skill/:sessionId", (req: Request, res: Response) => {
    const skillName = String(req.params["skill"] ?? "");
    const sessionId = String(req.params["sessionId"] ?? "");
    if (!safeSegment(skillName) || !safeSegment(sessionId)) {
      res.status(400).json({ error: "Invalid skill or sessionId" });
      return;
    }
    const dir = path.join(config.logsDir, "artifacts", skillName, sessionId);
    if (!fs.existsSync(dir)) {
      res.json({ files: [] });
      return;
    }
    const files = fs.readdirSync(dir).filter((f) => {
      const p = path.join(dir, f);
      return fs.statSync(p).isFile();
    });
    res.json({ files });
  });

  // ── GET /api/skills/artifacts/:skill/:sessionId/:filename ───────
  app.get("/api/skills/artifacts/:skill/:sessionId/:filename", (req: Request, res: Response) => {
    const skillName = String(req.params["skill"] ?? "");
    const sessionId = String(req.params["sessionId"] ?? "");
    const filename = String(req.params["filename"] ?? "");
    if (!safeSegment(skillName) || !safeSegment(sessionId) || !safeSegment(filename)) {
      res.status(400).json({ error: "Invalid path" });
      return;
    }
    const filePath = path.join(config.logsDir, "artifacts", skillName, sessionId, filename);
    if (!fs.existsSync(filePath) || !fs.statSync(filePath).isFile()) {
      res.status(404).json({ error: "File not found" });
      return;
    }
    res.sendFile(path.resolve(filePath));
  });

  // ── POST /api/chat/router ─ 全局对话入口的 Skill 路由 ──────────────
  app.post("/api/chat/router", upload.array("files"), async (req: Request, res: Response) => {
    const { message, history: historyRaw } = req.body as {
      message: string;
      history?: string | { role: string; content: string }[];
    };

    const text = (message || "").trim();
    if (!text) {
      log("router", "rejected: empty message");
      res.status(400).json({ error: "message is required" });
      return;
    }

    const history = parseChatHistory(historyRaw);

    const uploadedFiles = (req.files as Express.Multer.File[]) || [];

    const skills = registry
      .list()
      .filter((s) => s.available)
      .map((s) => ({
        name: s.meta.name,
        title: s.meta.title,
        description: s.meta.description,
        tags: s.meta.tags || [],
        source: s.source,
        tools: (s.tools || []).map((t) => ({ id: t.id, script: t.script })),
      }));

    // 路由只发给 LLM 精简列表（name+description），且最多 80 条，避免技能过多时 prompt 过大
    const ROUTER_SKILLS_CAP = 80;
    const skillsForPrompt = skills
      .slice(0, ROUTER_SKILLS_CAP)
      .map((s) => ({ name: s.name, description: (s.description || "").slice(0, 500) }));

    log("router", "request", {
      messageLen: text.length,
      historyTurns: history.length,
      files: uploadedFiles.length,
      skillsCount: skills.length,
      skillsInPrompt: skillsForPrompt.length,
    });

    if (skills.length === 0) {
      log("router", "no available skills");
      res.status(400).json({ error: "没有可用的技能，请检查技能目录或依赖配置。" });
      return;
    }

    // 简单兜底：如果只有一个可用技能，就直接返回它
    if (skills.length === 1) {
      log("router", "single skill", { primary: skills[0].name });
      res.json({
        primarySkill: {
          name: skills[0].name,
          title: skills[0].title,
          reason: "Only one available skill",
          score: 1,
        },
        candidates: skills.map((s) => ({
          name: s.name,
          title: s.title,
          reason: "Only one available skill",
          score: 1,
        })),
      });
      return;
    }

    const llm = new LlmClient(config);
    const routerSystemPrompt =
      "你是一个 Skill 路由器。技能是否被选中主要由各技能的 description 决定：请根据用户问题与每个技能的 description（描述该技能在何时、做什么）进行匹配，选择最合适的一个或按顺序多个技能。只返回 JSON，不要解释。若用户问题需要多步处理（例如先转 PDF 再评估），返回 skillChain 数组按顺序列出技能名；否则只返回 primarySkillName 与 candidates。";

    function extractJsonObject(rawText: string): string {
      let s = rawText.trim();
      // 常见情况：模型包了 ```json ... ```
      if (s.startsWith("```")) {
        s = s.replace(/^```[a-zA-Z0-9_-]*\s*/m, "");
        s = s.replace(/```$/m, "");
        s = s.trim();
      }
      const firstBrace = s.indexOf("{");
      const lastBrace = s.lastIndexOf("}");
      if (firstBrace >= 0 && lastBrace > firstBrace) {
        return s.slice(firstBrace, lastBrace + 1);
      }
      return s;
    }

    const routerUserPrompt = [
      "用户当前问题如下：",
      message,
      "",
      "历史对话（可能为空）：",
      JSON.stringify(history),
      "",
      "上传的文件（仅包含文件名和类型，用于辅助选择 Skill）：",
      JSON.stringify(
        uploadedFiles.map((f) => ({
          originalname: f.originalname,
          mimetype: f.mimetype,
          size: f.size,
        })),
        null,
        2,
      ),
      "",
      "可用技能列表（JSON，每个技能的 description 说明其用途与适用场景；仅列出前若干条）：",
      JSON.stringify(skillsForPrompt),
      "",
      "请根据用户问题与各技能的 description 匹配后选择：",
      "1) 若只需一个技能：返回 primarySkillName 与 candidates。",
      "2) 若需要多个技能依次处理：返回 skillChain（按执行顺序的技能名数组），且 primarySkillName 为 skillChain 的第一个。",
      "返回格式必须是 JSON，例如单技能：",
      '{ "primarySkillName": "pdf", "candidates": [{ "name": "pdf", "score": 0.9, "reason": "适合处理 PDF" }] }',
      "多技能依次处理：",
      '{ "primarySkillName": "pdf", "skillChain": ["pdf", "agentic-eval"], "candidates": [...] }',
      "",
      "请只输出 JSON，不要包含任何其它文字。",
    ].join("\n");

    let primaryName: string | null = null;
    let skillChain: string[] | undefined;
    let candidates: { name: string; score: number; reason: string }[] = [];

    try {
      const ROUTER_LLM_TIMEOUT_MS = 90_000;
      log("router", "calling LLM", { promptChars: routerUserPrompt.length, timeoutSec: ROUTER_LLM_TIMEOUT_MS / 1000 });
      const result = await llm.complete(
        [
          { role: "system", content: routerSystemPrompt },
          { role: "user", content: routerUserPrompt },
        ],
        { model: config.llm.defaultModel, timeout: ROUTER_LLM_TIMEOUT_MS },
      );
      const raw = result.content.trim();
      const jsonText = extractJsonObject(raw);
      const parsed = JSON.parse(jsonText) as {
        primarySkillName?: string;
        skillChain?: string[];
        candidates?: { name: string; score?: number; reason?: string }[];
      };
      primaryName = parsed.primarySkillName || null;
      if (Array.isArray(parsed.skillChain) && parsed.skillChain.length > 0) {
        const validNames = new Set(skills.map((s) => s.name));
        const chain = parsed.skillChain.filter((n) => validNames.has(String(n)));
        if (chain.length > 1) skillChain = chain;
        if (chain.length > 0 && !primaryName) primaryName = chain[0];
      }
      if (Array.isArray(parsed.candidates)) {
        candidates = parsed.candidates.map((c) => ({
          name: c.name,
          score: typeof c.score === "number" ? c.score : 0,
          reason: c.reason || "",
        }));
      }
      log("router", "LLM ok", { primaryName, skillChain: skillChain ?? null });
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      log("router", "LLM failed, using heuristic", { error: msg.slice(0, 200) });
      // LLM 解析失败时，用简单关键词匹配兜底
      const lower = text.toLowerCase();
      const scored = skills.map((s) => {
        let score = 0;
        const haystack = `${s.name} ${s.title} ${s.description} ${(s.tags || []).join(" ")}`.toLowerCase();
        if (lower.includes("pdf")) score += 2;
        if (lower.includes("ppt") || lower.includes("slides") || lower.includes("deck"))
          score += 2;
        if (haystack.includes("pdf")) score += 1;
        if (haystack.includes("pptx")) score += 1;
        // 如果上传了文件，根据扩展名再加一点权重
        for (const f of uploadedFiles) {
          const ext = path.extname(f.originalname).toLowerCase();
          if (ext === ".pdf" && s.name === "pdf") score += 2;
          if ((ext === ".pptx" || ext === ".ppt") && s.name === "pptx") score += 2;
        }
        return { name: s.name, title: s.title, reason: "heuristic", score };
      });
      scored.sort((a, b) => b.score - a.score);
      if (scored.length > 0) {
        primaryName = scored[0].name;
        candidates = scored.map((s) => ({
          name: s.name,
          score: s.score,
          reason: s.reason,
        }));
        // 兜底时也尝试生成技能链：用户说「先…再…」「然后」「接着」且有多技能得分则取前两个
        if (
          scored.length >= 2 &&
          (lower.includes("再") || lower.includes("然后") || lower.includes("接着") || lower.includes("再 用"))
        ) {
          skillChain = [scored[0].name, scored[1].name];
          log("router", "heuristic chain", { skillChain });
        }
      }
    }

    // 兜底：如果仍然没有路由结果，就选第一个可用技能
    if (!primaryName && skills.length > 0) {
      primaryName = skills[0].name;
      candidates = skills.map((s, idx) => ({
        name: s.name,
        score: idx === 0 ? 1 : 0,
        reason: "fallback to first skill",
      }));
    }

    const primary = skills.find((s) => s.name === primaryName) || skills[0];
    if (!primary) {
      log("router", "primary missing after fallback");
      res.status(500).json({ error: "路由失败：无法选择技能，请重试或检查 LLM 配置。" });
      return;
    }

    log("router", "response", { primary: primary.name, skillChain: skillChain ?? null });

    // 记录路由日志
    try {
      const routerLog = {
        routedAt: new Date().toISOString(),
        message,
        history,
        files: uploadedFiles.map((f) => ({
          originalname: f.originalname,
          mimetype: f.mimetype,
          size: f.size,
        })),
        primarySkillName: primary.name,
        skillChain: skillChain ?? null,
        candidates,
      };
      const routerLogPath = path.join(config.logsDir, "skills-router.log");
      fs.appendFileSync(routerLogPath, JSON.stringify(routerLog) + "\n", "utf8");
    } catch {
      // ignore
    }

    res.json({
      primarySkill: {
        name: primary.name,
        title: primary.title,
        reason:
          candidates.find((c) => c.name === primary.name)?.reason ||
          "selected by router",
        score: candidates.find((c) => c.name === primary.name)?.score ?? 0,
      },
      candidates,
      ...(skillChain && skillChain.length > 1 ? { skillChain } : {}),
    });
  });

  // ── POST /api/skills/:name/chat (SSE 流式对话) ─────────────────
  app.post(
    "/api/skills/:name/chat",
    upload.array("files"),
    async (req: Request, res: Response) => {
      const skillName = String(req.params["name"]);
      const skill = registry.get(skillName);
      if (!skill) {
        log("chat", "skill not found", { skillName });
        res.status(404).json({ error: `Skill "${skillName}" not found` });
        return;
      }

      const { message, history: historyRaw, model } = req.body as {
        message: string;
        history?: string | { role: string; content: string }[];
        model?: string;
      };

      const history = parseChatHistory(historyRaw);

      const sessionId = randomUUID();
      const logger = new SessionLogger(config, skill.meta.name, sessionId);

      const uploadedFilesForLog = (req.files as Express.Multer.File[]) || [];
      log("chat", "start", {
        skillName,
        sessionId,
        historyLen: history.length,
        files: uploadedFilesForLog.length,
      });

      // 将前端传入的 history 也记录到本次对话日志中，便于事后查看完整上下文
      if (history.length > 0) {
        for (const h of history) {
          logger.add({
            type: h.role === "user" ? "user" : "assistant",
            role: h.role,
            message: h.content,
          });
        }
      }

      // ── 处理上传的文件 ──────────────────────────────────────────
      const uploadedFiles = (req.files as Express.Multer.File[]) || [];
      let fileContext = "";
      const fileNames: string[] = [];

      for (const file of uploadedFiles) {
        fileNames.push(file.originalname);
        const ext = path.extname(file.originalname).toLowerCase();
        if (ext === ".pdf") {
          // 使用 Node 包 pdf-parse 提取文本，无需安装系统 pdftotext
          try {
            const mod = await import("pdf-parse");
            const pdfParse = typeof (mod as any).default === "function" ? (mod as any).default : mod;
            const data = await pdfParse(file.buffer);
            const text = (data?.text || "").trim().slice(0, 8000);
            if (text) {
              fileContext += `\n\n[文件: ${file.originalname}]\n${text}`;
            } else {
              fileContext += `\n\n[文件: ${file.originalname}]\n(未能提取到文本，可能为扫描件或加密 PDF)`;
            }
          } catch (err) {
            const msg = err instanceof Error ? err.message : "PDF 处理出错";
            fileContext += `\n\n[文件: ${file.originalname}]\n(提取失败: ${msg})`;
          }
        } else {
          // 文本类文件直接读
          const text = file.buffer.toString("utf8").slice(0, 8000);
          fileContext += `\n\n[文件: ${file.originalname}]\n${text}`;
        }
      }

      // 记录工具决策前的环境信息，便于调试
      logger.add({
        type: "tool",
        toolName: "debug.pdf.toolConditions",
        toolInput: {
          allowLocalScripts: config.safety.allowLocalScripts,
          toolsCount: skill.tools?.length ?? 0,
          uploadedFilesCount: uploadedFiles.length,
          message,
        },
      });

      // ── 工具调用：意图匹配则先执行技能工具，再继续 LLM ─────────────
      let toolResultSummary = "";
      let toolResultPayload: { summary: string; artifactUrls: string[] } | null = null;
      const apiBase = `${req.protocol}://${req.get("host") || "localhost:3000"}`;

      if (
        config.safety.allowLocalScripts &&
        skill.tools?.length > 0 &&
        uploadedFiles.length > 0 &&
        message.trim()
      ) {
        const matchedTool = matchToolByIntent(skill, message);

        logger.add({
          type: "tool",
          toolName: "debug.pdf.matchToolByIntent",
          toolInput: {
            triedTools: (skill.tools || []).map((t) => t.id),
            matchedToolId: matchedTool?.id ?? null,
          },
        });

        if (matchedTool) {
          log("chat", "tool matched", { skillName, toolId: matchedTool.id });
          const outputDir = getArtifactsDir(config, skill.meta.name, sessionId);
          const ext = path.extname(uploadedFiles[0].originalname) || ".bin";
          const uploadedPath = path.join(outputDir, `uploaded${ext}`);
          fs.writeFileSync(uploadedPath, uploadedFiles[0].buffer);

          const runCtx: ToolRunContext = {
            sessionId,
            uploadedFilePath: uploadedPath,
            outputDir,
            runtimeBaseUrl: apiBase,
            runtimePythonPath: path.join(PROJECT_ROOT, "python"),
          };
          const runResult = await runSkillTool(config, skill, matchedTool, runCtx);
          log("chat", "tool done", {
            skillName,
            toolId: matchedTool.id,
            success: runResult.success,
            exitCode: runResult.exitCode,
            artifacts: runResult.artifacts.length,
          });

          const artifactUrls = runResult.artifacts.map(
            (f) => `${apiBase}/api/skills/artifacts/${skill.meta.name}/${sessionId}/${f}`,
          );
          toolResultSummary = runResult.success
            ? `已执行工具「${matchedTool.name}」。输出：\n${runResult.stdout}\n生成文件：${runResult.artifacts.join(", ")}。下载链接：${artifactUrls.join("; ")}`
            : `工具「${matchedTool.name}」执行失败：${runResult.error || runResult.stderr}`;
          toolResultPayload = { summary: toolResultSummary, artifactUrls };

          logger.add({
            type: "tool",
            toolName: matchedTool.id,
            toolInput: {
              script: matchedTool.script,
              args: matchedTool.args,
              sessionId,
            },
            toolResult: {
              success: runResult.success,
              exitCode: runResult.exitCode,
              stdout: runResult.stdout,
              stderr: runResult.stderr,
              artifacts: runResult.artifacts,
              artifactUrls,
            },
          });
        }
      }

      // ── 构建消息 ────────────────────────────────────────────────
      const systemPrompt = buildSystemPrompt(skill.markdownBody);
      let userContent = fileContext
        ? `以下是用户上传的文件内容：\n\`\`\`\n${fileContext}\n\`\`\`\n\n用户问题：${message}`
        : message;
      if (toolResultSummary) {
        userContent += `\n\n[系统] 工具执行结果：\n${toolResultSummary}`;
      }

      // ── SSE 响应头 ──────────────────────────────────────────────
      res.setHeader("Content-Type", "text/event-stream; charset=utf-8");
      res.setHeader("Cache-Control", "no-cache");
      res.setHeader("Connection", "keep-alive");
      res.setHeader("X-Accel-Buffering", "no");
      res.flushHeaders();
      // 禁用 Nagle，小数据包立即发送，避免流式内容被缓冲到一大块才到前端
      const resAny = res as Response & { socket?: { setNoDelay?(v: boolean): void }; flush?(): void };
      if (resAny.socket?.setNoDelay) resAny.socket.setNoDelay(true);

      const send = (event: string, data: unknown) => {
        res.write(`event: ${event}\ndata: ${JSON.stringify(data)}\n\n`);
        if (typeof resAny.flush === "function") resAny.flush();
      };

      if (fileNames.length > 0) send("file_loaded", { files: fileNames });
      if (toolResultPayload) send("tool_result", toolResultPayload);

      // ── 调用 LLM（流式） ─────────────────────────────────────────
      const llm = new LlmClient(config);

      const messages = [
        { role: "system" as const, content: systemPrompt },
        ...history.map((m) => ({
          role: m.role as "user" | "assistant",
          content: m.content,
        })),
        { role: "user" as const, content: userContent },
      ];

      logger.add({ type: "user", role: "user", message: userContent });

      try {
        log("chat", "LLM stream start", { skillName, sessionId });
        const result = await llm.completeStream(
          messages,
          { model: model || skill.meta.model },
          (chunk) => send("chunk", { text: chunk }),
        );

        logger.add({ type: "assistant", role: "assistant", message: result });
        send("done", { sessionId, totalChars: result.length });
        log("chat", "LLM stream done", { skillName, sessionId, chars: result.length });
      } catch (err) {
        const msg = err instanceof Error ? err.message : "未知错误";
        log("chat", "LLM stream error", { skillName, sessionId, error: msg.slice(0, 200) });
        logger.add({ type: "assistant", role: "assistant", message: `LLM 调用失败：${msg}` });
        send("error", { message: msg });
      }

      logger.flush();
      res.end();
    },
  );

  // ── GET /api/models ── 返回预设模型列表 ────────────────────────
  app.get("/api/models", (_req: Request, res: Response) => {
    res.json({
      models: [
        { id: "gemini-2.0-flash-001",           name: "Gemini 2.0 Flash",          provider: "gemini",   badge: "免费" },
        { id: "gemini-2.5-flash-preview-04-17", name: "Gemini 2.5 Flash Preview",  provider: "gemini",   badge: "新版" },
        { id: "gemini-2.5-pro-preview-03-25",   name: "Gemini 2.5 Pro Preview",    provider: "gemini",   badge: "Pro" },
        { id: "gpt-4.1-mini",                   name: "GPT-4.1 Mini",              provider: "openai",   badge: "快速" },
        { id: "gpt-4.1",                         name: "GPT-4.1",                  provider: "openai",   badge: "Pro" },
        { id: "deepseek-chat",                   name: "DeepSeek Chat",            provider: "deepseek", badge: "低价" },
        { id: "deepseek-reasoner",               name: "DeepSeek Reasoner",        provider: "deepseek", badge: "推理" },
      ],
      current: {
        baseUrl: loadConfig(PROJECT_ROOT).llm.baseUrl,
        defaultModel: loadConfig(PROJECT_ROOT).llm.defaultModel,
      },
    });
  });

  // SPA fallback
  app.get("*", (_req: Request, res: Response) => {
    const index = path.join(frontendDist, "index.html");
    if (fs.existsSync(index)) {
      res.sendFile(index);
    } else {
      res.status(200).send("Skills Lab API running. Frontend not built yet.");
    }
  });

  return app;
}

export function startServer(port = 3000) {
  const app = createServer();
  app.listen(port, () => {
    console.log(`Skills Lab server running at http://localhost:${port}`);
    console.log(`API: http://localhost:${port}/api/skills`);
  });
  return app;
}
