-- Órion: Renda Extra & Entregas. Money columns use integer cents.
CREATE EXTENSION IF NOT EXISTS pgcrypto;

CREATE TABLE IF NOT EXISTS public.extra_income_vehicle_costs (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(), user_id uuid NOT NULL DEFAULT auth.uid(),
 vehicle_name text NOT NULL DEFAULT '', annual_estimated_km numeric NOT NULL DEFAULT 15000 CHECK (annual_estimated_km > 0),
 fuel_price_cents bigint NOT NULL DEFAULT 0 CHECK (fuel_price_cents >= 0), fuel_consumption_kml numeric NOT NULL DEFAULT 1 CHECK (fuel_consumption_kml > 0),
 oil_change_interval_km numeric NOT NULL DEFAULT 6000 CHECK (oil_change_interval_km > 0), oil_change_cost_cents bigint NOT NULL DEFAULT 0 CHECK (oil_change_cost_cents >= 0),
 tire_change_interval_km numeric NOT NULL DEFAULT 40000 CHECK (tire_change_interval_km > 0), tire_change_cost_cents bigint NOT NULL DEFAULT 0 CHECK (tire_change_cost_cents >= 0),
 annual_ipva_cents bigint NOT NULL DEFAULT 0 CHECK (annual_ipva_cents >= 0), annual_licensing_dpvat_cents bigint NOT NULL DEFAULT 0 CHECK (annual_licensing_dpvat_cents >= 0),
 annual_insurance_cents bigint NOT NULL DEFAULT 0 CHECK (annual_insurance_cents >= 0), annual_maintenance_cents bigint NOT NULL DEFAULT 0 CHECK (annual_maintenance_cents >= 0),
 annual_wash_cents bigint NOT NULL DEFAULT 0 CHECK (annual_wash_cents >= 0), annual_extra_cents bigint NOT NULL DEFAULT 0 CHECK (annual_extra_cents >= 0),
 purchase_value_cents bigint NOT NULL DEFAULT 0 CHECK (purchase_value_cents >= 0), fipe_or_residual_cents bigint NOT NULL DEFAULT 0 CHECK (fipe_or_residual_cents >= 0),
 depreciation_years numeric NOT NULL DEFAULT 5 CHECK (depreciation_years > 0),
 calculated_cost_per_km_cents numeric NOT NULL DEFAULT 0 CHECK (calculated_cost_per_km_cents >= 0),
 created_at timestamptz NOT NULL DEFAULT now(), updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE IF NOT EXISTS public.extra_income_shifts (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(), user_id uuid NOT NULL DEFAULT auth.uid(), date date NOT NULL,
 platform text NOT NULL CHECK (platform IN ('Mercado Livre','Amazon','Shopee','Uber','99 Pop','Particular','Outro')),
 shift_type text CHECK (shift_type IN ('Manhã','Tarde','Noite','Diária')),
 packages_count integer NOT NULL DEFAULT 0 CHECK (packages_count >= 0), stops_count integer NOT NULL DEFAULT 0 CHECK (stops_count >= 0),
 km_driven numeric NOT NULL DEFAULT 0 CHECK (km_driven >= 0), hours_worked numeric NOT NULL DEFAULT 0 CHECK (hours_worked >= 0),
 gross_cents bigint NOT NULL CHECK (gross_cents >= 0), direct_expenses_cents bigint NOT NULL DEFAULT 0 CHECK (direct_expenses_cents >= 0),
 vehicle_cost_cents bigint NOT NULL DEFAULT 0 CHECK (vehicle_cost_cents >= 0), net_profit_cents bigint NOT NULL DEFAULT 0,
 earnings_per_hour_cents bigint, net_per_km_cents bigint,
 status text NOT NULL DEFAULT 'agendada' CHECK (status IN ('agendada','em_rota','concluida','paga')),
 payment_date date, receipt_storage_path text, revenue_entry_id uuid REFERENCES public.revenue_entries(id) ON DELETE SET NULL,
 notes text NOT NULL DEFAULT '', created_at timestamptz NOT NULL DEFAULT now(), updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE IF NOT EXISTS public.extra_income_expenses (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(), user_id uuid NOT NULL DEFAULT auth.uid(),
 shift_id uuid REFERENCES public.extra_income_shifts(id) ON DELETE SET NULL, date date NOT NULL,
 category text NOT NULL CHECK (category IN ('Combustível','Alimentação','Pedágio','Lavagem','Manutenção','Outros')),
 description text NOT NULL DEFAULT '', amount_cents bigint NOT NULL CHECK (amount_cents > 0),
 payment_method text NOT NULL CHECK (payment_method IN ('Dinheiro','Débito','Crédito','Pix')),
 receipt_storage_path text, created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS extra_income_shifts_user_date_idx ON public.extra_income_shifts(user_id,date);
CREATE INDEX IF NOT EXISTS extra_income_expenses_user_date_idx ON public.extra_income_expenses(user_id,date);
CREATE INDEX IF NOT EXISTS extra_income_vehicle_costs_user_created_idx ON public.extra_income_vehicle_costs(user_id,created_at DESC);

DO $$ DECLARE t text; BEGIN
 FOREACH t IN ARRAY ARRAY['extra_income_vehicle_costs','extra_income_shifts','extra_income_expenses'] LOOP
  EXECUTE format('ALTER TABLE public.%I ENABLE ROW LEVEL SECURITY',t);
  EXECUTE format('DROP POLICY IF EXISTS %I ON public.%I',t||'_own',t);
  EXECUTE format('CREATE POLICY %I ON public.%I FOR ALL TO authenticated USING (user_id = auth.uid()) WITH CHECK (user_id = auth.uid())',t||'_own',t);
  EXECUTE format('GRANT SELECT,INSERT,UPDATE,DELETE ON public.%I TO authenticated',t);
 END LOOP;
END $$;

INSERT INTO storage.buckets(id,name,public,file_size_limit,allowed_mime_types)
VALUES ('comprovantes','comprovantes',false,1572864,ARRAY['image/png','image/jpeg','image/webp','application/pdf'])
ON CONFLICT (id) DO UPDATE SET public=false,file_size_limit=1572864,allowed_mime_types=EXCLUDED.allowed_mime_types;
DROP POLICY IF EXISTS extra_income_receipts_read ON storage.objects;
CREATE POLICY extra_income_receipts_read ON storage.objects FOR SELECT TO authenticated
 USING (bucket_id='comprovantes' AND (storage.foldername(name))[1]='renda-extra' AND (storage.foldername(name))[2]=auth.uid()::text);
DROP POLICY IF EXISTS extra_income_receipts_insert ON storage.objects;
CREATE POLICY extra_income_receipts_insert ON storage.objects FOR INSERT TO authenticated
 WITH CHECK (bucket_id='comprovantes' AND (storage.foldername(name))[1]='renda-extra' AND (storage.foldername(name))[2]=auth.uid()::text);
DROP POLICY IF EXISTS extra_income_receipts_update ON storage.objects;
CREATE POLICY extra_income_receipts_update ON storage.objects FOR UPDATE TO authenticated
 USING (bucket_id='comprovantes' AND (storage.foldername(name))[1]='renda-extra' AND (storage.foldername(name))[2]=auth.uid()::text)
 WITH CHECK (bucket_id='comprovantes' AND (storage.foldername(name))[1]='renda-extra' AND (storage.foldername(name))[2]=auth.uid()::text);
NOTIFY pgrst,'reload schema';
