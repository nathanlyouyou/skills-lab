# Skill 格式说明

## SKILL.md

- **必填**：`name`、`description`（YAML frontmatter）。
- **description**：建议写清「**何时使用**」和「**做什么**」，便于全局对话路由时由 LLM 根据用户问题与描述匹配选技能。例如：
  - 好：`Use this skill whenever the user wants to do anything with PDF files. This includes reading, merging, splitting...`
  - 差：`PDF 相关`（过于简略，不利于匹配）。

可选字段：`title`、`tags`、`requirements`（env/binaries）、`entry`、`model`、`enabled`、`examples`。若技能来自 OpenClaw 生态，可保留其 `metadata`（单行 JSON），本 Lab 会解析 `metadata.openclaw.requires` 做门控（bins、env、config、anyBins、os）。详见 [openclaw-alignment.md](openclaw-alignment.md)。

## tools.json

见 [tools.schema.json](tools.schema.json) 与 [tools.example.json](tools.example.json)。用于声明技能下可被对话触发的脚本工具（如 PDF 转图片）。
