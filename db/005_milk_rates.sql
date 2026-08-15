-- Migration: milk rates per type
-- Run after 004_delivery_zones_and_monthly_bills.sql

CREATE TABLE IF NOT EXISTS milk_rates (
  milk_type      VARCHAR(50) PRIMARY KEY,
  rate_per_liter NUMERIC(8,2) NOT NULL DEFAULT 1.00,
  updated_at     TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CONSTRAINT milk_rates_rate_positive CHECK (rate_per_liter > 0)
);

-- Seed default rates (realistic INR values)
INSERT INTO milk_rates (milk_type, rate_per_liter) VALUES
  ('Cow Milk',     60.00),
  ('Buffalo Milk', 80.00),
  ('Low Fat Milk', 50.00),
  ('Toned Milk',   45.00)
ON CONFLICT (milk_type) DO NOTHING;
