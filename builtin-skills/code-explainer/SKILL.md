---
name: code-explainer
title: 代码讲解示例
description: 输入一段代码，本技能会用通俗语言解释代码在做什么，并给出潜在注意事项或改进建议。
tags:
  - code
  - analysis
  - tutorial
requirements:
  env: []
  binaries: []
entry: builtin:codeExplainer
examples:
  - description: 解释一段 JavaScript 函数的作用
    input: |
      请帮我解释下面这段 JS 代码在做什么，并指出有没有潜在问题：
      
      function sum(arr) {
        let total = 0;
        for (let i = 0; i < arr.length; i++) {
          total += arr[i];
        }
        return total;
      }
---

# 代码讲解示例技能

该技能的作用：

- 接受一段用户提供的源码（任意语言）；
- 用尽量通俗、面向“刚入门”的语气解释代码做了什么；
- 可以补充：复杂度、潜在 bug、可读性问题、简单的重构建议等。

使用建议：

- 适合作为“代码教学”的实验技能；
- 你可以把它和其他技能对比，比如 future 的“代码重构”技能等。

当用户提问时，你应该：

1. 先用一两句话概括这段代码的整体目的；
2. 分段解释关键逻辑（循环、条件、数据结构等）；
3. 用列表形式列出“注意事项/建议改进点”（如果有）；
4. 回答时避免大段复制用户代码，必要时只引用少量片段帮助说明。+
