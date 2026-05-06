# Skills Lab Python Runtime

当 Node 后端执行技能目录下的 Python 脚本时，会把本目录加入 `PYTHONPATH`，并注入以下环境变量：

| 变量 | 说明 |
|------|------|
| `SKILLS_LAB_BASE_URL` | 服务地址，供 `llm()` 回调 |
| `SKILLS_LAB_OUTPUT_DIR` | 本次会话产物输出目录 |
| `SKILLS_LAB_SESSION_ID` | 当前会话 ID |
| `SKILLS_LAB_UPLOADED_FILE` | 上传的主文件路径（有上传时才有） |

脚本内可通过 `skills_runtime` 使用 LLM 与运行上下文，与 OpenClaw 文档中的用法兼容。

## 1. LLM：`llm` 与 `LLMClient`

```python
from skills_runtime import llm, LLMClient

# 函数式：单条或多轮消息
text = llm("用一句话总结：...")
text = llm([{"role": "user", "content": "Hello"}, ...], model="gpt-4")

# 类式：适合需要 .complete(prompt) 的 OpenClaw 脚本（如 PromptOptimizer(llm_client, ...)）
client = LLMClient()
text = client.complete("Your prompt")
```

## 2. 运行上下文：`context`

不通过命令行参数而从环境读取本次运行路径时可用：

```python
from skills_runtime import context

output_dir = context.get_output_dir()   # 产物输出目录
session_id = context.get_session_id()   # 会话 ID
uploaded = context.get_uploaded_file()  # 上传文件路径，无则为 None

# 或一次性获取
ctx = context.get_context()  # {"output_dir", "session_id", "uploaded_file"}
```

## 要求与本地调试

- 脚本须由 Skills Lab 在「执行技能工具」时启动，才会注入上述环境变量和 `PYTHONPATH`。
- 本地直接跑脚本时需手动设置，例如：
  - `export SKILLS_LAB_BASE_URL=http://localhost:3000`
  - `export SKILLS_LAB_OUTPUT_DIR=/tmp/out SKILLS_LAB_SESSION_ID=local`
  - `export PYTHONPATH=/path/to/skills/python`

## 依赖

仅使用 Python 标准库（`urllib.request`, `json`, `os`），无需安装第三方包。
