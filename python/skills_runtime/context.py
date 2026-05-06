"""
运行时上下文：读取 Node 执行脚本时注入的环境变量。
脚本可通过 argv 或本模块获取 output_dir / session_id / 上传文件路径。
"""

import os
from typing import Optional


def get_output_dir() -> str:
    """本次会话的产物输出目录（由 Lab 创建并传入）。"""
    v = os.environ.get("SKILLS_LAB_OUTPUT_DIR", "")
    if not v:
        raise RuntimeError(
            "SKILLS_LAB_OUTPUT_DIR is not set. Run the script via Skills Lab so it can inject the context."
        )
    return v


def get_session_id() -> str:
    """当前会话 ID。"""
    v = os.environ.get("SKILLS_LAB_SESSION_ID", "")
    if not v:
        raise RuntimeError(
            "SKILLS_LAB_SESSION_ID is not set. Run the script via Skills Lab so it can inject the context."
        )
    return v


def get_uploaded_file() -> Optional[str]:
    """本次上传的主文件路径（若有）。未上传或未注入时为 None。"""
    return os.environ.get("SKILLS_LAB_UPLOADED_FILE") or None


def get_context() -> dict:
    """
    返回当前运行上下文字典：output_dir, session_id, uploaded_file（可能为 None）。
    """
    return {
        "output_dir": get_output_dir(),
        "session_id": get_session_id(),
        "uploaded_file": get_uploaded_file(),
    }
