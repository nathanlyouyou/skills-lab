<script setup lang="ts">
import { useTheme } from "../composables/useTheme";
const { currentTheme, setTheme, THEMES } = useTheme();

const THEME_STYLE: Record<string, string> = {
  dark:   "linear-gradient(135deg,#161b22 50%,#388bfd 50%)",
  light:  "linear-gradient(135deg,#f6f8fa 50%,#0969da 50%)",
  purple: "linear-gradient(135deg,#1c1828 50%,#a78bfa 50%)",
  ocean:  "linear-gradient(135deg,#0a1628 50%,#38bdf8 50%)",
};
</script>

<template>
  <div class="theme-switcher">
    <span class="theme-label">风格</span>
    <div class="theme-buttons">
      <button
        v-for="t in THEMES"
        :key="t.id"
        class="theme-btn"
        :class="{ active: currentTheme === t.id }"
        :title="t.title"
        :style="{ background: THEME_STYLE[t.id] }"
        @click="setTheme(t.id)"
      />
    </div>
  </div>
</template>

<style scoped>
.theme-switcher {
  display: flex;
  align-items: center;
  gap: 6px;
}
.theme-label {
  font-size: 11px;
  color: var(--text-muted);
  white-space: nowrap;
}
.theme-buttons {
  display: flex;
  align-items: center;
  gap: 4px;
  background: var(--surface2);
  border: 1px solid var(--border);
  border-radius: 20px;
  padding: 3px 4px;
}
.theme-btn {
  width: 22px;
  height: 22px;
  border-radius: 50%;
  border: 2px solid transparent;
  transition: border-color .15s, transform .1s;
}
.theme-btn:hover { transform: scale(1.15); }
.theme-btn.active { border-color: var(--text); }
</style>
