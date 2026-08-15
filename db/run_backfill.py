from app.config.db import engine
from sqlalchemy import text

with engine.connect() as conn:
    result = conn.execute(
        text("UPDATE customer_orders SET status = 'confirmed' WHERE payment_status = 'paid' AND status = 'placed'")
    )
    conn.commit()
    print(f"Updated {result.rowcount} order(s) to confirmed.")
