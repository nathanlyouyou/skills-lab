import fetch from "node-fetch";
import { LlmCompletionOptions, LlmCompletionResult, LlmMessage } from "./types";
import { SkillsLabConfig } from "./config";

export class LlmClient {
  constructor(private readonly config: SkillsLabConfig) {}

  private buildRequestInit(model: string, messages: LlmMessage[], options: LlmCompletionOptions, stream: boolean) {
    return {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${this.config.llm.apiKey}`,
      },
      body: JSON.stringify({
        model,
        messages,
        stream,
        temperature: options.temperature ?? 0.3,
        max_tokens: options.maxTokens ?? 2048,
      }),
    };
  }

  private assertApiKey() {
    if (!this.config.llm.apiKey) {
      throw new Error("缺少 OPENAI_API_KEY（或配置中的 llm.apiKey），无法调用 LLM。");
    }
  }

  /** 非流式：一次性返回全部内容。默认 60s 超时，避免 LLM 无响应时挂死。 */
  async complete(
    messages: LlmMessage[],
    options: LlmCompletionOptions = {},
  ): Promise<LlmCompletionResult> {
    this.assertApiKey();
    const model = options.model || this.config.llm.defaultModel;
    const timeoutMs = options.timeout ?? 60_000;
    const url = `${this.config.llm.baseUrl}/chat/completions`;
    const init = this.buildRequestInit(model, messages, options, false);
    const bodyChars = typeof init.body === "string" ? init.body.length : 0;
    const reqStart = Date.now();
    console.error("[llm] complete request start", {
      url,
      model,
      timeoutMs,
      messageCount: messages.length,
      bodyChars,
    });
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), timeoutMs);
    let response: Awaited<ReturnType<typeof fetch>>;
    try {
      response = await fetch(url, {
        ...init,
        signal: controller.signal,
      });
    } catch (err) {
      clearTimeout(timer);
      const elapsed = Date.now() - reqStart;
      const msg = err instanceof Error ? err.message : String(err);
      if (msg.includes("abort")) {
        console.error(`[llm] complete timeout after ${timeoutMs}ms (elapsed=${elapsed}ms, no response yet)`);
        throw new Error(`LLM 请求超时（${timeoutMs / 1000}s），请检查网络或 API 配置。`);
      }
      console.error("[llm] complete request error", { elapsed, error: msg.slice(0, 300) });
      throw err;
    }
    clearTimeout(timer);
    const elapsed = Date.now() - reqStart;
    console.error("[llm] complete response", { status: response.status, elapsed });

    if (!response.ok) {
      const text = await response.text();
      console.error("[llm] complete non-ok", response.status, text.slice(0, 200));
      throw new Error(
        `LLM 请求失败：${response.status} ${response.statusText} - ${text.slice(0, 300)}`,
      );
    }

    const json: any = await response.json();
    const content: string =
      json.choices?.[0]?.message?.content ??
      json.choices?.[0]?.delta?.content ??
      "";

    console.error("[llm] complete result", {
      model,
      chars: content.length,
      preview: content.slice(0, 200),
    });

    return { content, raw: json };
  }

  /** 流式：每收到一个 chunk 调用 onChunk，最终返回完整文本。默认 90s 超时；读 body 用 Promise.race 避免流不结束时挂死。 */
  async completeStream(
    messages: LlmMessage[],
    options: LlmCompletionOptions = {},
    onChunk: (text: string) => void = () => {},
  ): Promise<string> {
    this.assertApiKey();
    const model = options.model || this.config.llm.defaultModel;
    const timeoutMs = options.timeout ?? 90_000;
    const url = `${this.config.llm.baseUrl}/chat/completions`;
    const init = this.buildRequestInit(model, messages, options, true);
    const bodyChars = typeof init.body === "string" ? init.body.length : 0;
    const reqStart = Date.now();
    console.error("[llm] completeStream request start", {
      url,
      model,
      timeoutMs,
      messageCount: messages.length,
      bodyChars,
    });
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), timeoutMs);
    let response: Awaited<ReturnType<typeof fetch>>;
    try {
      response = await fetch(url, {
        ...init,
        signal: controller.signal,
      });
    } catch (err) {
      clearTimeout(timer);
      const elapsed = Date.now() - reqStart;
      const msg = err instanceof Error ? err.message : String(err);
      if (msg.includes("abort")) {
        console.error(`[llm] completeStream timeout after ${timeoutMs}ms (elapsed=${elapsed}ms, no response yet)`);
        throw new Error(`LLM 流式请求超时（${timeoutMs / 1000}s），请检查网络或 API 配置。`);
      }
      console.error("[llm] completeStream request error", { elapsed, error: msg.slice(0, 300) });
      throw err;
    }
    const elapsedToHeaders = Date.now() - reqStart;
    console.error("[llm] completeStream response headers", { status: response.status, elapsedToHeaders });

    if (!response.ok) {
      clearTimeout(timer);
      const text = await response.text();
      console.error("[llm] completeStream non-ok", response.status, text.slice(0, 200));
      throw new Error(
        `LLM 请求失败：${response.status} ${response.statusText} - ${text.slice(0, 300)}`,
      );
    }

    const body = response.body;
    if (!body) {
      clearTimeout(timer);
      throw new Error("LLM 响应 body 为空");
    }

    const streamStart = Date.now();
    const HEARTBEAT_INTERVAL_MS = 15_000;
    let lastHeartbeat = streamStart;

    const consumeBody = async (): Promise<string> => {
      let fullText = "";
      let buffer = "";
      let firstChunkAt: number | null = null;
      for await (const raw of body) {
        buffer += raw.toString();
        const lines = buffer.split("\n");
        buffer = lines.pop() ?? "";

        for (const line of lines) {
          const trimmed = line.trim();
          if (!trimmed.startsWith("data:")) continue;
          const data = trimmed.slice(5).trim();
          if (data === "[DONE]") continue;
          try {
            const parsed = JSON.parse(data);
            const chunk: string =
              parsed.choices?.[0]?.delta?.content ?? "";
            if (chunk) {
              if (firstChunkAt == null) {
                firstChunkAt = Date.now();
                console.error("[llm] completeStream first chunk", {
                  elapsedMs: firstChunkAt - streamStart,
                  charsSoFar: fullText.length + chunk.length,
                });
              }
              fullText += chunk;
              onChunk(chunk);
            }
          } catch {
            // ignore malformed lines
          }
        }
        if (Date.now() - lastHeartbeat >= HEARTBEAT_INTERVAL_MS) {
          console.error(`[llm] completeStream heartbeat ${((Date.now() - streamStart) / 1000).toFixed(0)}s chars=${fullText.length}`);
          lastHeartbeat = Date.now();
        }
      }
      return fullText;
    };

    let timeoutId: ReturnType<typeof setTimeout>;
    const timeoutPromise = new Promise<never>((_, reject) => {
      timeoutId = setTimeout(() => {
        reject(new Error(`LLM 流式请求超时（${timeoutMs / 1000}s），请检查网络或 API 配置。`));
      }, timeoutMs);
    });

    try {
      const result = await Promise.race<string>([
        consumeBody().finally(() => {
          if (timeoutId) clearTimeout(timeoutId);
        }),
        timeoutPromise,
      ]);
      const totalElapsed = Date.now() - streamStart;
      console.error("[llm] completeStream done", {
        totalElapsedMs: totalElapsed,
        chars: result.length,
        preview: result.slice(0, 200),
      });
      return result;
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      if (msg.includes("超时")) {
        console.error(`[llm] completeStream body timeout after ${timeoutMs}ms`);
      } else {
        console.error("[llm] completeStream body error", msg.slice(0, 300));
      }
      throw err;
    } finally {
      clearTimeout(timer);
    }
  }
}

