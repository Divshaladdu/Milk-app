import os
from typing import Optional
import json
import re

import requests

LLM_API_URL = os.getenv("LLM_API_URL", "https://api.openai.com/v1/chat/completions")
LLM_API_KEY = os.getenv("LLM_API_KEY", "").strip()
LLM_MODEL = os.getenv("LLM_MODEL", "gpt-4o-mini")
LLM_TIMEOUT_SECONDS = int(os.getenv("LLM_TIMEOUT_SECONDS", "20"))


SYSTEM_PROMPT = (
    "You are Milk App Assistant. "
    "Answer briefly and clearly. "
    "Use provided app facts and knowledge context when available. "
    "Do not invent order, billing, or subscription values. "
    "If app-specific information is missing, say that clearly and then provide a helpful general answer. "
    "If the question needs account verification or manual correction, ask the user to contact support."
)


def _build_context_message(app_context: str, rag_context: str) -> str:
    sections: list[str] = []
    if app_context.strip():
        sections.append(f"App facts:\n{app_context.strip()}")
    if rag_context.strip():
        sections.append(f"Knowledge snippets:\n{rag_context.strip()}")
    if not sections:
        sections.append("No app facts or knowledge snippets were retrieved for this question.")
    return "\n\n".join(sections)


def generate_llm_reply(
    user_message: str,
    user_role: str,
    app_context: str = "",
    rag_context: str = "",
) -> Optional[str]:
    if not LLM_API_KEY:
        return None

    context_message = _build_context_message(app_context, rag_context)

    payload = {
        "model": LLM_MODEL,
        "temperature": 0.2,
        "messages": [
            {"role": "system", "content": SYSTEM_PROMPT},
            {
                "role": "system",
                "content": context_message,
            },
            {
                "role": "user",
                "content": (
                    f"Role: {user_role or 'customer'}\n"
                    f"Question: {user_message.strip()}"
                ),
            },
        ],
    }
    headers = {
        "Authorization": f"Bearer {LLM_API_KEY}",
        "Content-Type": "application/json",
    }

    try:
        response = requests.post(
            LLM_API_URL,
            json=payload,
            headers=headers,
            timeout=LLM_TIMEOUT_SECONDS,
        )
        if response.status_code != 200:
            return None

        data = response.json()
        choices = data.get("choices") or []
        if not choices:
            return None

        message = choices[0].get("message") or {}
        content = (message.get("content") or "").strip()
        return content or None
    except Exception:
        return None


def extract_order_draft_from_message(user_message: str) -> Optional[dict[str, object]]:
    if not LLM_API_KEY:
        return None

    payload = {
        "model": LLM_MODEL,
        "temperature": 0,
        "messages": [
            {
                "role": "system",
                "content": (
                    "Extract milk order fields from the user's message. "
                    "Return strict JSON only with keys: milk_type, quantity_liters, delivery_date, "
                    "delivery_slot, delivery_address, notes. "
                    "Allowed milk_type values: Cow Milk, Buffalo Milk, Low Fat Milk, Toned Milk. "
                    "Allowed delivery_slot values: Morning, Evening. "
                    "delivery_date must be ISO format YYYY-MM-DD or null. "
                    "Use null for missing fields. Do not include extra keys."
                ),
            },
            {
                "role": "user",
                "content": user_message.strip(),
            },
        ],
    }
    headers = {
        "Authorization": f"Bearer {LLM_API_KEY}",
        "Content-Type": "application/json",
    }

    try:
        response = requests.post(
            LLM_API_URL,
            json=payload,
            headers=headers,
            timeout=LLM_TIMEOUT_SECONDS,
        )
        if response.status_code != 200:
            return None

        data = response.json()
        choices = data.get("choices") or []
        if not choices:
            return None

        message = choices[0].get("message") or {}
        content = (message.get("content") or "").strip()
        if not content:
            return None

        match = re.search(r"\{.*\}", content, re.DOTALL)
        json_text = match.group(0) if match else content
        parsed = json.loads(json_text)
        return parsed if isinstance(parsed, dict) else None
    except Exception:
        return None
