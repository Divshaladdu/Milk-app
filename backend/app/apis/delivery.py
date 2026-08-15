from datetime import date, datetime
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
from app.models.delivery_model import DeliveryZoneModel, UserZoneAssign, ZoneCreate, ZoneResponse, ZoneUpdate
from app.models.order_model import CustomerOrderModel
from app.models.user_model import UserModel, UserResponse
from app.utils.jwt import get_current_user

router = APIRouter(prefix="/delivery", tags=["delivery"])


def _require_admin(identity: tuple[int, str]) -> None:
    if identity[1] != "admin":
        raise HTTPException(status_code=403, detail="Admin access required")


# ── Zone CRUD ─────────────────────────────────────────────────────────────────

@router.get("/zones", response_model=list[ZoneResponse])
def list_zones(
    identity: tuple[int, str] = Depends(get_current_user),
    db: Session = Depends(get_db_connection),
):
    _require_admin(identity)
    return db.query(DeliveryZoneModel).order_by(DeliveryZoneModel.sort_order, DeliveryZoneModel.zone_name).all()


@router.post("/zones", response_model=ZoneResponse, status_code=201)
def create_zone(
    payload: ZoneCreate,
    identity: tuple[int, str] = Depends(get_current_user),
    db: Session = Depends(get_db_connection),
):
    _require_admin(identity)
    zone = DeliveryZoneModel(
        zone_name=payload.zone_name.strip(),
        description=payload.description,
        sort_order=payload.sort_order,
    )
    try:
        db.add(zone)
        db.commit()
        db.refresh(zone)
        return zone
    except Exception as exc:
        db.rollback()
        raise HTTPException(status_code=409, detail="Zone name already exists") from exc


@router.put("/zones/{zone_id}", response_model=ZoneResponse)
def update_zone(
    zone_id: int,
    payload: ZoneUpdate,
    identity: tuple[int, str] = Depends(get_current_user),
    db: Session = Depends(get_db_connection),
):
    _require_admin(identity)
    zone = db.query(DeliveryZoneModel).filter(DeliveryZoneModel.id == zone_id).first()
    if not zone:
        raise HTTPException(status_code=404, detail="Zone not found")
    for field, value in payload.model_dump(exclude_unset=True).items():
        if isinstance(value, str):
            value = value.strip()
        setattr(zone, field, value)
    try:
        db.commit()
        db.refresh(zone)
        return zone
    except Exception as exc:
        db.rollback()
        raise HTTPException(status_code=409, detail="Zone name already exists") from exc


@router.delete("/zones/{zone_id}", status_code=200)
def delete_zone(
    zone_id: int,
    identity: tuple[int, str] = Depends(get_current_user),
    db: Session = Depends(get_db_connection),
):
    _require_admin(identity)
    zone = db.query(DeliveryZoneModel).filter(DeliveryZoneModel.id == zone_id).first()
    if not zone:
        raise HTTPException(status_code=404, detail="Zone not found")
    db.delete(zone)
    db.commit()
    return {"message": "Zone deleted"}


# ── Assign user to zone ───────────────────────────────────────────────────────

@router.put("/users/{user_id}/zone", response_model=UserResponse)
def assign_user_zone(
    user_id: int,
    payload: UserZoneAssign,
    identity: tuple[int, str] = Depends(get_current_user),
    db: Session = Depends(get_db_connection),
):
    _require_admin(identity)
    user = db.query(UserModel).filter(UserModel.id == user_id).first()
    if not user:
        raise HTTPException(status_code=404, detail="User not found")
    if payload.zone_id is not None:
        zone = db.query(DeliveryZoneModel).filter(DeliveryZoneModel.id == payload.zone_id).first()
        if not zone:
            raise HTTPException(status_code=404, detail="Zone not found")
    user.zone_id = payload.zone_id
    user.delivery_sequence = payload.delivery_sequence
    db.commit()
    db.refresh(user)
    return user


# ── Today's delivery route ────────────────────────────────────────────────────

@router.get("/route")
def get_delivery_route(
    target_date: Optional[date] = Query(default=None),
    identity: tuple[int, str] = Depends(get_current_user),
    db: Session = Depends(get_db_connection),
):
    _require_admin(identity)
    if target_date is None:
        target_date = date.today()

    orders = (
        db.query(CustomerOrderModel, UserModel, DeliveryZoneModel)
        .join(UserModel, CustomerOrderModel.user_id == UserModel.id)
        .outerjoin(DeliveryZoneModel, UserModel.zone_id == DeliveryZoneModel.id)
        .filter(
            CustomerOrderModel.delivery_date == target_date,
            CustomerOrderModel.status.in_(["placed", "confirmed"]),
        )
        .order_by(
            DeliveryZoneModel.sort_order.nullslast(),
            UserModel.delivery_sequence,
            UserModel.full_name,
        )
        .all()
    )

    result = []
    for order, user, zone in orders:
        result.append({
            "order_id": order.id,
            "user_id": user.id,
            "customer_name": user.full_name,
            "phone_number": user.phone_number or "",
            "address": order.delivery_address or user.address_line1,
            "city": user.city,
            "zone_name": zone.zone_name if zone else "Unassigned",
            "zone_sort_order": zone.sort_order if zone else 999,
            "delivery_sequence": user.delivery_sequence,
            "milk_type": order.milk_type,
            "quantity_liters": float(order.quantity_liters),
            "delivery_slot": order.delivery_slot or "Morning",
            "status": order.status,
            "payment_status": order.payment_status,
        })
    return {"date": str(target_date), "total": len(result), "deliveries": result}


# ── Delivery sheet PDF ────────────────────────────────────────────────────────

@router.get("/sheet/pdf")
def download_delivery_sheet(
    target_date: Optional[date] = Query(default=None),
    identity: tuple[int, str] = Depends(get_current_user),
    db: Session = Depends(get_db_connection),
):
    _require_admin(identity)
    if target_date is None:
        target_date = date.today()

    orders = (
        db.query(CustomerOrderModel, UserModel, DeliveryZoneModel)
        .join(UserModel, CustomerOrderModel.user_id == UserModel.id)
        .outerjoin(DeliveryZoneModel, UserModel.zone_id == DeliveryZoneModel.id)
        .filter(
            CustomerOrderModel.delivery_date == target_date,
            CustomerOrderModel.status.in_(["placed", "confirmed"]),
        )
        .order_by(
            DeliveryZoneModel.sort_order.nullslast(),
            UserModel.delivery_sequence,
            UserModel.full_name,
        )
        .all()
    )

    pdf_bytes = _build_delivery_sheet_pdf(orders, target_date)
    filename = f"delivery-sheet-{target_date}.pdf"
    return Response(
        content=pdf_bytes,
        media_type="application/pdf",
        headers={"Content-Disposition": f'attachment; filename="{filename}"'},
    )


def _build_delivery_sheet_pdf(orders, target_date: date) -> bytes:
    buffer = BytesIO()
    styles = getSampleStyleSheet()
    title_style = ParagraphStyle("T", parent=styles["Heading1"], fontSize=16,
                                  textColor=colors.HexColor("#134e3a"), spaceAfter=4)
    sub_style = ParagraphStyle("S", parent=styles["BodyText"], fontSize=9,
                                textColor=colors.HexColor("#537565"))
    zone_style = ParagraphStyle("Z", parent=styles["Heading2"], fontSize=11,
                                 textColor=colors.HexColor("#1b4735"), spaceBefore=8, spaceAfter=4)

    doc = SimpleDocTemplate(buffer, pagesize=A4,
                            leftMargin=14*mm, rightMargin=14*mm, topMargin=14*mm, bottomMargin=14*mm)
    story = []

    story.append(Paragraph("Milk App — Daily Delivery Sheet", title_style))
    story.append(Paragraph(f"Date: {target_date.strftime('%d %B %Y')}  |  Total deliveries: {len(orders)}", sub_style))
    story.append(Spacer(1, 6*mm))

    if not orders:
        story.append(Paragraph("No deliveries scheduled for this date.", sub_style))
        doc.build(story)
        return buffer.getvalue()

    # Group by zone
    zones: dict[str, list] = {}
    for order, user, zone in orders:
        zname = zone.zone_name if zone else "Unassigned"
        zones.setdefault(zname, []).append((order, user, zone))

    col_widths = [8*mm, 42*mm, 28*mm, 28*mm, 22*mm, 16*mm, 18*mm]
    headers = ["#", "Customer", "Phone", "Address", "Milk Type", "Qty (L)", "Slot"]

    for zone_name, zone_orders in zones.items():
        story.append(Paragraph(f"Zone: {zone_name}", zone_style))
        rows = [headers]
        for seq, (order, user, _) in enumerate(zone_orders, 1):
            address = (order.delivery_address or user.address_line1 or "").strip()
            if len(address) > 35:
                address = address[:33] + "…"
            rows.append([
                str(seq),
                user.full_name[:22],
                user.phone_number or "-",
                address,
                order.milk_type,
                f"{float(order.quantity_liters):.1f}",
                order.delivery_slot or "Morning",
            ])
        t = Table(rows, colWidths=col_widths)
        t.setStyle(TableStyle([
            ("BACKGROUND", (0, 0), (-1, 0), colors.HexColor("#1d5d45")),
            ("TEXTCOLOR", (0, 0), (-1, 0), colors.white),
            ("FONTNAME", (0, 0), (-1, 0), "Helvetica-Bold"),
            ("FONTSIZE", (0, 0), (-1, -1), 8.5),
            ("ALIGN", (5, 0), (5, -1), "CENTER"),
            ("BACKGROUND", (0, 1), (-1, -1), colors.HexColor("#f7fbf9")),
            ("ROWBACKGROUNDS", (0, 1), (-1, -1), [colors.HexColor("#f7fbf9"), colors.white]),
            ("GRID", (0, 0), (-1, -1), 0.5, colors.HexColor("#c6ded2")),
            ("LEFTPADDING", (0, 0), (-1, -1), 5),
            ("RIGHTPADDING", (0, 0), (-1, -1), 5),
            ("TOPPADDING", (0, 0), (-1, -1), 5),
            ("BOTTOMPADDING", (0, 0), (-1, -1), 5),
        ]))
        story.append(t)
        story.append(Spacer(1, 4*mm))

    doc.build(story)
    return buffer.getvalue()
