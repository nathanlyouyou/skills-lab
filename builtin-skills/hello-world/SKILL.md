---
name: hello-world
title: Hello World 示例技能
description: 一个最简单的示例技能，用于演示 SKILL.md 结构和交互方式，会根据用户输入返回一段友好的说明。
tags:
  - demo
  - tutorial
  - llm-only
requirements:
  env: []
  binaries: []
entry: builtin:helloWorld
examples:
  - description: 向新用户介绍本工程的用途
    input: 请用简单的话解释一下这个 skills-lab 是干嘛用的？
---

# Hello World 示例技能

这个技能的目的：

- 演示一个最小化的 Skill 目录结构：`builtin-skills/hello-world/SKILL.md`。
- 展示如何在 YAML frontmatter 中描述技能元数据。
- 在运行时，把这里的文档作为系统提示词的一部分，让 LLM 更好地理解“该做什么、不该做什么”。

使用建议：

- 适合用来验证 LLM Client 是否工作正常。
- 适合查看 Session 日志结构（logs 目录下的 JSON 文件），理解一次 Skill 运行会记录哪些信息。

当用户提问时，你应该：

1. 用自然、友好的语气回答；
2. 尽量简洁，不要输出无关内容；
3. 如果问题与这个工程无关，可以先简短回答，再提示“这个技能主要是用来演示结构的”。+
