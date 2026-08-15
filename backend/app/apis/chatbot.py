from calendar import month_name
from datetime import date
import re

from fastapi import APIRouter, Depends
from pydantic import BaseModel, Field
from sqlalchemy.orm import Session

from app.config.db import get_db_connection
from app.models.billing_model import MonthlyBillModel
from app.models.order_model import CustomerOrderModel
from app.models.subscription_model import SubscriptionModel
from app.services.llm_service import generate_llm_reply
from app.services.rag_service import format_rag_context, retrieve_relevant_chunks
from app.utils.jwt import get_current_user

router = APIRouter(prefix="/chatbot", tags=["chatbot"])


class ChatMessageRequest(BaseModel):
    message: str = Field(min_length=1, max_length=500)


class ChatMessageResponse(BaseModel):
    intent: str
    reply: str
    suggestions: list[str] = []


def _normalize_message(message: str) -> str:
    return " ".join(message.lower().strip().split())


def _contains_term(text: str, term: str) -> bool:
    clean_term = term.strip().lower()
    if not clean_term:
        return False
    if " " in clean_term:
        return clean_term in text
    return re.search(rf"\b{re.escape(clean_term)}\b", text) is not None


def _contains_any(text: str, terms: tuple[str, ...]) -> bool:
    return any(_contains_term(text, term) for term in terms)


def _is_greeting(text: str) -> bool:
    return _contains_any(text, ("hi", "hello", "hey", "good morning", "good evening"))


def _is_app_overview_query(text: str) -> bool:
    return _contains_any(
        text,
        (
            "what is this app",
            "what this app",
            "what can this app do",
            "how this app works",
            "app useful",
            "app use",
            "about this app",
        ),
    )


def _is_order_related(text: str) -> bool:
    # Include common misspellings.
    return _contains_any(text, ("order", "orders", "ordes", "orde", "oder", "delivery"))


def _wants_order_count(text: str) -> bool:
    return _contains_any(text, ("how many", "count", "total", "number of"))


def _wants_order_updates(text: str) -> bool:
    return _contains_any(
        text,
        (
            "update",
            "updates",
            "latest order",
            "recent order",
            "order history",
            "order update",
            "order related update",
        ),
    )


def _wants_order_cancel(text: str) -> bool:
    return _contains_any(text, ("cancel my order", "cancel order", "cancel", "stop order"))


def _extract_order_id(text: str) -> int | None:
    match = re.search(r"\b(\d+)\b", text)
    if not match:
        return None
    return int(match.group(1))


def _next_order_summary(db: Session, user_id: int) -> str:
    today = date.today()
    order = (
        db.query(CustomerOrderModel)
        .filter(CustomerOrderModel.user_id == user_id)
        .filter(CustomerOrderModel.delivery_date >= today)
        .filter(CustomerOrderModel.status != "cancelled")
        .order_by(CustomerOrderModel.delivery_date.asc())
        .first()
    )
    if not order:
        return "No upcoming order found. You can place one from My Orders."

    order_label = order.order_no or f"#{order.id}"
    return (
        f"Your next order is {order_label} on {order.delivery_date.isoformat()} "
        f"for {float(order.quantity_liters):.2f}L {order.milk_type} "
        f"({order.status}, payment: {order.payment_status})."
    )


def _order_count_summary(db: Session, user_id: int) -> str:
    total_orders = db.query(CustomerOrderModel).filter(CustomerOrderModel.user_id == user_id).count()
    active_orders = (
        db.query(CustomerOrderModel)
        .filter(CustomerOrderModel.user_id == user_id)
        .filter(CustomerOrderModel.status != "cancelled")
        .count()
    )
    delivered_orders = (
        db.query(CustomerOrderModel)
        .filter(CustomerOrderModel.user_id == user_id)
        .filter(CustomerOrderModel.status == "delivered")
        .count()
    )
    return (
        f"You have {total_orders} total orders. "
        f"Active: {active_orders}, delivered: {delivered_orders}."
    )


def _order_updates_summary(db: Session, user_id: int) -> str:
    latest_orders = (
        db.query(CustomerOrderModel)
        .filter(CustomerOrderModel.user_id == user_id)
        .order_by(CustomerOrderModel.delivery_date.desc())
        .limit(3)
        .all()
    )
    if not latest_orders:
        return "No orders found yet. You can place one from My Orders."

    lines = ["Recent order updates:"]
    for order in latest_orders:
        order_label = order.order_no or f"#{order.id}"
        lines.append(
            f"- {order_label}: {order.status} on {order.delivery_date.isoformat()} "
            f"({float(order.quantity_liters):.2f}L {order.milk_type})"
        )
    return "\n".join(lines)


def _cancel_order_by_id(db: Session, user_id: int, order_id: int) -> str:
    order = (
        db.query(CustomerOrderModel)
        .filter(CustomerOrderModel.id == order_id)
        .filter(CustomerOrderModel.user_id == user_id)
        .first()
    )
    if not order:
        return f"Order {order_id} not found for your account."

    order_label = order.order_no or f"#{order.id}"
    if order.status == "delivered":
        return f"Order {order_label} is already delivered and cannot be cancelled."
    if order.status == "cancelled":
        return f"Order {order_label} is already cancelled."

    order.status = "cancelled"
    db.commit()
    db.refresh(order)
    return f"Order {order_label} has been cancelled successfully."


def _handle_order_intent(text: str, db: Session, user_id: int) -> ChatMessageResponse | None:
    is_order = _is_order_related(text)
    if not is_order:
        return None

    if _wants_order_cancel(text):
        order_id = _extract_order_id(text)
        if order_id is None:
            return ChatMessageResponse(
                intent="cancel_order_help",
                reply="Please share the order id to cancel. Example: cancel order 123",
                suggestions=["my recent order updates", "order status", "how many orders i have"],
            )
        return ChatMessageResponse(
            intent="cancel_order",
            reply=_cancel_order_by_id(db, user_id, order_id),
            suggestions=["my recent order updates", "order status", "latest bill"],
        )

    if _wants_order_count(text):
        return ChatMessageResponse(
            intent="order_count",
            reply=_order_count_summary(db, user_id),
            suggestions=["order status", "my recent order updates", "latest bill"],
        )

    if _wants_order_updates(text):
        return ChatMessageResponse(
            intent="order_updates",
            reply=_order_updates_summary(db, user_id),
            suggestions=["how many orders i have", "cancel order 123", "latest bill"],
        )

    return ChatMessageResponse(
        intent="order_status",
        reply=_next_order_summary(db, user_id),
        suggestions=["how many orders i have", "my recent order updates", "latest bill"],
    )


def _subscription_summary(db: Session, user_id: int) -> str:
    sub = (
        db.query(SubscriptionModel)
        .filter(SubscriptionModel.user_id == user_id)
        .filter(SubscriptionModel.is_active.is_(True))
        .order_by(SubscriptionModel.created_at.desc())
        .first()
    )
    if not sub:
        return "No active subscription found. You can create one from My Subscriptions."

    pause_suffix = ""
    if sub.paused_until:
        pause_suffix = f" It is paused until {sub.paused_until.isoformat()}."
    return (
        f"Active subscription: {float(sub.quantity_liters):.2f}L {sub.milk_type}, "
        f"frequency {sub.frequency}, start {sub.start_date.isoformat()}.{pause_suffix}"
    )


def _bill_summary(db: Session, user_id: int) -> str:
    bill = (
        db.query(MonthlyBillModel)
        .filter(MonthlyBillModel.user_id == user_id)
        .order_by(MonthlyBillModel.year.desc(), MonthlyBillModel.month.desc())
        .first()
    )
    if not bill:
        return "No monthly bill found yet."

    month_label = month_name[bill.month]
    pending = float(bill.total_amount) - float(bill.paid_amount)
    return (
        f"Latest bill: {month_label} {bill.year}, amount INR {float(bill.total_amount):.2f}, "
        f"paid INR {float(bill.paid_amount):.2f}, pending INR {pending:.2f} ({bill.payment_status})."
    )


def _build_app_context(text: str, db: Session, user_id: int) -> str:
    context_lines: list[str] = []

    if _contains_any(text, ("order", "orders", "delivery")):
        context_lines.append(_next_order_summary(db, user_id))
    if _contains_any(text, ("subscription", "plan", "milk plan", "active_days")):
        context_lines.append(_subscription_summary(db, user_id))
    if _contains_any(text, ("bill", "billing", "invoice", "payment", "amount due")):
        context_lines.append(_bill_summary(db, user_id))

    return "\n".join(f"- {line}" for line in context_lines if line)


@router.post("/message", response_model=ChatMessageResponse)
def process_chat_message(
    request: ChatMessageRequest,
    identity: tuple[int, str] = Depends(get_current_user),
    db: Session = Depends(get_db_connection),
):
    user_id, role = identity
    text = _normalize_message(request.message)

    if _is_app_overview_query(text):
        return ChatMessageResponse(
            intent="app_overview",
            reply=(
                "Milk App helps manage daily milk service end-to-end. "
                "You can place and track orders, manage subscriptions, check delivery updates, "
                "and review monthly billing and payment status."
            ),
            suggestions=["order status", "how many orders i have", "latest bill"],
        )

    if _is_greeting(text):
        return ChatMessageResponse(
            intent="greeting",
            reply="Hi! Ask me about order status, order count, order updates, or cancel order.",
            suggestions=["how many orders i have", "my recent order updates", "order status"],
        )
        
    order_response = _handle_order_intent(text, db, user_id)
    if order_response is not None:
        return order_response

    if _contains_any(text, ("subscription", "plan", "milk plan", "active_days")):
        return ChatMessageResponse(
            intent="subscription_status",
            reply=_subscription_summary(db, user_id),
            suggestions=["order status", "latest bill", "help"],
        )

    if _contains_any(text, ("bill", "invoice", "payment", "amount due")):
        return ChatMessageResponse(
            intent="billing_status",
            reply=_bill_summary(db, user_id),
            suggestions=["order status", "how many orders i have", "help"],
        )

    rag_chunks = retrieve_relevant_chunks(request.message, role, top_k=3)
    rag_context = format_rag_context(rag_chunks)
    app_context = _build_app_context(text, db, user_id)

    llm_reply = generate_llm_reply(
        request.message,
        role,
        app_context=app_context,
        rag_context=rag_context,
    )
    if llm_reply:
        return ChatMessageResponse(
            intent="rag_llm" if rag_chunks else "llm_fallback",
            reply=llm_reply,
            suggestions=["order status", "how many orders i have", "my recent order updates"],
        )

    return ChatMessageResponse(
        intent="fallback",
        reply=(
            "I can help with order status, order count, order updates, and order cancellation. "
            "Try: 'how many orders i have', 'my recent order updates', or 'cancel order 123'."
        ),
        suggestions=["how many orders i have", "my recent order updates", "cancel order 123"],
    )