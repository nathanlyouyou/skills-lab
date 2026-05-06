import fetch, { Response } from "node-fetch";
import { Tool, ToolInvokeContext, ToolInvokeInput, ToolInvokeResult } from "../types";

export interface HttpToolInput extends ToolInvokeInput {
  url: string;
  method?: string;
  headers?: Record<string, string>;
  query?: Record<string, string | number | boolean>;
  body?: unknown;
}

export class HttpTool implements Tool {
  public readonly name = "http";
  public readonly description =
    "通用 HTTP 请求工具，支持 GET/POST 等方法，适合调用公开或受限的 Web API。";

  async invoke(input: HttpToolInput, _context: ToolInvokeContext): Promise<ToolInvokeResult> {
    const method = (input.method || "GET").toUpperCase();
    const url = this.buildUrlWithQuery(input.url, input.query || {});

    try {
      const res = await fetch(url, {
        method,
        headers: input.headers,
        body: this.buildBody(method, input.body),
      });

      const parsed = await this.parseResponse(res);

      return {
        success: res.ok,
        data: parsed,
        summary: `${method} ${url} -> ${res.status}`,
        error: res.ok ? undefined : `HTTP error ${res.status}`,
      };
    } catch (err: unknown) {
      return {
        success: false,
        error: err instanceof Error ? err.message : "Unknown HTTP error",
      };
    }
  }

  private buildUrlWithQuery(
    baseUrl: string,
    query: Record<string, string | number | boolean>,
  ): string {
    const url = new URL(baseUrl);
    for (const [key, value] of Object.entries(query)) {
      url.searchParams.set(key, String(value));
    }
    return url.toString();
  }

  private buildBody(method: string, body: unknown): string | undefined {
    if (method === "GET" || method === "HEAD") return undefined;
    if (body == null) return undefined;
    if (typeof body === "string") return body;
    return JSON.stringify(body);
  }

  private async parseResponse(res: Response): Promise<unknown> {
    const contentType = res.headers.get("content-type") || "";
    if (contentType.includes("application/json")) {
      return res.json();
    }
    return res.text();
  }
}

