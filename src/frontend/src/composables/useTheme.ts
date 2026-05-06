import { ref } from "vue";

export type ThemeId = "dark" | "light" | "purple" | "ocean";

export interface Theme {
  id: ThemeId;
  label: string;
  title: string;
  vars: Record<string, string>;
}

export const THEMES: Theme[] = [
  {
    id: "dark",
    label: "暗色",
    title: "暗色（GitHub Dark）",
    vars: {
      "--bg": "#0d1117", "--surface": "#161b22", "--surface2": "#21262d",
      "--border": "#30363d", "--text": "#e6edf3", "--text-muted": "#8b949e",
      "--blue": "#388bfd", "--blue-dim": "#1f3a5f",
      "--green": "#3fb950", "--green-dim": "#1a3a2a",
      "--orange": "#d29922", "--orange-dim": "#3d2e0d",
      "--purple": "#a371f7", "--purple-dim": "#2d1f5e",
      "--red": "#f85149", "--red-dim": "#3d1a1a",
    },
  },
  {
    id: "light",
    label: "亮色",
    title: "亮色（GitHub Light）",
    vars: {
      "--bg": "#f6f8fa", "--surface": "#ffffff", "--surface2": "#f0f2f5",
      "--border": "#d0d7de", "--text": "#1f2328", "--text-muted": "#656d76",
      "--blue": "#0969da", "--blue-dim": "#dbeafe",
      "--green": "#1a7f37", "--green-dim": "#dcfce7",
      "--orange": "#9a6700", "--orange-dim": "#fef9c3",
      "--purple": "#7c3aed", "--purple-dim": "#ede9fe",
      "--red": "#cf222e", "--red-dim": "#fee2e2",
    },
  },
  {
    id: "purple",
    label: "紫罗兰",
    title: "紫罗兰",
    vars: {
      "--bg": "#13111a", "--surface": "#1c1828", "--surface2": "#261f38",
      "--border": "#3b3258", "--text": "#ede8ff", "--text-muted": "#9b8fc4",
      "--blue": "#a78bfa", "--blue-dim": "#2d1f5e",
      "--green": "#34d399", "--green-dim": "#0d2e24",
      "--orange": "#fb923c", "--orange-dim": "#3d1c05",
      "--purple": "#c084fc", "--purple-dim": "#3b1f5e",
      "--red": "#f87171", "--red-dim": "#3d1a1a",
    },
  },
  {
    id: "ocean",
    label: "深海蓝",
    title: "深海蓝",
    vars: {
      "--bg": "#0a1628", "--surface": "#0f2040", "--surface2": "#162a54",
      "--border": "#1e3a6e", "--text": "#e2f0ff", "--text-muted": "#7ea8d4",
      "--blue": "#38bdf8", "--blue-dim": "#0c2a45",
      "--green": "#4ade80", "--green-dim": "#0a2e18",
      "--orange": "#fbbf24", "--orange-dim": "#2d1e04",
      "--purple": "#a78bfa", "--purple-dim": "#1e1245",
      "--red": "#fb7185", "--red-dim": "#2d0a14",
    },
  },
];

const currentTheme = ref<ThemeId>("dark");

export function useTheme() {
  function setTheme(id: ThemeId) {
    const theme = THEMES.find((t) => t.id === id);
    if (!theme) return;
    const root = document.documentElement;
    Object.entries(theme.vars).forEach(([k, v]) => root.style.setProperty(k, v));
    currentTheme.value = id;
  }

  return { currentTheme, setTheme, THEMES };
}
