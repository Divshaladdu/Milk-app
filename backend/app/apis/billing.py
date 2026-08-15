from datetime import datetime
from io import BytesIO
from typing import Optional

from fastapi import APIRouter, Depends, HTTPException, Query
from fastapi.responses import Response
from reportlab.lib import colors
from reportlab.lib.pagesizes import A4
from reportlab.lib.units import mm
from reportlab.lib.styles import ParagraphStyle, getSampleStyleSheet
from reportlab.platypus import Paragraph, SimpleDocTemplate, Spacer, Table, TableStyle
from sqlalchemy.orm import Session

from app.config.db import get_db_connection
from app.models.billing_model import MonthlyBillModel, MonthlyBillPayment, MonthlyBillResponse
from app.models.order_model import CustomerOrderModel
from app.models.user_model import UserModel
from app.utils.jwt import get_current_user

router = APIRouter(prefix="/billing", tags=["billing"])

MONTH_NAMES = ["", "January", "February", "March", "April", "May", "June",
               "July", "August", "September", "October", "November", "December"]


def _require_admin(identity: tuple[int, str]) -> None:
    if identity[1] != "admin":
        raise HTTPException(status_code=403, detail="Admin access required")


# ── Generate monthly bills ────────────────────────────────────────────────────

@router.post("/generate")
def generate_monthly_bills(
    month: int = Query(ge=1, le=12),
    year: int = Query(ge=2020),
    identity: tuple[int, str] = Depends(get_current_user),
    db: Session = Depends(get_db_connection),
):
    _require_admin(identity)

    # Fetch all non-cancelled orders for the month grouped by user
    orders = (
        db.query(CustomerOrderModel)
        .filter(
            CustomerOrderModel.status.in_(["placed", "confirmed", "delivered"]),
        )
        .filter(
            CustomerOrderModel.delivery_date >= f"{year}-{month:02d}-01",
            CustomerOrderModel.delivery_date < (
                f"{year}-{month+1:02d}-01" if month < 12 else f"{year+1}-01-01"
            ),
        )
        .all()
    )

    # Group by user_id
    user_totals: dict[int, dict] = {}
    for o in orders:
        uid = o.user_id
        if uid not in user_totals:
            user_totals[uid] = {"orders": 0, "liters": 0.0, "amount": 0.0}
        user_totals[uid]["orders"] += 1
        user_totals[uid]["liters"] += float(o.quantity_liters)
        user_totals[uid]["amount"] += float(o.total_amount)

    created = 0
    updated = 0
    for user_id, totals in user_totals.items():
        existing = (
            db.query(MonthlyBillModel)
            .filter(MonthlyBillModel.user_id == user_id, MonthlyBillModel.month == month, MonthlyBillModel.year == year)
            .first()
        )
        if existing:
            existing.total_orders = totals["orders"]
            existing.total_liters = round(totals["liters"], 2)
            existing.total_amount = round(totals["amount"], 2)
            existing.updated_at = datetime.utcnow()
            _recalc_payment_status(existing)
            updated += 1
        else:
            bill = MonthlyBillModel(
                user_id=user_id,
                month=month,
                year=year,
                total_orders=totals["orders"],
                total_liters=round(totals["liters"], 2),
                total_amount=round(totals["amount"], 2),
                paid_amount=0,
                payment_status="unpaid",
            )
            db.add(bill)
            created += 1

    try:
        db.commit()
    except Exception as exc:
        db.rollback()
        raise HTTPException(status_code=500, detail="Failed to generate bills") from exc

    return {"month": month, "year": year, "bills_created": created, "bills_updated": updated}


def _recalc_payment_status(bill: MonthlyBillModel) -> None:
    paid = float(bill.paid_amount)
    total = float(bill.total_amount)
    if paid <= 0:
        bill.payment_status = "unpaid"
    elif paid < total:
        bill.payment_status = "partial"
    else:
        bill.payment_status = "paid"
        if not bill.invoice_number:
            bill.invoice_number = f"MINV-{bill.id}-{datetime.now().strftime('%Y%m')}"


# ── Get all bills for a month (admin) ────────────────────────────────────────

@router.get("", response_model=list[MonthlyBillResponse])
def get_all_bills(
    month: Optional[int] = Query(default=None, ge=1, le=12),
    year: Optional[int] = Query(default=None, ge=2020),
    identity: tuple[int, str] = Depends(get_current_user),
    db: Session = Depends(get_db_connection),
):
    _require_admin(identity)
    q = db.query(MonthlyBillModel)
    if month:
        q = q.filter(MonthlyBillModel.month == month)
    if year:
        q = q.filter(MonthlyBillModel.year == year)
    return q.order_by(MonthlyBillModel.year.desc(), MonthlyBillModel.month.desc(), MonthlyBillModel.user_id).all()


# ── Get bills for a specific customer ────────────────────────────────────────

@router.get("/user/{user_id}", response_model=list[MonthlyBillResponse])
def get_user_bills(
    user_id: int,
    identity: tuple[int, str] = Depends(get_current_user),
    db: Session = Depends(get_db_connection),
):
    request_user_id, request_role = identity
    if request_role != "admin" and request_user_id != user_id:
        raise HTTPException(status_code=403, detail="Forbidden")
    return (
        db.query(MonthlyBillModel)
        .filter(MonthlyBillModel.user_id == user_id)
        .order_by(MonthlyBillModel.year.desc(), MonthlyBillModel.month.desc())
        .all()
    )


# ── Record payment against a monthly bill ────────────────────────────────────

@router.post("/{bill_id}/payment", response_model=MonthlyBillResponse)
def pay_monthly_bill(
    bill_id: int,
    payload: MonthlyBillPayment,
    identity: tuple[int, str] = Depends(get_current_user),
    db: Session = Depends(get_db_connection),
):
    _require_admin(identity)
    bill = db.query(MonthlyBillModel).filter(MonthlyBillModel.id == bill_id).first()
    if not bill:
        raise HTTPException(status_code=404, detail="Bill not found")

    remaining = float(bill.total_amount) - float(bill.paid_amount)
    if payload.amount > remaining + 0.01:
        raise HTTPException(status_code=400, detail=f"Amount exceeds balance ({remaining:.2f})")

    bill.paid_amount = round(float(bill.paid_amount) + payload.amount, 2)
    _recalc_payment_status(bill)
    try:
        db.commit()
        db.refresh(bill)
        return bill
    except Exception as exc:
        db.rollback()
        raise HTTPException(status_code=500, detail="Failed to record payment") from exc


# ── Monthly bill PDF invoice ──────────────────────────────────────────────────

@router.get("/{bill_id}/pdf")
def download_bill_pdf(
    bill_id: int,
    identity: tuple[int, str] = Depends(get_current_user),
    db: Session = Depends(get_db_connection),
):
    request_user_id, request_role = identity
    bill = db.query(MonthlyBillModel).filter(MonthlyBillModel.id == bill_id).first()
    if not bill:
        raise HTTPException(status_code=404, detail="Bill not found")
    if request_role != "admin" and request_user_id != bill.user_id:
        raise HTTPException(status_code=403, detail="Forbidden")

    user = db.query(UserModel).filter(UserModel.id == bill.user_id).first()
    customer_name = user.full_name if user else f"User #{bill.user_id}"

    # Fetch line-item orders for this month
    orders = (
        db.query(CustomerOrderModel)
        .filter(
            CustomerOrderModel.user_id == bill.user_id,
            CustomerOrderModel.status.in_(["placed", "confirmed", "delivered"]),
            CustomerOrderModel.delivery_date >= f"{bill.year}-{bill.month:02d}-01",
            CustomerOrderModel.delivery_date < (
                f"{bill.year}-{bill.month+1:02d}-01" if bill.month < 12 else f"{bill.year+1}-01-01"
            ),
        )
        .order_by(CustomerOrderModel.delivery_date)
        .all()
    )

    pdf_bytes = _build_bill_pdf(bill, customer_name, orders)
    filename = f"bill-{customer_name.replace(' ', '-')}-{MONTH_NAMES[bill.month]}-{bill.year}.pdf"
    return Response(
        content=pdf_bytes,
        media_type="application/pdf",
        headers={"Content-Disposition": f'attachment; filename="{filename}"'},
    )


def _build_bill_pdf(bill: MonthlyBillModel, customer_name: str, orders) -> bytes:
    buffer = BytesIO()
    styles = getSampleStyleSheet()
    title_style = ParagraphStyle("T", parent=styles["Heading1"], fontSize=18,
                                  textColor=colors.HexColor("#134e3a"), spaceAfter=4)
    label_style = ParagraphStyle("L", parent=styles["BodyText"], fontName="Helvetica-Bold",
                                  fontSize=9, textColor=colors.HexColor("#4a6257"))
    value_style = ParagraphStyle("V", parent=styles["BodyText"], fontSize=10, textColor=colors.HexColor("#12231c"))

    doc = SimpleDocTemplate(buffer, pagesize=A4,
                            leftMargin=16*mm, rightMargin=16*mm, topMargin=14*mm, bottomMargin=14*mm)
    story = []

    inv_no = bill.invoice_number or f"MINV-{bill.id}"
    story.append(Paragraph("Milk App — Monthly Bill", title_style))
    story.append(Paragraph(
        f"{MONTH_NAMES[bill.month]} {bill.year}  |  Invoice: {inv_no}  |  Customer: {customer_name}",
        ParagraphStyle("S", parent=value_style, textColor=colors.HexColor("#537565"))
    ))
    story.append(Spacer(1, 6*mm))

    # Summary
    total = float(bill.total_amount)
    paid = float(bill.paid_amount)
    balance = total - paid
    summary = Table([
        [Paragraph("Total Orders", label_style), Paragraph("Total Liters", label_style),
         Paragraph("Total Amount", label_style), Paragraph("Paid", label_style), Paragraph("Balance", label_style)],
        [str(bill.total_orders), f"{float(bill.total_liters):.2f} L",
         f"INR {total:.2f}", f"INR {paid:.2f}", f"INR {balance:.2f}"],
    ], colWidths=[36*mm, 36*mm, 36*mm, 36*mm, 36*mm])
    summary.setStyle(TableStyle([
        ("BACKGROUND", (0, 0), (-1, 0), colors.HexColor("#f7fbf9")),
        ("BOX", (0, 0), (-1, -1), 0.7, colors.HexColor("#c6ded2")),
        ("INNERGRID", (0, 0), (-1, -1), 0.3, colors.HexColor("#e0ece6")),
        ("FONTSIZE", (0, 0), (-1, -1), 9.5),
        ("LEFTPADDING", (0, 0), (-1, -1), 7),
        ("RIGHTPADDING", (0, 0), (-1, -1), 7),
        ("TOPPADDING", (0, 0), (-1, -1), 6),
        ("BOTTOMPADDING", (0, 0), (-1, -1), 6),
    ]))
    story.append(summary)
    story.append(Spacer(1, 6*mm))

    # Order line items
    if orders:
        story.append(Paragraph("Order Details", ParagraphStyle("H", parent=label_style, fontSize=10, spaceBefore=4)))
        story.append(Spacer(1, 3*mm))
        rows = [["Date", "Milk Type", "Qty (L)", "Amount", "Status"]]
        for o in orders:
            rows.append([
                str(o.delivery_date),
                o.milk_type,
                f"{float(o.quantity_liters):.2f}",
                f"INR {float(o.total_amount):.2f}",
                o.status.capitalize(),
            ])
        t = Table(rows, colWidths=[32*mm, 50*mm, 24*mm, 30*mm, 28*mm])
        t.setStyle(TableStyle([
            ("BACKGROUND", (0, 0), (-1, 0), colors.HexColor("#1d5d45")),
            ("TEXTCOLOR", (0, 0), (-1, 0), colors.white),
            ("FONTNAME", (0, 0), (-1, 0), "Helvetica-Bold"),
            ("FONTSIZE", (0, 0), (-1, -1), 8.5),
            ("ROWBACKGROUNDS", (0, 1), (-1, -1), [colors.HexColor("#f7fbf9"), colors.white]),
            ("GRID", (0, 0), (-1, -1), 0.5, colors.HexColor("#c6ded2")),
            ("LEFTPADDING", (0, 0), (-1, -1), 5),
            ("RIGHTPADDING", (0, 0), (-1, -1), 5),
            ("TOPPADDING", (0, 0), (-1, -1), 5),
            ("BOTTOMPADDING", (0, 0), (-1, -1), 5),
        ]))
        story.append(t)

    story.append(Spacer(1, 8*mm))
    story.append(Paragraph(
        "<i>This is a system-generated bill. Please contact your supplier for payment queries.</i>",
        ParagraphStyle("F", parent=value_style, fontSize=8, textColor=colors.HexColor("#667f73")),
    ))

    doc.build(story)
    return buffer.getvalue()
