from datetime import date, datetime
from io import BytesIO
import os

from fastapi import APIRouter, Depends, Header, HTTPException, Query, Request
from fastapi.responses import Response
import razorpay
from reportlab.lib import colors
from reportlab.lib.pagesizes import A4
from reportlab.lib.units import mm
from reportlab.lib.styles import ParagraphStyle, getSampleStyleSheet
from reportlab.platypus import Paragraph, SimpleDocTemplate, Spacer, Table, TableStyle
from sqlalchemy.orm import Session

from app.utils.jwt import get_current_user
from app.config.db import get_db_connection
from app.models.milk_rate_model import MilkRateModel
from app.models.order_model import (
    CustomerOrderCreate,
    CustomerOrderInvoiceResponse,
    PaymentModel,
    CustomerOrderPaymentRequest,
    CustomerOrderModel,
    CustomerOrderResponse,
    CustomerOrderUpdate,
    RazorpayCreateOrderRequest,
    RazorpayCreateOrderResponse,
    RazorpayVerifyPaymentRequest,
)
from app.models.user_model import UserModel
from app.services.order_service import create_order_record, get_milk_rate

router = APIRouter(prefix="", tags=["orders"])



def authorize_user_scope(request_user_id: int, request_role: str, target_user_id: int) -> None:
    if request_role == "admin":
        return
    if request_user_id != target_user_id:
        raise HTTPException(status_code=403, detail="Forbidden for this user")


def apply_order_filters(base_query, status: str | None, search: str | None, from_date: date | None, to_date: date | None):
    query = base_query
    if status:
        query = query.filter(CustomerOrderModel.status == status)
    if search:
        term = f"%{search.strip()}%"
        query = query.filter(
            CustomerOrderModel.milk_type.ilike(term)
            | CustomerOrderModel.delivery_slot.ilike(term)
            | CustomerOrderModel.payment_status.ilike(term)
            | CustomerOrderModel.invoice_number.ilike(term)
        )
    if from_date:
        query = query.filter(CustomerOrderModel.delivery_date >= from_date)
    if to_date:
        query = query.filter(CustomerOrderModel.delivery_date <= to_date)
    return query


def get_razorpay_client() -> tuple[razorpay.Client, str]:
    key_id = os.getenv("RAZORPAY_KEY_ID", "").strip()
    key_secret = os.getenv("RAZORPAY_KEY_SECRET", "").strip()
    missing: list[str] = []
    if not key_id:
        missing.append("RAZORPAY_KEY_ID")
    if not key_secret:
        missing.append("RAZORPAY_KEY_SECRET")
    if missing:
        raise HTTPException(
            status_code=500,
            detail=f"Razorpay is not configured. Missing: {', '.join(missing)}",
        )
    return razorpay.Client(auth=(key_id, key_secret)), key_id


def update_payment_summary(order: CustomerOrderModel) -> None:
    if float(order.paid_amount) <= 0:
        order.payment_status = "unpaid"
    elif float(order.paid_amount) < float(order.total_amount):
        order.payment_status = "partial"
    else:
        order.payment_status = "paid"
        if not order.invoice_number:
            order.invoice_number = f"INV-{order.id}-{datetime.now().strftime('%Y%m%d%H%M%S')}"
        # Promote to confirmed once fully paid (don't override delivered/cancelled)
        if order.status == "placed":
            order.status = "confirmed"


def get_payment_entry(
    db: Session,
    order_id: int,
    provider_order_id: str | None,
    provider_payment_id: str | None,
) -> PaymentModel | None:
    if provider_payment_id:
        existing_by_payment = (
            db.query(PaymentModel)
            .filter(PaymentModel.provider == "razorpay")
            .filter(PaymentModel.provider_payment_id == provider_payment_id)
            .first()
        )
        if existing_by_payment:
            return existing_by_payment

    if provider_order_id:
        return (
            db.query(PaymentModel)
            .filter(PaymentModel.provider == "razorpay")
            .filter(PaymentModel.order_id == order_id)
            .filter(PaymentModel.provider_order_id == provider_order_id)
            .order_by(PaymentModel.id.desc())
            .first()
        )

    return None


def build_simple_invoice_pdf(order: CustomerOrderModel, customer_name: str) -> bytes:
    invoice_number = order.invoice_number or f"INV-{order.id}"
    order_number = order.order_no or f"ORD{int(order.id):05d}"
    delivery_date = order.delivery_date.strftime("%Y-%m-%d") if order.delivery_date else "-"
    created_at = order.created_at.strftime("%Y-%m-%d %H:%M:%S") if order.created_at else "-"
    total_amount = float(order.total_amount)
    paid_amount = float(order.paid_amount)
    balance_amount = total_amount - paid_amount
    buffer = BytesIO()
    doc = SimpleDocTemplate(
        buffer,
        pagesize=A4,
        leftMargin=16 * mm,
        rightMargin=16 * mm,
        topMargin=14 * mm,
        bottomMargin=14 * mm,
        title=f"Invoice {invoice_number}",
    )

    styles = getSampleStyleSheet()
    title_style = ParagraphStyle(
        name="InvoiceTitle",
        parent=styles["Heading1"],
        fontName="Helvetica-Bold",
        fontSize=20,
        textColor=colors.HexColor("#134e3a"),
        spaceAfter=4,
    )
    label_style = ParagraphStyle(
        name="Label",
        parent=styles["BodyText"],
        fontName="Helvetica-Bold",
        fontSize=9,
        textColor=colors.HexColor("#4a6257"),
    )
    value_style = ParagraphStyle(
        name="Value",
        parent=styles["BodyText"],
        fontName="Helvetica",
        fontSize=10,
        textColor=colors.HexColor("#12231c"),
    )
    story = []

    header = Table(
        [
            [
                Paragraph("Milk App", title_style),
                Paragraph("<b>TAX INVOICE</b>", ParagraphStyle(name="Tax", parent=value_style, alignment=2)),
            ],
            [
                Paragraph("Fresh milk delivery billing", ParagraphStyle(name="Tag", parent=value_style, textColor=colors.HexColor("#5a7668"))),
                Paragraph(
                    f"Invoice #: <b>{invoice_number}</b><br/>Order #: <b>{order_number}</b>",
                    ParagraphStyle(name="InvNo", parent=value_style, alignment=2),
                ),
            ],
        ],
        colWidths=[110 * mm, 68 * mm],
    )
    header.setStyle(
        TableStyle(
            [
                ("BACKGROUND", (0, 0), (-1, -1), colors.HexColor("#eef7f2")),
                ("BOX", (0, 0), (-1, -1), 0.8, colors.HexColor("#c6ded2")),
                ("INNERGRID", (0, 0), (-1, -1), 0.3, colors.HexColor("#d6e6de")),
                ("LEFTPADDING", (0, 0), (-1, -1), 8),
                ("RIGHTPADDING", (0, 0), (-1, -1), 8),
                ("TOPPADDING", (0, 0), (-1, -1), 8),
                ("BOTTOMPADDING", (0, 0), (-1, -1), 8),
            ]
        )
    )
    story.append(header)
    story.append(Spacer(1, 7 * mm))

    summary = Table(
        [
            [Paragraph("Billed To", label_style), Paragraph("Invoice Meta", label_style)],
            [
                Paragraph(
                    f"Customer Name: <b>{customer_name}</b><br/>Customer ID: <b>{order.user_id}</b><br/>Order #: <b>{order_number}</b>",
                    value_style,
                ),
                Paragraph(
                    f"Invoice Date: <b>{created_at}</b><br/>Delivery Date: <b>{delivery_date}</b><br/>Status: <b>{order.status.upper()}</b>",
                    value_style,
                ),
            ],
        ],
        colWidths=[89 * mm, 89 * mm],
    )
    summary.setStyle(
        TableStyle(
            [
                ("BACKGROUND", (0, 0), (-1, 0), colors.HexColor("#f7fbf9")),
                ("BOX", (0, 0), (-1, -1), 0.7, colors.HexColor("#d6e5de")),
                ("INNERGRID", (0, 0), (-1, -1), 0.3, colors.HexColor("#e1ece7")),
                ("LEFTPADDING", (0, 0), (-1, -1), 7),
                ("RIGHTPADDING", (0, 0), (-1, -1), 7),
                ("TOPPADDING", (0, 0), (-1, -1), 6),
                ("BOTTOMPADDING", (0, 0), (-1, -1), 6),
            ]
        )
    )
    story.append(summary)
    story.append(Spacer(1, 7 * mm))

    invoice_rows = [
        ["Description", "Qty", "Rate", "Amount"],
        [
            f"{order.milk_type} - Daily Milk Supply",
            f"{float(order.quantity_liters):.2f} L",
            f"INR {round(float(order.total_amount) / float(order.quantity_liters), 2):.2f}",
            f"INR {total_amount:.2f}",
        ],
    ]
    bill_table = Table(invoice_rows, colWidths=[102 * mm, 24 * mm, 24 * mm, 28 * mm])
    bill_table.setStyle(
        TableStyle(
            [
                ("BACKGROUND", (0, 0), (-1, 0), colors.HexColor("#1d5d45")),
                ("TEXTCOLOR", (0, 0), (-1, 0), colors.white),
                ("FONTNAME", (0, 0), (-1, 0), "Helvetica-Bold"),
                ("FONTSIZE", (0, 0), (-1, 0), 9),
                ("ALIGN", (1, 0), (-1, -1), "CENTER"),
                ("ALIGN", (-1, 1), (-1, -1), "RIGHT"),
                ("FONTNAME", (0, 1), (-1, -1), "Helvetica"),
                ("FONTSIZE", (0, 1), (-1, -1), 9.5),
                ("BACKGROUND", (0, 1), (-1, -1), colors.HexColor("#f8fcfa")),
                ("GRID", (0, 0), (-1, -1), 0.6, colors.HexColor("#ccdcd4")),
                ("LEFTPADDING", (0, 0), (-1, -1), 7),
                ("RIGHTPADDING", (0, 0), (-1, -1), 7),
                ("TOPPADDING", (0, 0), (-1, -1), 7),
                ("BOTTOMPADDING", (0, 0), (-1, -1), 7),
            ]
        )
    )
    story.append(bill_table)
    story.append(Spacer(1, 6 * mm))

    totals = Table(
        [
            ["Subtotal", f"INR {total_amount:.2f}"],
            ["Paid", f"INR {paid_amount:.2f}"],
            ["Balance", f"INR {balance_amount:.2f}"],
            ["Payment Method", (order.payment_method or "-").upper()],
            ["Payment Status", order.payment_status.upper()],
        ],
        colWidths=[55 * mm, 45 * mm],
        hAlign="RIGHT",
    )
    totals.setStyle(
        TableStyle(
            [
                ("BACKGROUND", (0, 0), (-1, -1), colors.HexColor("#f7fbf9")),
                ("BOX", (0, 0), (-1, -1), 0.8, colors.HexColor("#cfe1d8")),
                ("INNERGRID", (0, 0), (-1, -1), 0.4, colors.HexColor("#deebe5")),
                ("FONTNAME", (0, 0), (0, -1), "Helvetica-Bold"),
                ("FONTNAME", (1, 0), (1, -1), "Helvetica"),
                ("ALIGN", (1, 0), (1, -1), "RIGHT"),
                ("FONTSIZE", (0, 0), (-1, -1), 9.5),
                ("LEFTPADDING", (0, 0), (-1, -1), 7),
                ("RIGHTPADDING", (0, 0), (-1, -1), 7),
                ("TOPPADDING", (0, 0), (-1, -1), 6),
                ("BOTTOMPADDING", (0, 0), (-1, -1), 6),
            ]
        )
    )
    story.append(totals)
    story.append(Spacer(1, 8 * mm))

    note = Paragraph(
        "<i>This is a system-generated invoice and does not require a physical signature.</i>",
        ParagraphStyle(name="Foot", parent=value_style, fontSize=8.5, textColor=colors.HexColor("#667f73")),
    )
    story.append(note)

    doc.build(story)
    return buffer.getvalue()


@router.post("/orders", response_model=CustomerOrderResponse)
def create_customer_order(
    payload: CustomerOrderCreate,
    identity: tuple[int, str] = Depends(get_current_user),
    db: Session = Depends(get_db_connection),
):
    request_user_id, request_role = identity
    authorize_user_scope(request_user_id, request_role, payload.user_id)

    try:
        return create_order_record(db, payload)
    except ValueError as exc:
        db.rollback()
        raise HTTPException(status_code=404, detail=str(exc)) from exc
    except Exception as exc:
        db.rollback()
        raise HTTPException(status_code=500, detail="Failed to create order") from exc


@router.get("/orders/user/{user_id}", response_model=list[CustomerOrderResponse])
def get_customer_orders(
    user_id: int,
    status: str | None = Query(default=None),
    search: str | None = Query(default=None),
    from_date: date | None = Query(default=None),
    to_date: date | None = Query(default=None),
    identity: tuple[int, str] = Depends(get_current_user),
    db: Session = Depends(get_db_connection),
):
    request_user_id, request_role = identity
    authorize_user_scope(request_user_id, request_role, user_id)

    user = db.query(UserModel).filter(UserModel.id == user_id).first()
    if not user:
        raise HTTPException(status_code=404, detail="User not found")

    try:
        query = db.query(CustomerOrderModel).filter(CustomerOrderModel.user_id == user_id)
        query = apply_order_filters(query, status, search, from_date, to_date)
        return query.order_by(CustomerOrderModel.created_at.desc()).all()
    except Exception as exc:
        raise HTTPException(status_code=500, detail="Failed to fetch orders") from exc


@router.get("/orders", response_model=list[CustomerOrderResponse])
def get_all_orders(
    status: str | None = Query(default=None),
    search: str | None = Query(default=None),
    from_date: date | None = Query(default=None),
    to_date: date | None = Query(default=None),
    identity: tuple[int, str] = Depends(get_current_user),
    db: Session = Depends(get_db_connection),
):
    _, request_role = identity
    if request_role != "admin":
        raise HTTPException(status_code=403, detail="Admin access required")

    try:
        query = db.query(CustomerOrderModel)
        query = apply_order_filters(query, status, search, from_date, to_date)
        return query.order_by(CustomerOrderModel.created_at.desc()).all()
    except Exception as exc:
        raise HTTPException(status_code=500, detail="Failed to fetch orders") from exc


@router.put("/orders/{order_id}", response_model=CustomerOrderResponse)
def update_customer_order(
    order_id: int,
    payload: CustomerOrderUpdate,
    identity: tuple[int, str] = Depends(get_current_user),
    db: Session = Depends(get_db_connection),
):
    request_user_id, request_role = identity

    order = db.query(CustomerOrderModel).filter(CustomerOrderModel.id == order_id).first()
    if not order:
        raise HTTPException(status_code=404, detail="Order not found")

    authorize_user_scope(request_user_id, request_role, order.user_id)

    if request_role == "customer" and order.status == "delivered":
        raise HTTPException(status_code=400, detail="Delivered order cannot be modified")

    updates = payload.model_dump(exclude_unset=True)
    if not updates:
        raise HTTPException(status_code=400, detail="No fields provided for update")

    if request_role == "customer" and "status" in updates and updates["status"] != "cancelled":
        raise HTTPException(status_code=403, detail="Customer can only cancel order status")

    for field_name, field_value in updates.items():
        if isinstance(field_value, str):
            field_value = field_value.strip()
        if field_name in {"delivery_slot", "delivery_address", "notes"} and field_value == "":
            field_value = None
        setattr(order, field_name, field_value)

    if "quantity_liters" in updates:
        order.total_amount = round(float(order.quantity_liters) * get_milk_rate(db, order.milk_type), 2)
        order.paid_amount = min(float(order.paid_amount), float(order.total_amount))
        if float(order.paid_amount) <= 0:
            order.payment_status = "unpaid"
        elif float(order.paid_amount) < float(order.total_amount):
            order.payment_status = "partial"
        else:
            order.payment_status = "paid"
            if not order.invoice_number:
                order.invoice_number = f"INV-{order.id}-{datetime.now().strftime('%Y%m%d%H%M%S')}"
            if order.status == "placed":
                order.status = "confirmed"

    try:
        db.commit()
        db.refresh(order)
        return order
    except Exception as exc:
        db.rollback()
        raise HTTPException(status_code=500, detail="Failed to update order") from exc


@router.post("/orders/{order_id}/payment", response_model=CustomerOrderResponse)
def pay_for_order(
    order_id: int,
    payload: CustomerOrderPaymentRequest,
    identity: tuple[int, str] = Depends(get_current_user),
    db: Session = Depends(get_db_connection),
):
    request_user_id, request_role = identity

    order = db.query(CustomerOrderModel).filter(CustomerOrderModel.id == order_id).first()
    if not order:
        raise HTTPException(status_code=404, detail="Order not found")

    authorize_user_scope(request_user_id, request_role, order.user_id)

    if order.status == "cancelled":
        raise HTTPException(status_code=400, detail="Cannot pay for cancelled order")

    remaining = float(order.total_amount) - float(order.paid_amount)
    amount = float(payload.amount)
    if amount > remaining:
        raise HTTPException(status_code=400, detail=f"Amount exceeds pending balance ({remaining:.2f})")

    order.paid_amount = round(float(order.paid_amount) + amount, 2)
    order.payment_method = payload.payment_method.strip()

    update_payment_summary(order)

    try:
        db.commit()
        db.refresh(order)
        return order
    except Exception as exc:
        db.rollback()
        raise HTTPException(status_code=500, detail="Failed to process payment") from exc


@router.post("/orders/{order_id}/razorpay/create-order", response_model=RazorpayCreateOrderResponse)
def create_razorpay_checkout_order(
    order_id: int,
    payload: RazorpayCreateOrderRequest,
    identity: tuple[int, str] = Depends(get_current_user),
    db: Session = Depends(get_db_connection),
):
    request_user_id, request_role = identity

    order = db.query(CustomerOrderModel).filter(CustomerOrderModel.id == order_id).first()
    if not order:
        raise HTTPException(status_code=404, detail="Order not found")

    authorize_user_scope(request_user_id, request_role, order.user_id)

    if order.status == "cancelled":
        raise HTTPException(status_code=400, detail="Cannot pay for cancelled order")

    remaining = round(float(order.total_amount) - float(order.paid_amount), 2)
    if remaining <= 0:
        raise HTTPException(status_code=400, detail="Order is already fully paid")

    amount = round(float(payload.amount) if payload.amount is not None else remaining, 2)
    if amount > remaining:
        raise HTTPException(status_code=400, detail=f"Amount exceeds pending balance ({remaining:.2f})")

    try:
        razorpay_client, key_id = get_razorpay_client()
        razorpay_order = razorpay_client.order.create(
            {
                "amount": int(round(amount * 100)),
                "currency": "INR",
                "receipt": f"milk-{order.id}-{int(datetime.now().timestamp())}",
                "notes": {
                    "local_order_id": str(order.id),
                    "local_user_id": str(order.user_id),
                },
            }
        )

        payment = PaymentModel(
            order_id=order.id,
            user_id=order.user_id,
            provider="razorpay",
            provider_order_id=str(razorpay_order.get("id") or ""),
            amount=amount,
            currency="INR",
            status="created",
            event_type="create_order",
            raw_payload=razorpay_order,
        )
        db.add(payment)
        db.commit()

        return RazorpayCreateOrderResponse(
            key_id=key_id,
            order_id=order.id,
            razorpay_order_id=str(razorpay_order["id"]),
            amount=amount,
            currency="INR",
        )
    except HTTPException:
        raise
    except Exception as exc:
        db.rollback()
        error_text = str(exc)
        if "Authentication failed" in error_text:
            raise HTTPException(
                status_code=500,
                detail="Razorpay authentication failed. Check RAZORPAY_KEY_ID and RAZORPAY_KEY_SECRET.",
            ) from exc
        raise HTTPException(status_code=500, detail=f"Failed to create Razorpay order: {error_text}") from exc


@router.post("/orders/{order_id}/razorpay/verify", response_model=CustomerOrderResponse)
def verify_razorpay_payment(
    order_id: int,
    payload: RazorpayVerifyPaymentRequest,
    identity: tuple[int, str] = Depends(get_current_user),
    db: Session = Depends(get_db_connection),
):
    request_user_id, request_role = identity

    order = db.query(CustomerOrderModel).filter(CustomerOrderModel.id == order_id).first()
    if not order:
        raise HTTPException(status_code=404, detail="Order not found")

    authorize_user_scope(request_user_id, request_role, order.user_id)

    if order.status == "cancelled":
        raise HTTPException(status_code=400, detail="Cannot pay for cancelled order")

    remaining = round(float(order.total_amount) - float(order.paid_amount), 2)
    amount = round(float(payload.amount), 2)
    if amount > remaining:
        raise HTTPException(status_code=400, detail=f"Amount exceeds pending balance ({remaining:.2f})")

    try:
        razorpay_client, _ = get_razorpay_client()
        razorpay_client.utility.verify_payment_signature(
            {
                "razorpay_order_id": payload.razorpay_order_id,
                "razorpay_payment_id": payload.razorpay_payment_id,
                "razorpay_signature": payload.razorpay_signature,
            }
        )
    except HTTPException:
        raise
    except Exception as exc:
        raise HTTPException(status_code=400, detail="Invalid Razorpay payment signature") from exc

    payment = get_payment_entry(
        db=db,
        order_id=order.id,
        provider_order_id=payload.razorpay_order_id,
        provider_payment_id=payload.razorpay_payment_id,
    )
    if not payment:
        payment = PaymentModel(
            order_id=order.id,
            user_id=order.user_id,
            provider="razorpay",
            amount=amount,
            currency="INR",
        )
        db.add(payment)

    payment.provider_order_id = payload.razorpay_order_id
    payment.provider_payment_id = payload.razorpay_payment_id
    payment.provider_signature = payload.razorpay_signature
    payment.status = "captured"
    payment.payment_method = "razorpay"
    payment.event_type = "verify_payment"
    payment.raw_payload = {
        "razorpay_order_id": payload.razorpay_order_id,
        "razorpay_payment_id": payload.razorpay_payment_id,
        "verified_at": datetime.now().isoformat(),
    }

    order.paid_amount = round(float(order.paid_amount) + amount, 2)
    order.payment_method = "Razorpay"

    update_payment_summary(order)

    try:
        db.commit()
        db.refresh(order)
        return order
    except Exception as exc:
        db.rollback()
        raise HTTPException(status_code=500, detail="Failed to verify payment") from exc


@router.get("/orders/{order_id}/invoice", response_model=CustomerOrderInvoiceResponse)
def get_order_invoice(
    order_id: int,
    identity: tuple[int, str] = Depends(get_current_user),
    db: Session = Depends(get_db_connection),
):
    request_user_id, request_role = identity

    order = db.query(CustomerOrderModel).filter(CustomerOrderModel.id == order_id).first()
    if not order:
        raise HTTPException(status_code=404, detail="Order not found")

    authorize_user_scope(request_user_id, request_role, order.user_id)

    if not order.invoice_number:
        order.invoice_number = f"INV-{order.id}-{datetime.now().strftime('%Y%m%d%H%M%S')}"
        db.commit()
        db.refresh(order)

    return CustomerOrderInvoiceResponse(
        order_id=order.id,
        order_no=order.order_no,
        invoice_number=order.invoice_number,
        user_id=order.user_id,
        milk_type=order.milk_type,
        quantity_liters=float(order.quantity_liters),
        delivery_date=order.delivery_date,
        total_amount=float(order.total_amount),
        paid_amount=float(order.paid_amount),
        balance_amount=round(float(order.total_amount) - float(order.paid_amount), 2),
        payment_status=order.payment_status,
        payment_method=order.payment_method,
        status=order.status,
        created_at=order.created_at,
    )


@router.get("/orders/{order_id}/invoice/download")
def download_order_invoice(
    order_id: int,
    identity: tuple[int, str] = Depends(get_current_user),
    db: Session = Depends(get_db_connection),
):
    request_user_id, request_role = identity

    order = db.query(CustomerOrderModel).filter(CustomerOrderModel.id == order_id).first()
    if not order:
        raise HTTPException(status_code=404, detail="Order not found")

    authorize_user_scope(request_user_id, request_role, order.user_id)

    if not order.invoice_number:
        order.invoice_number = f"INV-{order.id}-{datetime.now().strftime('%Y%m%d%H%M%S')}"
        db.commit()
        db.refresh(order)

    if not order.order_no:
        order.order_no = f"ORD{int(order.id):05d}"
        db.commit()
        db.refresh(order)

    user = db.query(UserModel).filter(UserModel.id == order.user_id).first()
    customer_name = user.full_name.strip() if user and user.full_name else f"Customer {order.user_id}"

    pdf_bytes = build_simple_invoice_pdf(order, customer_name)
    safe_name = order.invoice_number.replace(" ", "_")

    return Response(
        content=pdf_bytes,
        media_type="application/pdf",
        headers={"Content-Disposition": f'attachment; filename="{safe_name}.pdf"'},
    )


@router.post("/payments/razorpay/webhook")
async def handle_razorpay_webhook(
    request: Request,
    x_razorpay_signature: str | None = Header(default=None, alias="X-Razorpay-Signature"),
    db: Session = Depends(get_db_connection),
):
    webhook_secret = os.getenv("RAZORPAY_WEBHOOK_SECRET", "").strip()
    if not webhook_secret:
        raise HTTPException(status_code=500, detail="Razorpay webhook secret is not configured")

    if not x_razorpay_signature:
        raise HTTPException(status_code=400, detail="Missing Razorpay signature")

    raw_body = await request.body()
    payload_text = raw_body.decode("utf-8")

    try:
        razorpay_client, _ = get_razorpay_client()
        razorpay_client.utility.verify_webhook_signature(
            payload_text,
            x_razorpay_signature,
            webhook_secret,
        )
    except HTTPException:
        raise
    except Exception as exc:
        raise HTTPException(status_code=400, detail="Invalid webhook signature") from exc

    body_json = await request.json()

    event = body_json.get("event", "")
    if event != "payment.captured":
        return {"status": "ignored", "reason": f"unsupported event {event}"}

    payment_entity = (
        body_json.get("payload", {})
        .get("payment", {})
        .get("entity", {})
    )
    notes = payment_entity.get("notes", {})
    local_order_id = notes.get("local_order_id")
    if not local_order_id:
        return {"status": "ignored", "reason": "local_order_id missing in payment notes"}

    try:
        order_id = int(local_order_id)
    except ValueError:
        return {"status": "ignored", "reason": "invalid local_order_id"}

    order = db.query(CustomerOrderModel).filter(CustomerOrderModel.id == order_id).first()
    if not order:
        return {"status": "ignored", "reason": "order not found"}

    if order.status == "cancelled":
        return {"status": "ignored", "reason": "order cancelled"}

    amount_rupees = round(float(payment_entity.get("amount", 0)) / 100, 2)
    if amount_rupees <= 0:
        return {"status": "ignored", "reason": "invalid amount"}

    remaining = round(float(order.total_amount) - float(order.paid_amount), 2)
    if remaining <= 0:
        return {"status": "ignored", "reason": "already paid"}

    amount_to_apply = min(amount_rupees, remaining)

    provider_order_id = str(payment_entity.get("order_id") or "")
    provider_payment_id = str(payment_entity.get("id") or "")
    provider_signature = str(x_razorpay_signature)

    payment = get_payment_entry(
        db=db,
        order_id=order.id,
        provider_order_id=provider_order_id or None,
        provider_payment_id=provider_payment_id or None,
    )
    if not payment:
        payment = PaymentModel(
            order_id=order.id,
            user_id=order.user_id,
            provider="razorpay",
            amount=amount_to_apply,
            currency=str(payment_entity.get("currency") or "INR"),
        )
        db.add(payment)

    payment.provider_order_id = provider_order_id or None
    payment.provider_payment_id = provider_payment_id or None
    payment.provider_signature = provider_signature
    payment.status = str(payment_entity.get("status") or "captured")
    payment.payment_method = str(payment_entity.get("method") or "razorpay")
    payment.event_type = "webhook_payment_captured"
    payment.raw_payload = body_json

    order.paid_amount = round(float(order.paid_amount) + amount_to_apply, 2)
    order.payment_method = "Razorpay"
    update_payment_summary(order)

    try:
        db.commit()
        return {
            "status": "processed",
            "order_id": order.id,
            "amount_applied": amount_to_apply,
        }
    except Exception as exc:
        db.rollback()
        raise HTTPException(status_code=500, detail="Failed to process webhook") from exc
