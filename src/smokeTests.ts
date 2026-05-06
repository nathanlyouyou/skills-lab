import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { loadConfig } from "./config";
import { parseChatHistory, safeSegment } from "./serverHelpers";
import { matchToolByIntent } from "./toolRunner";
import { LoadedSkill } from "./types";

function testSafeSegment() {
  assert.equal(safeSegment("pdf-123_SESSION.1"), true);
  assert.equal(safeSegment("../secret"), false);
  assert.equal(safeSegment("skill/name"), false);
  assert.equal(safeSegment(""), false);
}

function testParseChatHistory() {
  const valid = [{ role: "user", content: "hello" }];
  assert.deepEqual(parseChatHistory(valid), valid);
  assert.deepEqual(parseChatHistory(JSON.stringify(valid)), valid);
  assert.deepEqual(parseChatHistory("{bad json"), []);
  assert.deepEqual(parseChatHistory([{ role: "user" }, { role: "assistant", content: "ok" }]), [
    { role: "assistant", content: "ok" },
  ]);
}

function testToolIntentMatching() {
  const skill = {
    meta: {
      name: "pdf",
      title: "PDF",
      description: "PDF helper",
      entry: "builtin:pdf",
    },
    markdownBody: "",
    filePath: "",
    dirPath: "",
    source: "workspace",
    available: true,
    unavailableReasons: [],
    tools: [
      {
        id: "pdf-images",
        name: "PDF to images",
        description: "convert pdf pages to images",
        script: "scripts/convert.py",
        args: [],
        intentKeywords: ["转成图片", "convert to images"],
      },
    ],
  } satisfies LoadedSkill;

  assert.equal(matchToolByIntent(skill, "请把这个 PDF 转成图片")?.id, "pdf-images");
  assert.equal(matchToolByIntent(skill, "只总结一下内容"), undefined);
}

function testConfigMerge() {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), "skills-lab-smoke-"));
  fs.writeFileSync(
    path.join(root, "skills-lab.config.json"),
    JSON.stringify({
      skillDirs: { extra: ["/tmp/extra-skills"] },
      llm: { defaultModel: "test-model" },
      safety: { allowLocalScripts: true },
    }),
  );

  const config = loadConfig(root);
  assert.equal(config.llm.defaultModel, "test-model");
  assert.equal(config.safety.allowLocalScripts, true);
  assert.deepEqual(config.skillDirs.extra, ["/tmp/extra-skills"]);
  assert.equal(fs.existsSync(path.join(root, "logs")), true);
}

testSafeSegment();
testParseChatHistory();
testToolIntentMatching();
testConfigMerge();

console.log("Smoke tests passed");
