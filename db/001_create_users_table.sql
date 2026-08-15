CREATE TABLE IF NOT EXISTS roles (
  id SERIAL PRIMARY KEY,
  role_name VARCHAR(30) UNIQUE NOT NULL,
  description VARCHAR(255)
);

INSERT INTO roles (role_name, description)
VALUES
  ('admin', 'Administrator with full dashboard access'),
  ('customer', 'Customer account for milk services')
ON CONFLICT (role_name) DO NOTHING;

CREATE TABLE IF NOT EXISTS users (
  id BIGSERIAL PRIMARY KEY,
  role_name VARCHAR(30) NOT NULL DEFAULT 'customer',
  full_name VARCHAR(120) NOT NULL,
  email VARCHAR(255),
  phone_number VARCHAR(20),
  address_line1 VARCHAR(255) NOT NULL,
  address_line2 VARCHAR(255),
  city VARCHAR(100) NOT NULL,
  state VARCHAR(100) NOT NULL,
  postal_code VARCHAR(20) NOT NULL,
  country VARCHAR(100) NOT NULL DEFAULT 'India',
  password_hash TEXT NOT NULL,
  password_wrong_count INTEGER NOT NULL DEFAULT 0,
  password_reset_required BOOLEAN NOT NULL DEFAULT FALSE,
  password_reset_token TEXT,
  password_reset_sent_at TIMESTAMPTZ,
  account_locked BOOLEAN NOT NULL DEFAULT FALSE,
  last_login_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CONSTRAINT users_full_name_min_len CHECK (char_length(trim(full_name)) >= 2),
  CONSTRAINT users_password_hash_not_empty CHECK (char_length(trim(password_hash)) > 0),
  CONSTRAINT users_password_wrong_count_non_negative CHECK (password_wrong_count >= 0),
  CONSTRAINT users_contact_required CHECK (email IS NOT NULL OR phone_number IS NOT NULL),
  CONSTRAINT users_role_name_valid CHECK (role_name IN ('admin', 'customer'))
);

CREATE UNIQUE INDEX IF NOT EXISTS uq_users_email_lower ON users (lower(email)) WHERE email IS NOT NULL;
CREATE UNIQUE INDEX IF NOT EXISTS uq_users_phone_number ON users (phone_number) WHERE phone_number IS NOT NULL;
CREATE INDEX IF NOT EXISTS ix_users_role_name ON users (role_name);

CREATE TABLE IF NOT EXISTS customer_orders (
  id BIGSERIAL PRIMARY KEY,
  user_id BIGINT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  milk_type VARCHAR(50) NOT NULL,
  quantity_liters NUMERIC(6,2) NOT NULL,
  delivery_date DATE NOT NULL,
  delivery_slot VARCHAR(30),
  delivery_address TEXT,
  notes TEXT,
  status VARCHAR(20) NOT NULL DEFAULT 'placed',
  total_amount NUMERIC(10,2) NOT NULL DEFAULT 0,
  paid_amount NUMERIC(10,2) NOT NULL DEFAULT 0,
  payment_status VARCHAR(20) NOT NULL DEFAULT 'unpaid',
  payment_method VARCHAR(30),
  order_no VARCHAR(20),
  invoice_number VARCHAR(50),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CONSTRAINT customer_orders_quantity_positive CHECK (quantity_liters > 0),
  CONSTRAINT customer_orders_status_valid CHECK (status IN ('placed', 'confirmed', 'delivered', 'cancelled')),
  CONSTRAINT customer_orders_total_amount_non_negative CHECK (total_amount >= 0),
  CONSTRAINT customer_orders_paid_amount_non_negative CHECK (paid_amount >= 0),
  CONSTRAINT customer_orders_payment_status_valid CHECK (payment_status IN ('unpaid', 'partial', 'paid'))
);

CREATE INDEX IF NOT EXISTS ix_customer_orders_user_id ON customer_orders (user_id);
CREATE INDEX IF NOT EXISTS ix_customer_orders_delivery_date ON customer_orders (delivery_date);
CREATE UNIQUE INDEX IF NOT EXISTS uq_customer_orders_order_no ON customer_orders (order_no) WHERE order_no IS NOT NULL;
CREATE INDEX IF NOT EXISTS ix_customer_orders_invoice_number ON customer_orders (invoice_number);

CREATE TABLE IF NOT EXISTS payments (
  id BIGSERIAL PRIMARY KEY,
  order_id BIGINT NOT NULL REFERENCES customer_orders(id) ON DELETE CASCADE,
  user_id BIGINT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  provider VARCHAR(30) NOT NULL DEFAULT 'razorpay',
  provider_order_id VARCHAR(100),
  provider_payment_id VARCHAR(100),
  provider_signature VARCHAR(255),
  amount NUMERIC(10,2) NOT NULL,
  currency VARCHAR(10) NOT NULL DEFAULT 'INR',
  status VARCHAR(30) NOT NULL DEFAULT 'created',
  payment_method VARCHAR(30),
  event_type VARCHAR(50),
  raw_payload JSONB,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CONSTRAINT payments_amount_positive CHECK (amount > 0)
);

CREATE INDEX IF NOT EXISTS ix_payments_order_id ON payments (order_id);
CREATE INDEX IF NOT EXISTS ix_payments_user_id ON payments (user_id);
CREATE INDEX IF NOT EXISTS ix_payments_provider_payment_id ON payments (provider_payment_id);
CREATE INDEX IF NOT EXISTS ix_payments_status ON payments (status);
