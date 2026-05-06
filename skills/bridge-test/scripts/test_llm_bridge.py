#!/usr/bin/env python3
"""
桥接测试：在 Python 脚本内通过 skills_runtime.llm() 调用 Node 后端的 LLM。
用于验证 PYTHONPATH、SKILLS_LAB_BASE_URL 注入及 /api/runtime/llm 回调是否正常。
"""
import os
import sys

# 若通过 Lab 启动，PYTHONPATH 已包含 python/，可直接 import
try:
    from skills_runtime import llm, context
except ImportError:
    print("SKILLS_RUNTIME_IMPORT_ERROR: Run this script via Skills Lab so PYTHONPATH includes skills_runtime.", file=sys.stderr)
    sys.exit(1)

def main():
    output_dir = context.get_output_dir()
    session_id = context.get_session_id()
    print(f"[bridge-test] session_id={session_id} output_dir={output_dir}")

    prompt = "Reply with exactly: Bridge OK"
    print(f"[bridge-test] Calling llm({prompt!r}) ...")
    result = llm(prompt)
    print(f"[bridge-test] LLM replied: {result!r}")

    out_file = os.path.join(output_dir, "bridge_result.txt")
    with open(out_file, "w", encoding="utf-8") as f:
        f.write(result)
    print(f"[bridge-test] Wrote result to {out_file}")

if __name__ == "__main__":
    main()
