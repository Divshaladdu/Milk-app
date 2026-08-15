-- Migration: backfill order status based on payment_status
-- Run once to update orders created before the auto-confirmation logic was added.
-- Safe to re-run (WHERE clause prevents double-updates).

UPDATE customer_orders
SET status = 'confirmed'
WHERE payment_status = 'paid'
  AND status = 'placed';
