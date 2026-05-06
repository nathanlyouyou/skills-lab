---
name: bridge-test
title: 桥接测试
description: |
  用于验证 Node 后端与 Python skills_runtime 的桥接：脚本内调用 llm() 会请求
  /api/runtime/llm，使用 Lab 配置的模型返回结果。上传任意文件并说「测桥接」或「test bridge」即可触发。
tags:
  - demo
  - runtime
  - llm
requirements:
  env: []
  binaries: []
entry: script:scripts/test_llm_bridge.py
examples:
  - description: 验证 Python 脚本能通过 skills_runtime 调用 Lab 的 LLM
    input: 测桥接
---

# 桥接测试技能

本技能仅用于测试 **Python 脚本 → skills_runtime.llm() → Node /api/runtime/llm** 的完整链路。

- 触发方式：在技能测试页选择「桥接测试」，上传任意文件（可为空文本），输入「测桥接」或「test bridge」。
- 脚本会调用 `llm("Reply with exactly: Bridge OK")`，将返回内容写入产物目录并打印，便于确认桥接是否成功。
