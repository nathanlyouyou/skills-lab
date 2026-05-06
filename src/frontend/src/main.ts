import { createApp } from "vue";
import { createRouter, createWebHistory } from "vue-router";
import App from "./App.vue";
import SkillList from "./pages/SkillList.vue";
import SkillDetail from "./pages/SkillDetail.vue";
import GlobalChat from "./pages/GlobalChat.vue";
import "./style.css";

const router = createRouter({
  history: createWebHistory(),
  routes: [
    { path: "/", component: SkillList },
    { path: "/chat", component: GlobalChat },
    { path: "/skill/:name", component: SkillDetail },
  ],
});

createApp(App).use(router).mount("#app");
