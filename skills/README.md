## skills 目录

你可以在这个目录下创建自己的技能，每个技能一个子目录，例如：

- `skills/my-first-skill/SKILL.md`

`SKILL.md` 建议结构：

```markdown
---
name: my-first-skill
title: 我的第一个 Skill
description: 简要说明这个技能做什么。
tags:
  - demo
requirements:
  env: []
  binaries: []
entry: builtin:helloWorld
model: gpt-4.1-mini
examples:
  - description: 一个简单示例
    input: 请介绍一下这个技能是干嘛用的？
---

# 我的第一个 Skill

在这里用 Markdown 详细描述该技能的用途、注意事项和使用建议。
```

工程启动时会扫描 `skills/*/SKILL.md` 并加载为可运行的技能。+
