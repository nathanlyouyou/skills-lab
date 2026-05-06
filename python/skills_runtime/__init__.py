# Skills Lab Python runtime: helpers for OpenClaw-style skill scripts.
# When skill scripts are run by the Node backend, PYTHONPATH includes this package
# and SKILLS_LAB_BASE_URL / SKILLS_LAB_OUTPUT_DIR / etc. are set.

from .llm import llm, LLMClient
from . import context

__all__ = ["llm", "LLMClient", "context"]
