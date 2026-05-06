import { ref } from "vue";

export interface ModelOption {
  id: string;
  name: string;
  provider: "gemini" | "openai" | "deepseek";
  badge: string;
}

export const PROVIDER_COLORS: Record<string, string> = {
  gemini: "#34a853",
  openai: "#10a37f",
  deepseek: "#4d6bfe",
};

export const BADGE_CLASS: Record<string, string> = {
  免费: "badge-free",
  新版: "badge-new",
  Pro: "badge-pro",
  快速: "badge-fast",
  低价: "badge-free",
  推理: "badge-pro",
};

const models = ref<ModelOption[]>([]);
const selectedModel = ref<string>("");

export function useModels() {
  async function fetchModels() {
    try {
      const res = await fetch("/api/models");
      const data = await res.json();
      models.value = data.models;
      if (!selectedModel.value && data.current?.defaultModel) {
        selectedModel.value = data.current.defaultModel;
      } else if (!selectedModel.value && data.models.length) {
        selectedModel.value = data.models[0].id;
      }
    } catch {
      // fallback list
      models.value = [
        { id: "gemini-2.0-flash-001", name: "Gemini 2.0 Flash", provider: "gemini", badge: "免费" },
        { id: "gpt-4.1-mini", name: "GPT-4.1 Mini", provider: "openai", badge: "快速" },
        { id: "deepseek-chat", name: "DeepSeek Chat", provider: "deepseek", badge: "低价" },
      ];
      if (!selectedModel.value) selectedModel.value = models.value[0].id;
    }
  }

  return { models, selectedModel, fetchModels, PROVIDER_COLORS, BADGE_CLASS };
}
