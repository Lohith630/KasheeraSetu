-- KsheeraSetu Supabase / PostgreSQL Schema & Initial Seed Data
-- Run this in your Supabase SQL Editor (Project: uhqpavbacrpubjjmnlhe)

CREATE TABLE IF NOT EXISTS farmers (
  farmer_id TEXT PRIMARY KEY,
  full_name TEXT NOT NULL,
  phone_number TEXT NOT NULL,
  village TEXT NOT NULL,
  district TEXT NOT NULL,
  district_code TEXT NOT NULL,
  pin_code TEXT NOT NULL,
  serial_number INTEGER NOT NULL,
  cattle_count INTEGER DEFAULT 2,
  buffalo_count INTEGER DEFAULT 1,
  preferred_language TEXT DEFAULT 'en' CHECK (preferred_language IN ('en', 'kn')),
  profile_photo TEXT DEFAULT '',
  password_hash TEXT DEFAULT '',
  registration_date TIMESTAMPTZ DEFAULT NOW(),
  status TEXT DEFAULT 'active' CHECK (status IN ('active', 'inactive'))
);

CREATE TABLE IF NOT EXISTS milk_takers (
  milk_taker_id TEXT PRIMARY KEY,
  linked_farmer_id TEXT NOT NULL REFERENCES farmers(farmer_id) ON DELETE RESTRICT,
  name TEXT NOT NULL,
  village TEXT NOT NULL,
  phone_number TEXT NOT NULL,
  assigned_center TEXT NOT NULL,
  password_hash TEXT DEFAULT '',
  active_session_count INTEGER DEFAULT 0,
  status TEXT DEFAULT 'active' CHECK (status IN ('active', 'inactive')),
  created_at TIMESTAMPTZ DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS milk_sessions (
  session_id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL,
  role TEXT NOT NULL CHECK (role IN ('farmer', 'milk_taker', 'admin')),
  device_info TEXT DEFAULT 'Web Client',
  created_at TIMESTAMPTZ DEFAULT NOW(),
  last_active_at TIMESTAMPTZ DEFAULT NOW(),
  revoked BOOLEAN DEFAULT FALSE
);

CREATE TABLE IF NOT EXISTS pricing_rules (
  rule_id TEXT PRIMARY KEY,
  version INTEGER NOT NULL,
  base_rate NUMERIC(8,2) NOT NULL DEFAULT 42.00,
  fat_rate NUMERIC(8,2) NOT NULL DEFAULT 3.50,
  snf_rate NUMERIC(8,2) NOT NULL DEFAULT 2.50,
  incentive_amount NUMERIC(8,2) NOT NULL DEFAULT 5.00,
  min_fat NUMERIC(5,2) NOT NULL DEFAULT 3.50,
  min_snf NUMERIC(5,2) NOT NULL DEFAULT 8.50,
  min_fat_normal NUMERIC(5,2) NOT NULL DEFAULT 2.50,
  max_fat_normal NUMERIC(5,2) NOT NULL DEFAULT 9.50,
  min_snf_normal NUMERIC(5,2) NOT NULL DEFAULT 7.00,
  max_snf_normal NUMERIC(5,2) NOT NULL DEFAULT 10.50,
  effective_date DATE NOT NULL,
  is_active BOOLEAN DEFAULT TRUE,
  notes TEXT DEFAULT ''
);

CREATE TABLE IF NOT EXISTS daily_milk_records (
  record_id TEXT PRIMARY KEY,
  farmer_id TEXT NOT NULL REFERENCES farmers(farmer_id) ON DELETE RESTRICT,
  milk_taker_id TEXT NOT NULL REFERENCES milk_takers(milk_taker_id) ON DELETE RESTRICT,
  date DATE NOT NULL,
  shift TEXT NOT NULL CHECK (shift IN ('morning', 'evening')),
  litres NUMERIC(8,2) NOT NULL,
  fat NUMERIC(5,2) NOT NULL,
  snf NUMERIC(5,2) NOT NULL,
  price_per_litre NUMERIC(8,2) NOT NULL,
  base_amount NUMERIC(10,2) NOT NULL,
  fat_bonus NUMERIC(10,2) NOT NULL,
  snf_bonus NUMERIC(10,2) NOT NULL,
  incentive_per_litre NUMERIC(8,2) NOT NULL,
  total_incentive NUMERIC(10,2) NOT NULL,
  total_price NUMERIC(10,2) NOT NULL,
  final_payment NUMERIC(10,2) NOT NULL,
  pricing_rule_version INTEGER NOT NULL,
  is_flagged BOOLEAN DEFAULT FALSE,
  flag_reason TEXT DEFAULT '',
  remarks TEXT DEFAULT '',
  created_by TEXT NOT NULL,
  created_at TIMESTAMPTZ DEFAULT NOW(),
  updated_at TIMESTAMPTZ DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_daily_records_farmer_date ON daily_milk_records(farmer_id, date DESC);
CREATE INDEX IF NOT EXISTS idx_daily_records_taker ON daily_milk_records(milk_taker_id, date DESC);

CREATE TABLE IF NOT EXISTS monthly_milk_summaries (
  summary_id TEXT PRIMARY KEY,
  farmer_id TEXT NOT NULL REFERENCES farmers(farmer_id) ON DELETE CASCADE,
  month_year TEXT NOT NULL,
  total_litres NUMERIC(10,2) NOT NULL,
  avg_fat NUMERIC(5,2) NOT NULL,
  avg_snf NUMERIC(5,2) NOT NULL,
  total_payment NUMERIC(12,2) NOT NULL,
  collection_days INTEGER NOT NULL,
  best_day_date TEXT DEFAULT '',
  best_day_litres NUMERIC(8,2) DEFAULT 0,
  graph_data JSONB DEFAULT '{}'::jsonb,
  refreshed_at TIMESTAMPTZ DEFAULT NOW(),
  UNIQUE(farmer_id, month_year)
);

CREATE TABLE IF NOT EXISTS doctors (
  doctor_id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  specialization TEXT NOT NULL,
  clinic_area TEXT NOT NULL,
  village TEXT NOT NULL,
  district TEXT NOT NULL,
  phone_number TEXT NOT NULL,
  availability_timing TEXT NOT NULL,
  services_offered JSONB DEFAULT '[]'::jsonb,
  is_active BOOLEAN DEFAULT TRUE
);

CREATE TABLE IF NOT EXISTS recommendations (
  recommendation_id TEXT PRIMARY KEY,
  category TEXT NOT NULL CHECK (category IN ('health', 'nutrition', 'vaccination', 'scheme')),
  title_en TEXT NOT NULL,
  title_kn TEXT NOT NULL,
  description_en TEXT NOT NULL,
  description_kn TEXT NOT NULL,
  image_key TEXT DEFAULT '',
  effective_date DATE DEFAULT CURRENT_DATE,
  is_active BOOLEAN DEFAULT TRUE
);

CREATE TABLE IF NOT EXISTS audit_logs (
  log_id TEXT PRIMARY KEY,
  actor_id TEXT NOT NULL,
  actor_role TEXT NOT NULL,
  action TEXT NOT NULL,
  entity_type TEXT NOT NULL,
  entity_id TEXT NOT NULL,
  details TEXT DEFAULT '',
  created_at TIMESTAMPTZ DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS app_settings (
  setting_key TEXT PRIMARY KEY,
  setting_value JSONB NOT NULL
);

-- Ensure pre-existing tables have all required columns (safe to re-run)
ALTER TABLE farmers
  ADD COLUMN IF NOT EXISTS full_name TEXT NOT NULL DEFAULT '',
  ADD COLUMN IF NOT EXISTS phone_number TEXT NOT NULL DEFAULT '',
  ADD COLUMN IF NOT EXISTS village TEXT NOT NULL DEFAULT '',
  ADD COLUMN IF NOT EXISTS district TEXT NOT NULL DEFAULT '',
  ADD COLUMN IF NOT EXISTS district_code TEXT NOT NULL DEFAULT '16',
  ADD COLUMN IF NOT EXISTS pin_code TEXT NOT NULL DEFAULT '577501',
  ADD COLUMN IF NOT EXISTS serial_number INTEGER NOT NULL DEFAULT 1,
  ADD COLUMN IF NOT EXISTS cattle_count INTEGER DEFAULT 2,
  ADD COLUMN IF NOT EXISTS buffalo_count INTEGER DEFAULT 1,
  ADD COLUMN IF NOT EXISTS preferred_language TEXT DEFAULT 'en',
  ADD COLUMN IF NOT EXISTS profile_photo TEXT DEFAULT '',
  ADD COLUMN IF NOT EXISTS password_hash TEXT DEFAULT '',
  ADD COLUMN IF NOT EXISTS registration_date TIMESTAMPTZ DEFAULT NOW(),
  ADD COLUMN IF NOT EXISTS status TEXT DEFAULT 'active';

ALTER TABLE milk_takers
  ADD COLUMN IF NOT EXISTS linked_farmer_id TEXT,
  ADD COLUMN IF NOT EXISTS name TEXT NOT NULL DEFAULT '',
  ADD COLUMN IF NOT EXISTS village TEXT NOT NULL DEFAULT '',
  ADD COLUMN IF NOT EXISTS phone_number TEXT NOT NULL DEFAULT '',
  ADD COLUMN IF NOT EXISTS assigned_center TEXT NOT NULL DEFAULT '',
  ADD COLUMN IF NOT EXISTS password_hash TEXT DEFAULT '',
  ADD COLUMN IF NOT EXISTS active_session_count INTEGER DEFAULT 0,
  ADD COLUMN IF NOT EXISTS status TEXT DEFAULT 'active',
  ADD COLUMN IF NOT EXISTS created_at TIMESTAMPTZ DEFAULT NOW();

ALTER TABLE pricing_rules
  ADD COLUMN IF NOT EXISTS min_fat_normal NUMERIC(5,2) NOT NULL DEFAULT 2.50,
  ADD COLUMN IF NOT EXISTS max_fat_normal NUMERIC(5,2) NOT NULL DEFAULT 9.50,
  ADD COLUMN IF NOT EXISTS min_snf_normal NUMERIC(5,2) NOT NULL DEFAULT 7.00,
  ADD COLUMN IF NOT EXISTS max_snf_normal NUMERIC(5,2) NOT NULL DEFAULT 10.50,
  ADD COLUMN IF NOT EXISTS notes TEXT DEFAULT '';

ALTER TABLE daily_milk_records
  ADD COLUMN IF NOT EXISTS base_amount NUMERIC(10,2) NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS fat_bonus NUMERIC(10,2) NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS snf_bonus NUMERIC(10,2) NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS incentive_per_litre NUMERIC(8,2) NOT NULL DEFAULT 5.00,
  ADD COLUMN IF NOT EXISTS total_incentive NUMERIC(10,2) NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS total_price NUMERIC(10,2) NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS final_payment NUMERIC(10,2) NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS pricing_rule_version INTEGER NOT NULL DEFAULT 1,
  ADD COLUMN IF NOT EXISTS is_flagged BOOLEAN DEFAULT FALSE,
  ADD COLUMN IF NOT EXISTS flag_reason TEXT DEFAULT '',
  ADD COLUMN IF NOT EXISTS remarks TEXT DEFAULT '',
  ADD COLUMN IF NOT EXISTS created_by TEXT NOT NULL DEFAULT 'system',
  ADD COLUMN IF NOT EXISTS created_at TIMESTAMPTZ DEFAULT NOW(),
  ADD COLUMN IF NOT EXISTS updated_at TIMESTAMPTZ DEFAULT NOW();

ALTER TABLE monthly_milk_summaries
  ADD COLUMN IF NOT EXISTS best_day_date TEXT DEFAULT '',
  ADD COLUMN IF NOT EXISTS best_day_litres NUMERIC(8,2) DEFAULT 0,
  ADD COLUMN IF NOT EXISTS graph_data JSONB DEFAULT '{}'::jsonb,
  ADD COLUMN IF NOT EXISTS refreshed_at TIMESTAMPTZ DEFAULT NOW();

-- Enable Row Level Security (Backend server uses SUPABASE_SECRET_KEY; anon key has no direct access)
ALTER TABLE farmers ENABLE ROW LEVEL SECURITY;
ALTER TABLE milk_takers ENABLE ROW LEVEL SECURITY;
ALTER TABLE milk_sessions ENABLE ROW LEVEL SECURITY;
ALTER TABLE pricing_rules ENABLE ROW LEVEL SECURITY;
ALTER TABLE daily_milk_records ENABLE ROW LEVEL SECURITY;
ALTER TABLE monthly_milk_summaries ENABLE ROW LEVEL SECURITY;
ALTER TABLE doctors ENABLE ROW LEVEL SECURITY;
ALTER TABLE recommendations ENABLE ROW LEVEL SECURITY;
ALTER TABLE audit_logs ENABLE ROW LEVEL SECURITY;
ALTER TABLE app_settings ENABLE ROW LEVEL SECURITY;

-- Ensure backend service_role has full schema, table, and sequence privileges
GRANT USAGE ON SCHEMA public TO service_role;
GRANT ALL PRIVILEGES ON ALL TABLES IN SCHEMA public TO service_role;
GRANT ALL PRIVILEGES ON ALL SEQUENCES IN SCHEMA public TO service_role;
ALTER DEFAULT PRIVILEGES IN SCHEMA public GRANT ALL ON TABLES TO service_role;
ALTER DEFAULT PRIVILEGES IN SCHEMA public GRANT ALL ON SEQUENCES TO service_role;

-- Default KMF Nov 2026 Pricing Rule
INSERT INTO pricing_rules (
  rule_id, version, base_rate, fat_rate, snf_rate, incentive_amount,
  min_fat, min_snf, min_fat_normal, max_fat_normal, min_snf_normal, max_snf_normal,
  effective_date, is_active, notes
) VALUES (
  'RULE-2026-11', 1, 42.00, 3.50, 2.50, 5.00,
  3.50, 8.50, 2.50, 9.50, 7.00, 10.50,
  '2026-11-01', TRUE,
  'Karnataka State revised ₹42/L base procurement + ₹5/L incentive (₹47/L at 3.5% FAT / 8.5% SNF benchmark)'
) ON CONFLICT (rule_id) DO NOTHING;

-- Default Core App Settings
INSERT INTO app_settings (setting_key, setting_value)
VALUES (
  'core',
  '{"max_milk_taker_sessions": 2, "session_overflow_policy": "logout_oldest", "allow_duplicate_correction_with_permission": false, "admin_password_hash": ""}'::jsonb
) ON CONFLICT (setting_key) DO NOTHING;

-- Refresh PostgREST schema cache immediately
NOTIFY pgrst, 'reload schema';
