-- Migration: create subscriptions table
-- Run after 001_create_users_table.sql

CREATE TABLE IF NOT EXISTS subscriptions (
  id            BIGSERIAL PRIMARY KEY,
  user_id       BIGINT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  milk_type     VARCHAR(50) NOT NULL,
  quantity_liters NUMERIC(6,2) NOT NULL,
  delivery_slot VARCHAR(30),
  delivery_address TEXT,
  frequency     VARCHAR(20) NOT NULL DEFAULT 'daily',
  active_days   JSONB,
  start_date    DATE NOT NULL,
  end_date      DATE,
  is_active     BOOLEAN NOT NULL DEFAULT TRUE,
  paused_until  DATE,
  created_at    TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at    TIMESTAMPTZ NOT NULL DEFAULT NOW(),

  CONSTRAINT subscriptions_quantity_positive CHECK (quantity_liters > 0),
  CONSTRAINT subscriptions_frequency_valid   CHECK (frequency IN ('daily', 'weekdays', 'custom')),
  CONSTRAINT subscriptions_dates_valid       CHECK (end_date IS NULL OR end_date >= start_date)
);

CREATE INDEX IF NOT EXISTS ix_subscriptions_user_id   ON subscriptions (user_id);
CREATE INDEX IF NOT EXISTS ix_subscriptions_is_active ON subscriptions (is_active);
