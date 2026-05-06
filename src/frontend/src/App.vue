<script setup lang="ts">
import { useRouter } from "vue-router";
import ThemeSwitcher from "./components/ThemeSwitcher.vue";

const router = useRouter();
</script>

<template>
  <nav class="navbar">
    <div class="navbar-brand" @click="router.push('/')">
      <span class="dot">⬡</span> Skills Lab
    </div>
    <div class="navbar-center"></div>
    <div class="navbar-right">
      <button class="nav-btn" @click="router.push('/chat')">全局对话</button>
      <ThemeSwitcher />
    </div>
  </nav>

  <RouterView />
</template>

<style scoped>
.navbar {
  background: var(--surface);
  border-bottom: 1px solid var(--border);
  padding: 0 24px;
  height: 56px;
  display: flex;
  align-items: center;
  gap: 16px;
  position: sticky;
  top: 0;
  z-index: 100;
}
.navbar-brand {
  font-size: 16px;
  font-weight: 700;
  color: var(--text);
  white-space: nowrap;
  display: flex;
  align-items: center;
  gap: 8px;
  cursor: pointer;
}
.dot { color: var(--blue); font-size: 20px; }
.navbar-center { flex: 1; }
.navbar-right { margin-left: auto; display: flex; align-items: center; gap: 8px; flex-shrink: 0; }
.nav-btn {
  font-size: 12px;
  padding: 4px 10px;
  border-radius: 999px;
  border: 1px solid var(--border);
  background: var(--surface2);
  color: var(--text-muted);
}
.nav-btn:hover {
  border-color: var(--blue);
  color: var(--blue);
}
</style>
