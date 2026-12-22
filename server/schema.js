const pool = require("./db");

async function initializeTables() {
  await pool.query(`
    DO $$
    DECLARE
      status_constraint RECORD;
    BEGIN
      IF to_regclass('public.accounts') IS NOT NULL
         AND to_regclass('public.customers') IS NULL THEN
        ALTER TABLE public.accounts RENAME TO customers;
      END IF;

      IF to_regclass('public.leads') IS NOT NULL
         AND EXISTS (
           SELECT 1 FROM information_schema.columns
           WHERE table_schema = 'public' AND table_name = 'leads' AND column_name = 'account_id'
         )
         AND NOT EXISTS (
           SELECT 1 FROM information_schema.columns
           WHERE table_schema = 'public' AND table_name = 'leads' AND column_name = 'customer_id'
         ) THEN
        ALTER TABLE public.leads RENAME COLUMN account_id TO customer_id;
      END IF;

      IF to_regclass('public.customers') IS NOT NULL
         AND EXISTS (
           SELECT 1 FROM information_schema.columns
           WHERE table_schema = 'public' AND table_name = 'customers' AND column_name = 'relationship_status'
         ) THEN
        ALTER TABLE public.customers
          ALTER COLUMN relationship_status SET DEFAULT 'New';

        IF NOT EXISTS (
          SELECT 1
          FROM pg_constraint
          WHERE conrelid = 'public.customers'::regclass
            AND contype = 'c'
            AND pg_get_constraintdef(oid) ILIKE '%relationship_status%'
            AND pg_get_constraintdef(oid) ILIKE '%Existing%'
            AND pg_get_constraintdef(oid) ILIKE '%New%'
            AND pg_get_constraintdef(oid) ILIKE '%Inactive%'
            AND pg_get_constraintdef(oid) NOT ILIKE '%Prospect%'
        ) THEN
          FOR status_constraint IN
            SELECT conname
            FROM pg_constraint
            WHERE conrelid = 'public.customers'::regclass
              AND contype = 'c'
              AND pg_get_constraintdef(oid) ILIKE '%relationship_status%'
          LOOP
            EXECUTE format('ALTER TABLE public.customers DROP CONSTRAINT %I', status_constraint.conname);
          END LOOP;

          UPDATE public.customers SET relationship_status = 'New'
          WHERE relationship_status = 'Prospect';

          ALTER TABLE public.customers
            ADD CONSTRAINT customers_relationship_status_allowed
            CHECK (relationship_status IN ('Existing', 'New', 'Inactive'));
        END IF;
      END IF;
    END
    $$
  `);
  await pool.query(`
    CREATE TABLE IF NOT EXISTS customers (
      id BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
      first_name TEXT,
      last_name TEXT,
      company_name TEXT,
      relationship_status TEXT NOT NULL DEFAULT 'New'
        CHECK (relationship_status IN ('Existing', 'New', 'Inactive')),
      created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
      CHECK (
        (NULLIF(BTRIM(first_name), '') IS NOT NULL AND NULLIF(BTRIM(last_name), '') IS NOT NULL)
        OR (NULLIF(BTRIM(company_name), '') IS NOT NULL
          AND NULLIF(BTRIM(first_name), '') IS NULL
          AND NULLIF(BTRIM(last_name), '') IS NULL)
      )
    )
  `);
  await pool.query(`
    DO $$
    DECLARE customer_constraint RECORD;
    BEGIN
      IF EXISTS (
        SELECT 1 FROM information_schema.columns
        WHERE table_schema = 'public' AND table_name = 'customers' AND column_name IN ('entity', 'entity_type')
      ) THEN
        DROP INDEX IF EXISTS customers_person_name_unique;
        DROP INDEX IF EXISTS customers_business_name_unique;
        FOR customer_constraint IN
          SELECT conname FROM pg_constraint
          WHERE conrelid = 'public.customers'::regclass
            AND contype = 'c'
            AND (pg_get_constraintdef(oid) ILIKE '%entity_type%' OR pg_get_constraintdef(oid) ILIKE '%entity%')
        LOOP
          EXECUTE format('ALTER TABLE public.customers DROP CONSTRAINT %I', customer_constraint.conname);
        END LOOP;
        ALTER TABLE public.customers DROP COLUMN IF EXISTS entity_type;
        ALTER TABLE public.customers DROP COLUMN IF EXISTS entity;
      END IF;
    END $$
  `);
  await pool.query(`
    DO $$
    DECLARE customer_constraint RECORD;
    BEGIN
      FOR customer_constraint IN
        SELECT conname FROM pg_constraint
        WHERE conrelid = 'public.customers'::regclass
          AND contype = 'c'
          AND pg_get_constraintdef(oid) ILIKE '%first_name%'
          AND pg_get_constraintdef(oid) ILIKE '%last_name%'
          AND pg_get_constraintdef(oid) ILIKE '%company_name%'
      LOOP
        EXECUTE format('ALTER TABLE public.customers DROP CONSTRAINT %I', customer_constraint.conname);
      END LOOP;
      ALTER TABLE public.customers
        ADD CONSTRAINT customers_name_fields_allowed CHECK (
          (NULLIF(BTRIM(first_name), '') IS NOT NULL AND NULLIF(BTRIM(last_name), '') IS NOT NULL)
          OR (NULLIF(BTRIM(company_name), '') IS NOT NULL
            AND NULLIF(BTRIM(first_name), '') IS NULL
            AND NULLIF(BTRIM(last_name), '') IS NULL)
        );
    END $$
  `);
  await pool.query(`
    CREATE TABLE IF NOT EXISTS leads (
      id BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
      name TEXT NOT NULL,
      product_category TEXT NOT NULL,
      product TEXT NOT NULL,
      customer_id BIGINT REFERENCES customers(id) ON DELETE SET NULL,
      status TEXT NOT NULL DEFAULT 'New' CHECK (status IN ('New', 'Qualifying', 'Unqualified', 'Converted')),
      created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
    )
  `);
  await pool.query(`
    ALTER TABLE leads
    ADD COLUMN IF NOT EXISTS customer_id BIGINT REFERENCES customers(id) ON DELETE RESTRICT
  `);
  await pool.query(`
    WITH ranked AS (
      SELECT id, MIN(id) OVER (PARTITION BY
        CASE WHEN NULLIF(BTRIM(first_name), '') IS NOT NULL AND NULLIF(BTRIM(last_name), '') IS NOT NULL THEN 'Person' ELSE 'Business' END,
        CASE WHEN NULLIF(BTRIM(first_name), '') IS NOT NULL AND NULLIF(BTRIM(last_name), '') IS NOT NULL THEN LOWER(BTRIM(first_name)) ELSE LOWER(BTRIM(company_name)) END,
        CASE WHEN NULLIF(BTRIM(first_name), '') IS NOT NULL AND NULLIF(BTRIM(last_name), '') IS NOT NULL THEN LOWER(BTRIM(last_name)) ELSE '' END) AS canonical_id
      FROM customers
    ), merged AS (
      SELECT id, canonical_id FROM ranked WHERE id <> canonical_id
    )
    UPDATE leads l SET customer_id = merged.canonical_id
    FROM merged WHERE l.customer_id = merged.id
  `);
  await pool.query(`
    WITH ranked AS (
      SELECT id, MIN(id) OVER (PARTITION BY
        CASE WHEN NULLIF(BTRIM(first_name), '') IS NOT NULL AND NULLIF(BTRIM(last_name), '') IS NOT NULL THEN 'Person' ELSE 'Business' END,
        CASE WHEN NULLIF(BTRIM(first_name), '') IS NOT NULL AND NULLIF(BTRIM(last_name), '') IS NOT NULL THEN LOWER(BTRIM(first_name)) ELSE LOWER(BTRIM(company_name)) END,
        CASE WHEN NULLIF(BTRIM(first_name), '') IS NOT NULL AND NULLIF(BTRIM(last_name), '') IS NOT NULL THEN LOWER(BTRIM(last_name)) ELSE '' END) AS canonical_id
      FROM customers
    )
    DELETE FROM customers c USING ranked r WHERE c.id = r.id AND r.id <> r.canonical_id
  `);
  await pool.query(`
    CREATE UNIQUE INDEX IF NOT EXISTS customers_person_name_unique
      ON customers (LOWER(BTRIM(first_name)), LOWER(BTRIM(last_name)))
      WHERE NULLIF(BTRIM(first_name), '') IS NOT NULL AND NULLIF(BTRIM(last_name), '') IS NOT NULL
  `);
  await pool.query(`
    CREATE UNIQUE INDEX IF NOT EXISTS customers_business_name_unique
      ON customers (LOWER(BTRIM(company_name)))
      WHERE NULLIF(BTRIM(first_name), '') IS NULL AND NULLIF(BTRIM(last_name), '') IS NULL
  `);
  await pool.query(`
    DO $$
    DECLARE orphan RECORD;
    account_id BIGINT;
    BEGIN
      FOR orphan IN SELECT id FROM leads WHERE customer_id IS NULL LOOP
        INSERT INTO customers (company_name)
        VALUES ('Legacy Lead ' || orphan.id)
        RETURNING id INTO account_id;
        UPDATE leads SET customer_id = account_id WHERE id = orphan.id;
      END LOOP;
    END $$
  `);
  await pool.query(`ALTER TABLE leads ALTER COLUMN customer_id SET NOT NULL`);
  await pool.query(`
    DO $$
    DECLARE fk RECORD;
    BEGIN
      FOR fk IN SELECT conname FROM pg_constraint
        WHERE conrelid = 'public.leads'::regclass AND contype = 'f'
          AND pg_get_constraintdef(oid) ILIKE '%customer_id%'
      LOOP
        EXECUTE format('ALTER TABLE public.leads DROP CONSTRAINT %I', fk.conname);
      END LOOP;
      ALTER TABLE public.leads ADD CONSTRAINT leads_customer_id_fkey
        FOREIGN KEY (customer_id) REFERENCES customers(id) ON DELETE RESTRICT;
    END $$
  `);
  await pool.query(`
    ALTER TABLE leads
    ADD COLUMN IF NOT EXISTS status TEXT NOT NULL DEFAULT 'New'
      CHECK (status IN ('New', 'Qualifying', 'Unqualified', 'Converted'))
  `);
  await pool.query(`
    CREATE TABLE IF NOT EXISTS users (
      id BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
      first_name TEXT NOT NULL,
      last_name TEXT NOT NULL,
      email TEXT NOT NULL UNIQUE,
      password_hash TEXT NOT NULL,
      created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
    )
  `);
  await pool.query(`
    CREATE TABLE IF NOT EXISTS auth_sessions (
      token_hash TEXT PRIMARY KEY,
      user_id BIGINT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      expires_at TIMESTAMPTZ NOT NULL,
      created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
    )
  `);
  await pool.query(`
    CREATE TABLE IF NOT EXISTS product_categories (
      id BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
      name TEXT NOT NULL,
      created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
    )
  `);
  await pool.query(`CREATE UNIQUE INDEX IF NOT EXISTS product_categories_name_unique ON product_categories (LOWER(name))`);
  await pool.query(`
    CREATE TABLE IF NOT EXISTS products (
      id BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
      name TEXT NOT NULL,
      category_id BIGINT NOT NULL REFERENCES product_categories(id) ON DELETE RESTRICT,
      created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
    )
  `);
  await pool.query(`CREATE UNIQUE INDEX IF NOT EXISTS products_name_unique ON products (LOWER(name))`);
}

module.exports = { initializeTables };
