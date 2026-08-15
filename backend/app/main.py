from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware
from dotenv import load_dotenv
from pathlib import Path

from .config.db import engine
from .apis.order import router as order_router
from .apis.user import router as user_register_router
from .apis.subscription import router as subscription_router
from .apis.delivery import router as delivery_router
from .apis.billing import router as billing_router
from .apis.settings import router as settings_router
from .apis.chatbot import router as chatbot_router
from .models.order_model import CustomerOrderModel  # noqa: F401
from .models.subscription_model import SubscriptionModel  # noqa: F401
from .models.delivery_model import DeliveryZoneModel  # noqa: F401
from .models.billing_model import MonthlyBillModel  # noqa: F401
from .models.milk_rate_model import MilkRateModel  # noqa: F401
from .models.user_model import Base

BASE_DIR = Path(__file__).resolve().parents[1]
load_dotenv(BASE_DIR / ".env")

app = FastAPI(title="Milk App API")
Base.metadata.create_all(bind=engine)

app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

@app.get("/health")
def health_check():
    return {"ok": True, "message": "FastAPI is running"}


app.include_router(user_register_router)
app.include_router(order_router)
app.include_router(subscription_router)
app.include_router(delivery_router)
app.include_router(billing_router)
app.include_router(settings_router)
app.include_router(chatbot_router)
