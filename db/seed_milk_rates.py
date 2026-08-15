import sys
sys.path.insert(0, '.')
from app.config.db import engine
from app.models.user_model import Base
from app.models.milk_rate_model import MilkRateModel
from sqlalchemy import text

Base.metadata.create_all(bind=engine)

seed = [
    ('Cow Milk', 60),
    ('Buffalo Milk', 80),
    ('Low Fat Milk', 50),
    ('Toned Milk', 45),
]
with engine.begin() as conn:
    for milk_type, rate in seed:
        conn.execute(
            text("INSERT INTO milk_rates (milk_type, rate_per_liter, updated_at) VALUES (:t, :r, NOW()) ON CONFLICT DO NOTHING"),
            {'t': milk_type, 'r': rate}
        )
    rows = conn.execute(text("SELECT milk_type, rate_per_liter FROM milk_rates ORDER BY milk_type")).fetchall()
    for r in rows:
        print(dict(r._mapping))

from app.main import app
print('Backend OK')
