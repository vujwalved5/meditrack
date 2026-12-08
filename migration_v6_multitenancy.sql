-- =====================================================================
-- MediTrack v6 Migration: Multi-Tenancy (hospitals + Tenant Isolation & RLS)
-- =====================================================================

-- 1. Hospitals (Tenants) table
CREATE TABLE IF NOT EXISTS public.hospitals (
  id SERIAL PRIMARY KEY,
  name TEXT NOT NULL,
  slug TEXT NOT NULL UNIQUE,
  plan_tier TEXT NOT NULL DEFAULT 'starter' CHECK (plan_tier IN ('starter', 'pro', 'enterprise')),
  max_assets INTEGER NOT NULL DEFAULT 100,
  is_active BOOLEAN NOT NULL DEFAULT TRUE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

INSERT INTO public.hospitals (id, name, slug, plan_tier, max_assets, is_active)
VALUES (1, 'MediTrack General Hospital', 'meditrack-general', 'pro', 500, TRUE)
ON CONFLICT (id) DO NOTHING;

SELECT setval(
  pg_get_serial_sequence('public.hospitals', 'id'),
  COALESCE((SELECT MAX(id) FROM public.hospitals), 1)
);

-- 2. Tenant context helper reading x-hospital-id request header
CREATE OR REPLACE FUNCTION public.current_hospital_id()
RETURNS INTEGER
LANGUAGE sql
STABLE
SET search_path = public
AS $$
  SELECT CASE
    WHEN (NULLIF(current_setting('request.headers', true), '')::jsonb ->> 'x-hospital-id') ~ '^[0-9]+$'
    THEN (NULLIF(current_setting('request.headers', true), '')::jsonb ->> 'x-hospital-id')::INTEGER
    ELSE NULL
  END;
$$;

-- 3. Add hospital_id to all tenant-scoped tables (backfill existing rows to 1)
ALTER TABLE public.departments ADD COLUMN IF NOT EXISTS hospital_id INTEGER NOT NULL DEFAULT 1 REFERENCES public.hospitals(id);
ALTER TABLE public.product_types ADD COLUMN IF NOT EXISTS hospital_id INTEGER NOT NULL DEFAULT 1 REFERENCES public.hospitals(id);
ALTER TABLE public.users ADD COLUMN IF NOT EXISTS hospital_id INTEGER NOT NULL DEFAULT 1 REFERENCES public.hospitals(id);
ALTER TABLE public.equipment ADD COLUMN IF NOT EXISTS hospital_id INTEGER NOT NULL DEFAULT 1 REFERENCES public.hospitals(id);
ALTER TABLE public.requests ADD COLUMN IF NOT EXISTS hospital_id INTEGER NOT NULL DEFAULT 1 REFERENCES public.hospitals(id);
ALTER TABLE public.audit_log ADD COLUMN IF NOT EXISTS hospital_id INTEGER NOT NULL DEFAULT 1 REFERENCES public.hospitals(id);
ALTER TABLE public.ai_insights ADD COLUMN IF NOT EXISTS hospital_id INTEGER NOT NULL DEFAULT 1 REFERENCES public.hospitals(id);
ALTER TABLE public.ai_run_log ADD COLUMN IF NOT EXISTS hospital_id INTEGER NOT NULL DEFAULT 1 REFERENCES public.hospitals(id);
ALTER TABLE public.ai_weekly_reports ADD COLUMN IF NOT EXISTS hospital_id INTEGER NOT NULL DEFAULT 1 REFERENCES public.hospitals(id);

-- Default new client inserts to current_hospital_id()
ALTER TABLE public.departments ALTER COLUMN hospital_id SET DEFAULT public.current_hospital_id();
ALTER TABLE public.product_types ALTER COLUMN hospital_id SET DEFAULT public.current_hospital_id();
ALTER TABLE public.users ALTER COLUMN hospital_id SET DEFAULT public.current_hospital_id();
ALTER TABLE public.equipment ALTER COLUMN hospital_id SET DEFAULT public.current_hospital_id();
ALTER TABLE public.requests ALTER COLUMN hospital_id SET DEFAULT public.current_hospital_id();
ALTER TABLE public.audit_log ALTER COLUMN hospital_id SET DEFAULT public.current_hospital_id();
ALTER TABLE public.ai_insights ALTER COLUMN hospital_id SET DEFAULT public.current_hospital_id();
ALTER TABLE public.ai_weekly_reports ALTER COLUMN hospital_id SET DEFAULT public.current_hospital_id();

-- 4. Tenant-scoped unique constraints & indexes
ALTER TABLE public.equipment DROP CONSTRAINT IF EXISTS equipment_qr_code_id_key;
ALTER TABLE public.equipment DROP CONSTRAINT IF EXISTS equipment_hospital_qr_unique;
ALTER TABLE public.equipment ADD CONSTRAINT equipment_hospital_qr_unique UNIQUE (hospital_id, qr_code_id);

ALTER TABLE public.product_types DROP CONSTRAINT IF EXISTS product_types_name_key;
ALTER TABLE public.product_types DROP CONSTRAINT IF EXISTS product_types_hospital_name_unique;
ALTER TABLE public.product_types ADD CONSTRAINT product_types_hospital_name_unique UNIQUE (hospital_id, name);

ALTER TABLE public.users DROP CONSTRAINT IF EXISTS users_username_key;
ALTER TABLE public.users DROP CONSTRAINT IF EXISTS users_hospital_username_unique;
ALTER TABLE public.users ADD CONSTRAINT users_hospital_username_unique UNIQUE (hospital_id, username);

ALTER TABLE public.departments DROP CONSTRAINT IF EXISTS departments_hospital_name_unique;
ALTER TABLE public.departments ADD CONSTRAINT departments_hospital_name_unique UNIQUE (hospital_id, name);

DROP INDEX IF EXISTS public.ai_weekly_reports_active_idx;
CREATE UNIQUE INDEX ai_weekly_reports_active_idx
  ON public.ai_weekly_reports (hospital_id)
  WHERE status IN ('queued', 'running');

CREATE INDEX IF NOT EXISTS idx_departments_hospital ON public.departments (hospital_id);
CREATE INDEX IF NOT EXISTS idx_product_types_hospital ON public.product_types (hospital_id);
CREATE INDEX IF NOT EXISTS idx_users_hospital ON public.users (hospital_id);
CREATE INDEX IF NOT EXISTS idx_equipment_hospital ON public.equipment (hospital_id, department_id);
CREATE INDEX IF NOT EXISTS idx_requests_hospital ON public.requests (hospital_id, status);
CREATE INDEX IF NOT EXISTS idx_audit_log_hospital ON public.audit_log (hospital_id, equipment_id, "timestamp" DESC);
CREATE INDEX IF NOT EXISTS idx_ai_insights_hospital ON public.ai_insights (hospital_id, type, insight_date DESC, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_ai_weekly_reports_hospital ON public.ai_weekly_reports (hospital_id, requested_at DESC);

-- 5. Update login RPC to return hospital context & support optional hospital_slug
DROP FUNCTION IF EXISTS public.login(text, text);
CREATE OR REPLACE FUNCTION public.login(
  username_param text,
  password_param text,
  hospital_slug_param text DEFAULT NULL
)
RETURNS json
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $function$
DECLARE
  r RECORD;
  match_count INT := 0;
  matched_row RECORD;
BEGIN
  FOR r IN
    SELECT
      u.id,
      u.username,
      u.password_hash,
      u.role,
      u.department_id,
      u.hospital_id,
      h.name AS hospital_name,
      h.slug AS hospital_slug,
      h.plan_tier AS hospital_plan,
      h.max_assets AS hospital_max_assets
    FROM public.users u
    JOIN public.hospitals h ON h.id = u.hospital_id
    WHERE lower(u.username) = lower(trim(username_param))
      AND u.is_active = true
      AND h.is_active = true
      AND (
        hospital_slug_param IS NULL
        OR trim(hospital_slug_param) = ''
        OR lower(h.slug) = lower(trim(hospital_slug_param))
      )
  LOOP
    IF r.password_hash = extensions.crypt(password_param, r.password_hash) THEN
      match_count := match_count + 1;
      matched_row := r;
    END IF;
  END LOOP;

  IF match_count = 0 THEN
    RAISE EXCEPTION 'Invalid username or password.';
  END IF;

  IF match_count > 1 THEN
    RAISE EXCEPTION 'Multiple hospitals match these credentials. Please enter your Hospital Code.';
  END IF;

  RETURN json_build_object(
    'id', matched_row.id,
    'username', matched_row.username,
    'role', matched_row.role,
    'department_id', matched_row.department_id,
    'hospital_id', matched_row.hospital_id,
    'hospital_name', matched_row.hospital_name,
    'hospital_slug', matched_row.hospital_slug,
    'hospital_plan', matched_row.hospital_plan,
    'hospital_max_assets', matched_row.hospital_max_assets
  );
END;
$function$;

GRANT EXECUTE ON FUNCTION public.login(text, text, text) TO anon, authenticated;

-- 6. Self-serve / Manager Hospital Onboarding RPC
CREATE OR REPLACE FUNCTION public.onboard_hospital(
  hospital_name_param text,
  hospital_slug_param text,
  admin_username_param text,
  admin_password_param text,
  plan_tier_param text DEFAULT 'starter'
)
RETURNS json
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $function$
DECLARE
  v_slug text;
  v_plan text;
  v_max_assets int;
  v_hospital_id int;
  v_admin_id int;
BEGIN
  v_slug := lower(regexp_replace(trim(hospital_slug_param), '[^a-z0-9-]+', '-', 'g'));
  IF length(trim(hospital_name_param)) < 3 THEN
    RAISE EXCEPTION 'Hospital name must be at least 3 characters.';
  END IF;
  IF length(v_slug) < 3 THEN
    RAISE EXCEPTION 'Hospital code must be at least 3 characters (letters, numbers, hyphens).';
  END IF;
  IF length(trim(admin_username_param)) < 3 THEN
    RAISE EXCEPTION 'Admin username must be at least 3 characters.';
  END IF;
  IF length(admin_password_param) < 6 THEN
    RAISE EXCEPTION 'Admin password must be at least 6 characters.';
  END IF;

  v_plan := CASE WHEN plan_tier_param IN ('starter', 'pro', 'enterprise') THEN plan_tier_param ELSE 'starter' END;
  v_max_assets := CASE v_plan WHEN 'enterprise' THEN 5000 WHEN 'pro' THEN 500 ELSE 100 END;

  INSERT INTO public.hospitals (name, slug, plan_tier, max_assets, is_active)
  VALUES (trim(hospital_name_param), v_slug, v_plan, v_max_assets, TRUE)
  RETURNING id INTO v_hospital_id;

  INSERT INTO public.departments (name, hospital_id) VALUES
    ('ICU', v_hospital_id),
    ('Operation Theatre', v_hospital_id),
    ('Emergency', v_hospital_id),
    ('Radiology', v_hospital_id),
    ('General Ward', v_hospital_id),
    ('Maternity', v_hospital_id);

  INSERT INTO public.users (username, password_hash, role, department_id, is_active, hospital_id)
  VALUES (
    trim(admin_username_param),
    extensions.crypt(admin_password_param, extensions.gen_salt('bf')),
    'Manager',
    NULL,
    TRUE,
    v_hospital_id
  )
  RETURNING id INTO v_admin_id;

  RETURN json_build_object(
    'hospital_id', v_hospital_id,
    'hospital_name', trim(hospital_name_param),
    'hospital_slug', v_slug,
    'plan_tier', v_plan,
    'max_assets', v_max_assets,
    'admin_user_id', v_admin_id,
    'admin_username', trim(admin_username_param)
  );
END;
$function$;

GRANT EXECUTE ON FUNCTION public.onboard_hospital(text, text, text, text, text) TO anon, authenticated;

-- 7. Recreate latest_checkout_rooms view with security_invoker = true
CREATE OR REPLACE VIEW public.latest_checkout_rooms
WITH (security_invoker = true) AS
SELECT DISTINCT ON (equipment_id)
  equipment_id,
  hospital_id,
  room
FROM public.audit_log
WHERE action = 'Checked Out'
  AND room IS NOT NULL
ORDER BY equipment_id, "timestamp" DESC, id DESC;

GRANT SELECT ON public.latest_checkout_rooms TO anon, authenticated;

-- 8. Update ai_weekly_guard to scope by hospital_id
CREATE OR REPLACE FUNCTION public.ai_weekly_guard()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $function$
DECLARE
  v_cooldown_mins INT := 30;
  v_daily_cap INT := 5;
  v_role TEXT;
  v_is_active BOOLEAN;
  v_active_count INT;
  v_last_req TIMESTAMPTZ;
  v_mins_since INT;
  v_daily_count INT;
BEGIN
  NEW.hospital_id := COALESCE(NEW.hospital_id, public.current_hospital_id(), 1);
  NEW.status := 'queued';
  NEW.result := '{}';
  NEW.steps_done := 0;
  NEW.steps_total := 0;
  NEW.error := NULL;
  NEW.model := NULL;
  NEW.started_at := NULL;
  NEW.finished_at := NULL;
  NEW.input_hash := NULL;
  NEW.requested_at := NOW();

  SELECT role, is_active INTO v_role, v_is_active
  FROM public.users
  WHERE username = NEW.requested_by AND hospital_id = NEW.hospital_id;

  IF v_role IS NULL OR v_role <> 'Manager' OR v_is_active = FALSE THEN
    RAISE EXCEPTION 'Only active Managers can run the weekly analysis.';
  END IF;

  SELECT count(*) INTO v_active_count
  FROM public.ai_weekly_reports
  WHERE hospital_id = NEW.hospital_id AND status IN ('queued', 'running');
  IF v_active_count > 0 THEN
    RAISE EXCEPTION 'A weekly analysis is already in progress.';
  END IF;

  SELECT requested_at INTO v_last_req
  FROM public.ai_weekly_reports
  WHERE hospital_id = NEW.hospital_id
  ORDER BY requested_at DESC LIMIT 1;
  IF v_last_req IS NOT NULL THEN
    v_mins_since := EXTRACT(EPOCH FROM (NEW.requested_at - v_last_req)) / 60;
    IF v_mins_since < v_cooldown_mins THEN
      RAISE EXCEPTION 'Please wait % minutes before requesting another analysis.', (v_cooldown_mins - v_mins_since);
    END IF;
  END IF;

  SELECT count(*) INTO v_daily_count
  FROM public.ai_weekly_reports
  WHERE hospital_id = NEW.hospital_id AND requested_at >= NEW.requested_at - INTERVAL '24 hours';
  IF v_daily_count >= v_daily_cap THEN
    RAISE EXCEPTION 'Daily limit of % weekly analysis runs reached.', v_daily_cap;
  END IF;

  RETURN NEW;
END;
$function$;

-- 9. Tenant-Isolated RLS Policies on all tables
ALTER TABLE public.hospitals ENABLE ROW LEVEL SECURITY;
GRANT SELECT, UPDATE ON public.hospitals TO anon, authenticated;

DROP POLICY IF EXISTS hospitals_tenant_select ON public.hospitals;
CREATE POLICY hospitals_tenant_select ON public.hospitals
  FOR SELECT TO anon, authenticated
  USING (id = public.current_hospital_id());

DROP POLICY IF EXISTS hospitals_tenant_update ON public.hospitals;
CREATE POLICY hospitals_tenant_update ON public.hospitals
  FOR UPDATE TO anon, authenticated
  USING (id = public.current_hospital_id())
  WITH CHECK (id = public.current_hospital_id());

DROP POLICY IF EXISTS allow_all_departments ON public.departments;
DROP POLICY IF EXISTS allow_all_product_types ON public.product_types;
DROP POLICY IF EXISTS allow_all_equipment ON public.equipment;
DROP POLICY IF EXISTS allow_all_requests ON public.requests;
DROP POLICY IF EXISTS allow_all_audit_log ON public.audit_log;
DROP POLICY IF EXISTS allow_all_users ON public.users;
DROP POLICY IF EXISTS allow_anon_users ON public.users;
DROP POLICY IF EXISTS allow_authenticated_users ON public.users;
DROP POLICY IF EXISTS ai_insights_select_anon ON public.ai_insights;
DROP POLICY IF EXISTS ai_insights_select_authenticated ON public.ai_insights;
DROP POLICY IF EXISTS ai_weekly_select_anon ON public.ai_weekly_reports;
DROP POLICY IF EXISTS ai_weekly_select_authenticated ON public.ai_weekly_reports;
DROP POLICY IF EXISTS ai_weekly_insert_anon ON public.ai_weekly_reports;
DROP POLICY IF EXISTS ai_weekly_insert_authenticated ON public.ai_weekly_reports;

CREATE POLICY tenant_isolation_departments ON public.departments
  FOR ALL TO anon, authenticated
  USING (hospital_id = public.current_hospital_id())
  WITH CHECK (hospital_id = public.current_hospital_id());

CREATE POLICY tenant_isolation_product_types ON public.product_types
  FOR ALL TO anon, authenticated
  USING (hospital_id = public.current_hospital_id())
  WITH CHECK (hospital_id = public.current_hospital_id());

CREATE POLICY tenant_isolation_equipment ON public.equipment
  FOR ALL TO anon, authenticated
  USING (hospital_id = public.current_hospital_id())
  WITH CHECK (hospital_id = public.current_hospital_id());

CREATE POLICY tenant_isolation_requests ON public.requests
  FOR ALL TO anon, authenticated
  USING (hospital_id = public.current_hospital_id())
  WITH CHECK (hospital_id = public.current_hospital_id());

CREATE POLICY tenant_isolation_audit_log ON public.audit_log
  FOR ALL TO anon, authenticated
  USING (hospital_id = public.current_hospital_id())
  WITH CHECK (hospital_id = public.current_hospital_id());

CREATE POLICY tenant_isolation_users ON public.users
  FOR ALL TO anon, authenticated
  USING (hospital_id = public.current_hospital_id())
  WITH CHECK (hospital_id = public.current_hospital_id());

CREATE POLICY tenant_select_ai_insights ON public.ai_insights
  FOR SELECT TO anon, authenticated
  USING (hospital_id = public.current_hospital_id());

CREATE POLICY tenant_select_ai_weekly_reports ON public.ai_weekly_reports
  FOR SELECT TO anon, authenticated
  USING (hospital_id = public.current_hospital_id());

CREATE POLICY tenant_insert_ai_weekly_reports ON public.ai_weekly_reports
  FOR INSERT TO anon, authenticated
  WITH CHECK (hospital_id = public.current_hospital_id() AND status = 'queued');
