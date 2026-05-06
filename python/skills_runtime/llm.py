"""
LLM helper for skill scripts. Calls back to the Skills Lab Node server's
/api/runtime/llm so that Python code can use the same LLM config as the UI.
Set SKILLS_LAB_BASE_URL in the environment (e.g. http://localhost:3000).
"""

import os
import json
import urllib.request
import urllib.error
from typing import Union, List, Dict, Any, Optional


def _get_base_url() -> str:
    url = os.environ.get("SKILLS_LAB_BASE_URL", "").rstrip("/")
    if not url:
        raise RuntimeError(
            "SKILLS_LAB_BASE_URL is not set. Skill scripts that call llm() must be run "
            "by the Skills Lab server so it can inject the runtime URL."
        )
    return url


def _complete(messages: List[Dict[str, str]], model: Optional[str] = None, **kwargs: Any) -> str:
    base = _get_base_url()
    payload = {"messages": messages}
    if model is not None:
        payload["model"] = model
    if "temperature" in kwargs:
        payload["temperature"] = kwargs["temperature"]
    if "max_tokens" in kwargs:
        payload["max_tokens"] = kwargs["max_tokens"]

    req = urllib.request.Request(
        f"{base}/api/runtime/llm",
        data=json.dumps(payload).encode("utf-8"),
        headers={"Content-Type": "application/json"},
        method="POST",
    )
    try:
        with urllib.request.urlopen(req, timeout=120) as resp:
            data = json.loads(resp.read().decode("utf-8"))
    except urllib.error.HTTPError as e:
        body = e.read().decode("utf-8") if e.fp else ""
        raise RuntimeError(f"LLM runtime request failed: {e.code} {e.reason} - {body[:500]}")
    except urllib.error.URLError as e:
        raise RuntimeError(f"LLM runtime request failed: {e.reason}")

    content = data.get("content")
    if content is None:
        raise RuntimeError(f"LLM runtime returned no content: {data}")
    return content


def llm(
    prompt_or_messages: Union[str, List[Dict[str, str]]],
    model: Optional[str] = None,
    **kwargs: Any,
) -> str:
    """
    Call the Skills Lab LLM. Compatible with OpenClaw SKILL.md examples that use llm(...).

    - If prompt_or_messages is a string, it is sent as a single user message.
    - If it is a list of dicts with "role" and "content", they are sent as-is.

    Example:
        from skills_runtime import llm
        out = llm("Summarize: ...")
        out = llm([{"role": "user", "content": "Hello"}], model="gpt-4")
    """
    if isinstance(prompt_or_messages, str):
        messages = [{"role": "user", "content": prompt_or_messages}]
    elif isinstance(prompt_or_messages, list):
        messages = [
            {"role": m.get("role", "user"), "content": m.get("content", "")}
            for m in prompt_or_messages
        ]
    else:
        raise TypeError("prompt_or_messages must be str or list of {role, content} dicts")
    return _complete(messages, model=model, **kwargs)


class LLMClient:
    """
    与 OpenClaw 脚本中「接收 llm_client 且调用 .complete(prompt)」的用法兼容。
    例如: client = LLMClient(); client.complete("Your prompt")
    """

    def complete(self, prompt: str, **kwargs: Any) -> str:
        """单次补全，返回模型回复文本。"""
        return llm(prompt, **kwargs)
