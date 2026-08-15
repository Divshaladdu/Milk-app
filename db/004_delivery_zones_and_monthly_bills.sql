-- Migration: delivery zones + user zone assignment + monthly bills
-- Run after 002_create_subscriptions_table.sql

CREATE TABLE IF NOT EXISTS delivery_zones (
  id          SERIAL PRIMARY KEY,
  zone_name   VARCHAR(100) NOT NULL UNIQUE,
  description VARCHAR(255),
  sort_order  INTEGER NOT NULL DEFAULT 0,
  created_at  TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

ALTER TABLE users ADD COLUMN IF NOT EXISTS zone_id           INTEGER REFERENCES delivery_zones(id) ON DELETE SET NULL;
ALTER TABLE users ADD COLUMN IF NOT EXISTS delivery_sequence INTEGER NOT NULL DEFAULT 0;

CREATE INDEX IF NOT EXISTS ix_users_zone_id ON users (zone_id);

CREATE TABLE IF NOT EXISTS monthly_bills (
  id             BIGSERIAL PRIMARY KEY,
  user_id        BIGINT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  month          INTEGER NOT NULL,
  year           INTEGER NOT NULL,
  total_orders   INTEGER NOT NULL DEFAULT 0,
  total_liters   NUMERIC(8,2) NOT NULL DEFAULT 0,
  total_amount   NUMERIC(10,2) NOT NULL DEFAULT 0,
  paid_amount    NUMERIC(10,2) NOT NULL DEFAULT 0,
  payment_status VARCHAR(20) NOT NULL DEFAULT 'unpaid',
  invoice_number VARCHAR(50),
  generated_at   TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at     TIMESTAMPTZ NOT NULL DEFAULT NOW(),

  UNIQUE (user_id, month, year),
  CONSTRAINT monthly_bills_month_valid          CHECK (month BETWEEN 1 AND 12),
  CONSTRAINT monthly_bills_year_valid           CHECK (year >= 2020),
  CONSTRAINT monthly_bills_payment_status_valid CHECK (payment_status IN ('unpaid', 'partial', 'paid')),
  CONSTRAINT monthly_bills_total_non_negative   CHECK (total_amount >= 0),
  CONSTRAINT monthly_bills_paid_non_negative    CHECK (paid_amount >= 0)
);

CREATE INDEX IF NOT EXISTS ix_monthly_bills_user_id ON monthly_bills (user_id);
CREATE INDEX IF NOT EXISTS ix_monthly_bills_month_year ON monthly_bills (year, month);
