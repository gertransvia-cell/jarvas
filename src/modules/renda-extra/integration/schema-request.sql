-- Solicitação de schema para aplicação pelo Lovable Cloud.
-- Não aplicar manualmente pelo Git: AGENTS.md determina que o Lovable gerencie o banco.
CREATE EXTENSION IF NOT EXISTS pgcrypto;

CREATE TABLE public.extra_income_vehicle_costs (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(), user_id uuid NOT NULL DEFAULT auth.uid(),
  vehicle_name text NOT NULL DEFAULT '', annual_estimated_km numeric NOT NULL DEFAULT 15000 CHECK (annual_estimated_km > 0),
  fuel_price_cents bigint NOT NULL DEFAULT 0 CHECK (fuel_price_cents >= 0), fuel_consumption_kml numeric NOT NULL DEFAULT 1 CHECK (fuel_consumption_kml > 0),
  oil_change_interval_km numeric NOT NULL DEFAULT 6000 CHECK (oil_change_interval_km > 0), oil_change_cost_cents bigint NOT NULL DEFAULT 0 CHECK (oil_change_cost_cents >= 0),
  tire_change_interval_km numeric NOT NULL DEFAULT 40000 CHECK (tire_change_interval_km > 0), tire_change_cost_cents bigint NOT NULL DEFAULT 0 CHECK (tire_change_cost_cents >= 0),
  annual_ipva_cents bigint NOT NULL DEFAULT 0, annual_licensing_dpvat_cents bigint NOT NULL DEFAULT 0, annual_insurance_cents bigint NOT NULL DEFAULT 0,
  annual_maintenance_cents bigint NOT NULL DEFAULT 0, annual_wash_cents bigint NOT NULL DEFAULT 0, annual_extra_cents bigint NOT NULL DEFAULT 0,
  purchase_value_cents bigint NOT NULL DEFAULT 0, fipe_or_residual_cents bigint NOT NULL DEFAULT 0,
  depreciation_years numeric NOT NULL DEFAULT 5 CHECK (depreciation_years > 0),
  calculated_cost_per_km_cents numeric NOT NULL DEFAULT 0,
  created_at timestamptz NOT NULL DEFAULT now(), updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE public.extra_income_shifts (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(), user_id uuid NOT NULL DEFAULT auth.uid(), date date NOT NULL,
  platform text NOT NULL CHECK (platform IN ('Mercado Livre','Amazon','Shopee','Uber','99 Pop','Particular','Outro')),
  shift_type text CHECK (shift_type IN ('Manhã','Tarde','Noite','Diária')), packages_count integer NOT NULL DEFAULT 0,
  stops_count integer NOT NULL DEFAULT 0, km_driven numeric NOT NULL DEFAULT 0, hours_worked numeric NOT NULL DEFAULT 0,
  gross_cents bigint NOT NULL CHECK (gross_cents >= 0), direct_expenses_cents bigint NOT NULL DEFAULT 0,
  vehicle_cost_cents bigint NOT NULL DEFAULT 0, net_profit_cents bigint NOT NULL DEFAULT 0,
  earnings_per_hour_cents bigint, net_per_km_cents bigint,
  status text NOT NULL DEFAULT 'agendada' CHECK (status IN ('agendada','em_rota','concluida','paga')),
  payment_date date, receipt_storage_path text, revenue_entry_id uuid REFERENCES public.revenue_entries(id) ON DELETE SET NULL,
  notes text NOT NULL DEFAULT '', created_at timestamptz NOT NULL DEFAULT now(), updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE public.extra_income_expenses (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(), user_id uuid NOT NULL DEFAULT auth.uid(),
  shift_id uuid REFERENCES public.extra_income_shifts(id) ON DELETE SET NULL, date date NOT NULL,
  category text NOT NULL CHECK (category IN ('Combustível','Alimentação','Pedágio','Lavagem','Manutenção','Outros')),
  description text NOT NULL DEFAULT '', amount_cents bigint NOT NULL CHECK (amount_cents > 0),
  payment_method text NOT NULL CHECK (payment_method IN ('Dinheiro','Débito','Crédito','Pix')),
  receipt_storage_path text, created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX extra_income_shifts_user_date ON public.extra_income_shifts(user_id,date);
CREATE INDEX extra_income_expenses_user_date ON public.extra_income_expenses(user_id,date);
CREATE INDEX extra_income_vehicle_costs_user ON public.extra_income_vehicle_costs(user_id,created_at DESC);

DO $$ DECLARE t text; BEGIN
  FOREACH t IN ARRAY ARRAY['extra_income_vehicle_costs','extra_income_shifts','extra_income_expenses'] LOOP
    EXECUTE format('ALTER TABLE public.%I ENABLE ROW LEVEL SECURITY',t);
    EXECUTE format('CREATE POLICY %I ON public.%I FOR ALL TO authenticated USING (user_id = auth.uid()) WITH CHECK (user_id = auth.uid())',t||'_own',t);
    EXECUTE format('GRANT SELECT,INSERT,UPDATE,DELETE ON public.%I TO authenticated',t);
  END LOOP;
END $$;
