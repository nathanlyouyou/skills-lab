import { HttpTool } from "./httpTool";
import { Tool } from "../types";

export interface ToolRegistry {
  http: HttpTool;
}

export function createToolRegistry(): ToolRegistry {
  const http = new HttpTool();
  return { http };
}

export function getToolByName(registry: ToolRegistry, name: string): Tool | undefined {
  switch (name) {
    case "http":
      return registry.http;
    default:
      return undefined;
  }
}

