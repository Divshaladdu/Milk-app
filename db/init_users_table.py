import os
import sys

import psycopg2
from psycopg2 import sql

DB_HOST = os.getenv('DB_HOST', 'localhost')
DB_PORT = int(os.getenv('DB_PORT', '5432'))
DB_USER = os.getenv('DB_USER', 'postgres')
DB_PASSWORD = os.getenv('DB_PASSWORD', '1234')
DB_NAME = os.getenv('DB_NAME', 'md_db')

CREATE_ROLES_TABLE_SQL = '''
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
'''

CREATE_USERS_TABLE_SQL = '''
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
'''

CREATE_CUSTOMER_ORDERS_TABLE_SQL = '''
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
'''

CREATE_PAYMENTS_TABLE_SQL = '''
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
'''

ALTER_CUSTOMER_ORDERS_TABLE_STATEMENTS = [
    "ALTER TABLE customer_orders ADD COLUMN IF NOT EXISTS total_amount NUMERIC(10,2) DEFAULT 0",
    "ALTER TABLE customer_orders ADD COLUMN IF NOT EXISTS paid_amount NUMERIC(10,2) DEFAULT 0",
    "ALTER TABLE customer_orders ADD COLUMN IF NOT EXISTS payment_status VARCHAR(20) DEFAULT 'unpaid'",
    "ALTER TABLE customer_orders ADD COLUMN IF NOT EXISTS payment_method VARCHAR(30)",
    "ALTER TABLE customer_orders ADD COLUMN IF NOT EXISTS order_no VARCHAR(20)",
    "ALTER TABLE customer_orders ADD COLUMN IF NOT EXISTS invoice_number VARCHAR(50)",
    "UPDATE customer_orders SET order_no = 'ORD' || LPAD(id::text, 5, '0') WHERE order_no IS NULL",
    "UPDATE customer_orders SET total_amount = quantity_liters * 60 WHERE total_amount IS NULL OR total_amount = 0",
    "UPDATE customer_orders SET paid_amount = 0 WHERE paid_amount IS NULL",
    "UPDATE customer_orders SET payment_status = 'unpaid' WHERE payment_status IS NULL",
    "CREATE UNIQUE INDEX IF NOT EXISTS uq_customer_orders_order_no ON customer_orders (order_no) WHERE order_no IS NOT NULL",
    "CREATE INDEX IF NOT EXISTS ix_customer_orders_invoice_number ON customer_orders (invoice_number)",
]

ALTER_USERS_TABLE_STATEMENTS = [
        "ALTER TABLE users ADD COLUMN IF NOT EXISTS phone_number VARCHAR(20)",
        "ALTER TABLE users ADD COLUMN IF NOT EXISTS role_name VARCHAR(30)",
        "ALTER TABLE users ADD COLUMN IF NOT EXISTS address_line1 VARCHAR(255)",
        "ALTER TABLE users ADD COLUMN IF NOT EXISTS address_line2 VARCHAR(255)",
        "ALTER TABLE users ADD COLUMN IF NOT EXISTS city VARCHAR(100)",
        "ALTER TABLE users ADD COLUMN IF NOT EXISTS state VARCHAR(100)",
        "ALTER TABLE users ADD COLUMN IF NOT EXISTS postal_code VARCHAR(20)",
        "ALTER TABLE users ADD COLUMN IF NOT EXISTS country VARCHAR(100) DEFAULT 'India'",
        "ALTER TABLE users ADD COLUMN IF NOT EXISTS password_wrong_count INTEGER DEFAULT 0",
        "ALTER TABLE users ADD COLUMN IF NOT EXISTS password_reset_required BOOLEAN DEFAULT FALSE",
        "ALTER TABLE users ADD COLUMN IF NOT EXISTS password_reset_token TEXT",
        "ALTER TABLE users ADD COLUMN IF NOT EXISTS password_reset_sent_at TIMESTAMPTZ",
        "ALTER TABLE users ADD COLUMN IF NOT EXISTS account_locked BOOLEAN DEFAULT FALSE",
        "ALTER TABLE users ADD COLUMN IF NOT EXISTS last_login_at TIMESTAMPTZ",
        "ALTER TABLE users ADD COLUMN IF NOT EXISTS updated_at TIMESTAMPTZ DEFAULT NOW()",
        "UPDATE users SET address_line1 = 'NA' WHERE address_line1 IS NULL",
        "UPDATE users SET city = 'NA' WHERE city IS NULL",
        "UPDATE users SET state = 'NA' WHERE state IS NULL",
        "UPDATE users SET postal_code = 'NA' WHERE postal_code IS NULL",
        "UPDATE users SET country = 'India' WHERE country IS NULL",
        "UPDATE users SET password_wrong_count = 0 WHERE password_wrong_count IS NULL",
        "UPDATE users SET password_reset_required = FALSE WHERE password_reset_required IS NULL",
        "UPDATE users SET account_locked = FALSE WHERE account_locked IS NULL",
        "UPDATE users SET updated_at = created_at WHERE updated_at IS NULL",
        (
            "UPDATE users u SET role_name = r.role_name "
            "FROM roles r WHERE u.role_name IS NULL AND u.role_id = r.id"
        ),
        "UPDATE users SET role_name = 'customer' WHERE role_name IS NULL",
        "ALTER TABLE users ALTER COLUMN email DROP NOT NULL",
        "ALTER TABLE users ALTER COLUMN phone_number DROP NOT NULL",
        "ALTER TABLE users ALTER COLUMN role_name SET NOT NULL",
        "ALTER TABLE users ALTER COLUMN address_line1 SET NOT NULL",
        "ALTER TABLE users ALTER COLUMN city SET NOT NULL",
        "ALTER TABLE users ALTER COLUMN state SET NOT NULL",
        "ALTER TABLE users ALTER COLUMN postal_code SET NOT NULL",
        "ALTER TABLE users ALTER COLUMN country SET NOT NULL",
        "ALTER TABLE users ALTER COLUMN password_wrong_count SET NOT NULL",
        "ALTER TABLE users ALTER COLUMN password_reset_required SET NOT NULL",
        "ALTER TABLE users ALTER COLUMN account_locked SET NOT NULL",
        "ALTER TABLE users ALTER COLUMN updated_at SET NOT NULL",
        "ALTER TABLE users DROP CONSTRAINT IF EXISTS users_role_id_fkey",
        "ALTER TABLE users DROP COLUMN IF EXISTS role_id",
        "CREATE UNIQUE INDEX IF NOT EXISTS uq_users_email_lower ON users (lower(email)) WHERE email IS NOT NULL",
        "CREATE UNIQUE INDEX IF NOT EXISTS uq_users_phone_number ON users (phone_number) WHERE phone_number IS NOT NULL",
        "CREATE INDEX IF NOT EXISTS ix_users_role_name ON users (role_name)",
        (
                "ALTER TABLE users ADD CONSTRAINT users_password_wrong_count_non_negative "
                "CHECK (password_wrong_count >= 0)"
        ),
        (
            "ALTER TABLE users ADD CONSTRAINT users_contact_required "
            "CHECK (email IS NOT NULL OR phone_number IS NOT NULL)"
        ),
        (
            "ALTER TABLE users ADD CONSTRAINT users_role_name_valid "
            "CHECK (role_name IN ('admin', 'customer'))"
        ),
]


def ensure_database() -> None:
    conn = psycopg2.connect(
        host=DB_HOST,
        port=DB_PORT,
        user=DB_USER,
        password=DB_PASSWORD,
        dbname='postgres',
    )
    conn.autocommit = True
    try:
        with conn.cursor() as cur:
            cur.execute('SELECT 1 FROM pg_database WHERE datname = %s', (DB_NAME,))
            exists = cur.fetchone() is not None
            if not exists:
                cur.execute(sql.SQL('CREATE DATABASE {}').format(sql.Identifier(DB_NAME)))
                print(f'Database created: {DB_NAME}')
            else:
                print(f'Database already exists: {DB_NAME}')
    finally:
        conn.close()


def ensure_users_table() -> None:
    conn = psycopg2.connect(
        host=DB_HOST,
        port=DB_PORT,
        user=DB_USER,
        password=DB_PASSWORD,
        dbname=DB_NAME,
    )
    conn.autocommit = True
    try:
        with conn.cursor() as cur:
            cur.execute(CREATE_ROLES_TABLE_SQL)
            cur.execute(CREATE_USERS_TABLE_SQL)
            cur.execute(CREATE_CUSTOMER_ORDERS_TABLE_SQL)
            cur.execute(CREATE_PAYMENTS_TABLE_SQL)
            for statement in ALTER_USERS_TABLE_STATEMENTS:
                try:
                    cur.execute(statement)
                except Exception:
                    conn.rollback()
                else:
                    conn.commit()
            for statement in ALTER_CUSTOMER_ORDERS_TABLE_STATEMENTS:
                try:
                    cur.execute(statement)
                except Exception:
                    conn.rollback()
                else:
                    conn.commit()
            print('Users table is ready.')
    finally:
        conn.close()


def main() -> int:
    try:
        ensure_database()
        ensure_users_table()
        return 0
    except Exception as exc:
        print(f'Initialization failed: {exc}')
        return 1


if __name__ == '__main__':
    sys.exit(main())
