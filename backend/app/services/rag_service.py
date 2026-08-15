import json
import os
import re
from dataclasses import dataclass
from functools import lru_cache


@dataclass(frozen=True)
class RagChunk:
    source: str
    text: str
    tags: tuple[str, ...] = ()
    roles: tuple[str, ...] = ("admin", "customer")


DEFAULT_KNOWLEDGE_BASE: tuple[RagChunk, ...] = (
    RagChunk(
        source="faq:delivery-window",
        text=(
            "Daily milk deliveries are usually scheduled in the early morning. "
            "If delivery is delayed, users should first check today's order status in My Orders."
        ),
        tags=("delivery", "order", "delay"),
    ),
    RagChunk(
        source="faq:order-management",
        text=(
            "Users can place, view, and cancel upcoming orders from My Orders. "
            "Delivered orders cannot be cancelled."
        ),
        tags=("order", "cancel", "status"),
    ),
    RagChunk(
        source="faq:subscription",
        text=(
            "Subscriptions support quantity, milk type, and frequency settings. "
            "Pause and resume options can be managed from My Subscriptions when available."
        ),
        tags=("subscription", "plan", "pause", "resume"),
    ),
    RagChunk(
        source="faq:billing",
        text=(
            "Monthly bills summarize delivered quantities and payments. "
            "Users can view paid and pending amounts in the Billing section."
        ),
        tags=("bill", "billing", "payment", "invoice"),
    ),
    RagChunk(
        source="faq:account",
        text=(
            "Profile details such as full name and contact can be updated in My Profile. "
            "Users should keep contact information current for delivery communication."
        ),
        tags=("profile", "account", "contact"),
    ),
    RagChunk(
        source="ops:admin-billing",
        text=(
            "Admins can review customer monthly bills, payment status, and delivery totals "
            "from the Admin Billing screen."
        ),
        tags=("admin", "billing"),
        roles=("admin",),
    ),
    RagChunk(
        source="ops:admin-orders",
        text=(
            "Admins can monitor and update orders across customers using Admin Orders, "
            "including status transitions."
        ),
        tags=("admin", "orders", "status"),
        roles=("admin",),
    ),
    RagChunk(
        source="support:handoff",
        text=(
            "If a question requires manual verification, payment dispute handling, or account corrections, "
            "the assistant should direct users to app support."
        ),
        tags=("support", "help", "dispute"),
    ),
)


def _tokenize(value: str) -> set[str]:
    return set(re.findall(r"[a-z0-9]+", value.lower()))


def _from_json_file(path: str) -> tuple[RagChunk, ...]:
    with open(path, "r", encoding="utf-8") as file_obj:
        payload = json.load(file_obj)

    chunks: list[RagChunk] = []
    for row in payload:
        source = str(row.get("source") or "knowledge:custom")
        text = str(row.get("text") or "").strip()
        if not text:
            continue
        tags = tuple(str(tag).strip().lower() for tag in row.get("tags", []) if str(tag).strip())
        roles = tuple(str(role).strip().lower() for role in row.get("roles", ["admin", "customer"]) if str(role).strip())
        if not roles:
            roles = ("admin", "customer")
        chunks.append(RagChunk(source=source, text=text, tags=tags, roles=roles))
    return tuple(chunks) or DEFAULT_KNOWLEDGE_BASE


@lru_cache(maxsize=1)
def get_knowledge_base() -> tuple[RagChunk, ...]:
    kb_path = os.getenv("RAG_KB_PATH", "").strip()
    if not kb_path:
        default_path = os.path.abspath(
            os.path.join(os.path.dirname(__file__), "..", "knowledge", "rag_kb.json")
        )
        if os.path.exists(default_path):
            kb_path = default_path

    if kb_path:
        try:
            return _from_json_file(kb_path)
        except Exception:
            return DEFAULT_KNOWLEDGE_BASE
    return DEFAULT_KNOWLEDGE_BASE


def retrieve_relevant_chunks(question: str, user_role: str, top_k: int = 3) -> list[RagChunk]:
    query_tokens = _tokenize(question)
    if not query_tokens:
        return []

    role_key = (user_role or "customer").strip().lower()
    scored: list[tuple[float, RagChunk]] = []

    for chunk in get_knowledge_base():
        if role_key not in chunk.roles:
            continue

        content_tokens = _tokenize(chunk.text)
        overlap = len(query_tokens.intersection(content_tokens))
        if overlap == 0:
            continue

        tag_bonus = 0.0
        if chunk.tags:
            tag_hits = len(query_tokens.intersection(set(chunk.tags)))
            tag_bonus = tag_hits * 0.5

        score = float(overlap) + tag_bonus
        scored.append((score, chunk))

    scored.sort(key=lambda item: item[0], reverse=True)
    return [item[1] for item in scored[: max(top_k, 1)]]


def format_rag_context(chunks: list[RagChunk]) -> str:
    if not chunks:
        return ""

    lines = []
    for chunk in chunks:
        lines.append(f"- [{chunk.source}] {chunk.text}")
    return "\n".join(lines)
