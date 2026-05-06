---
name: http-weather
title: HTTP 天气查询示例
description: 使用 HTTP Tool 调用公开天气 API（示例），演示如何在技能中声明对 HTTP 能力和环境变量的依赖。
tags:
  - http
  - demo
  - api
requirements:
  env:
    - WEATHER_API_KEY
  binaries: []
entry: builtin:httpWeather
examples:
  - description: 查询某个城市的今天天气
    input: 帮我查一下上海今天的天气，大概说一下穿衣建议。
---

# HTTP 天气查询示例技能

该技能的目标：

- 演示如何在 `SKILL.md` 中声明：
  - 需要的环境变量 `WEATHER_API_KEY`；
  - 通过 HTTP Tool 调用第三方天气 API；
  - 使用 LLM 对原始 API 返回进行“翻译”为自然语言说明。

运行时大致流程：

1. 从用户输入中抽取城市名称（例如“上海”）。
2. 构造一个天气 API 请求（本工程中可以使用任意公开 API，实际实现时可在代码中配置）。
3. 使用 HTTP Tool 发出请求，拿到 JSON 结果。
4. 将原始 JSON + 用户问题一起交给 LLM，请它用自然语言总结“天气情况 + 穿衣建议”。

注意事项：

- 如果缺少 `WEATHER_API_KEY`，技能会被标记为“不可用”，在列表中会提示原因。
- 这是一个示例技能，你可以按需替换实际使用的天气 API。+
