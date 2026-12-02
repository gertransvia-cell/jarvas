export type VehicleCostInput = {
  annual_estimated_km: number;
  fuel_price_cents: number;
  fuel_consumption_kml: number;
  oil_change_interval_km: number;
  oil_change_cost_cents: number;
  tire_change_interval_km: number;
  tire_change_cost_cents: number;
  annual_ipva_cents: number;
  annual_licensing_dpvat_cents: number;
  annual_insurance_cents: number;
  annual_maintenance_cents: number;
  annual_wash_cents: number;
  annual_extra_cents: number;
  purchase_value_cents: number;
  fipe_or_residual_cents: number;
  depreciation_years: number;
};

export type VehicleCostBreakdown = {
  fuel_cents_per_km: number;
  oil_cents_per_km: number;
  tires_cents_per_km: number;
  variable_cents_per_km: number;
  fixed_annual_cents: number;
  depreciation_annual_cents: number;
  fixed_cents_per_km: number;
  total_cents_per_km: number;
};

const positive = (value: number, field: string) => {
  if (!Number.isFinite(value) || value <= 0) throw new Error(`${field} deve ser maior que zero.`);
  return value;
};
const nonNegative = (value: number, field: string) => {
  if (!Number.isFinite(value) || value < 0) throw new Error(`${field} não pode ser negativo.`);
  return value;
};

/** Todos os valores monetários entram e saem em centavos; arredonda apenas o resultado por km. */
export function calculateVehicleCost(input: VehicleCostInput): VehicleCostBreakdown {
  const annualKm = positive(input.annual_estimated_km, "Quilometragem anual");
  const fuelConsumption = positive(input.fuel_consumption_kml, "Consumo");
  const oilInterval = positive(input.oil_change_interval_km, "Intervalo de óleo");
  const tireInterval = positive(input.tire_change_interval_km, "Durabilidade dos pneus");
  const years = positive(input.depreciation_years, "Prazo de depreciação");
  const fuel = nonNegative(input.fuel_price_cents, "Preço do combustível") / fuelConsumption;
  const oil = nonNegative(input.oil_change_cost_cents, "Custo do óleo") / oilInterval;
  const tires = nonNegative(input.tire_change_cost_cents, "Custo dos pneus") / tireInterval;
  const depreciation = Math.max(0, input.purchase_value_cents - input.fipe_or_residual_cents) / years;
  const fixedAnnual = [
    input.annual_ipva_cents, input.annual_licensing_dpvat_cents, input.annual_insurance_cents,
    input.annual_maintenance_cents, input.annual_wash_cents, input.annual_extra_cents,
  ].reduce((sum, value) => sum + nonNegative(value, "Despesa anual"), 0);
  const variable = fuel + oil + tires;
  const fixedPerKm = (fixedAnnual + depreciation) / annualKm;
  return {
    fuel_cents_per_km: fuel,
    oil_cents_per_km: oil,
    tires_cents_per_km: tires,
    variable_cents_per_km: variable,
    fixed_annual_cents: fixedAnnual,
    depreciation_annual_cents: depreciation,
    fixed_cents_per_km: fixedPerKm,
    total_cents_per_km: Math.round((variable + fixedPerKm) * 100) / 100,
  };
}

export function calculateShiftProfit(grossCents: number, directExpensesCents: number, kmDriven: number, costPerKmCents: number, hoursWorked: number) {
  for (const [name, value] of [["Faturamento bruto", grossCents], ["Despesas diretas", directExpensesCents], ["KM rodado", kmDriven], ["Custo por KM", costPerKmCents], ["Horas trabalhadas", hoursWorked]] as const) {
    nonNegative(value, name);
  }
  const vehicleCostCents = Math.round(kmDriven * costPerKmCents);
  const netProfitCents = grossCents - directExpensesCents - vehicleCostCents;
  return {
    vehicle_cost_cents: vehicleCostCents,
    net_profit_cents: netProfitCents,
    earnings_per_hour_cents: hoursWorked > 0 ? Math.round(netProfitCents / hoursWorked) : null,
    net_per_km_cents: kmDriven > 0 ? Math.round(netProfitCents / kmDriven) : null,
  };
}

export function centsToBRL(cents: number) {
  return (cents / 100).toLocaleString("pt-BR", { style: "currency", currency: "BRL" });
}

export function brlToCents(value: string | number) {
  const parsed = typeof value === "number" ? value : Number(value.replace(/\./g, "").replace(",", "."));
  if (!Number.isFinite(parsed)) throw new Error("Valor monetário inválido.");
  return Math.round(parsed * 100);
}

export function resolveExtraIncomeWorkspaceId(memberships: string[], requestedWorkspaceId?: string): string {
  const unique = [...new Set(memberships)];
  if (!unique.length) throw new Error("Nenhum workspace ativo foi encontrado para este usuário.");
  if (requestedWorkspaceId) {
    if (!unique.includes(requestedWorkspaceId)) throw new Error("Workspace não autorizado para este usuário.");
    return requestedWorkspaceId;
  }
  if (unique.length > 1) throw new Error("Selecione explicitamente um workspace.");
  return unique[0];
}

export type ExtraIncomeCostItemInput = {
  cost_type: "variable_per_km" | "fixed_annual" | "replacement_per_interval" | "financing" | "opportunity";
  amount_cents: number;
  interval_km?: number | null;
  annual_amount_cents?: number | null;
};
export function calculateVehicleCostPerKm(input: {
  annual_estimated_km: number;
  projected_lifetime_km: number;
  acquisition_value_cents: number;
  residual_value_cents: number;
  fuel_consumption_km_per_unit?: number | null;
  fuel_unit_price_cents?: number | null;
  cost_items: ExtraIncomeCostItemInput[];
}): number {
  const annualKm = positive(input.annual_estimated_km, "Quilometragem anual");
  const lifetimeKm = positive(input.projected_lifetime_km, "Vida útil projetada");
  const acquisition = nonNegative(input.acquisition_value_cents, "Valor de aquisição");
  const residual = nonNegative(input.residual_value_cents, "Valor residual");
  if (residual > acquisition) throw new Error("Valor residual não pode superar o valor de aquisição.");
  let variable = 0;
  let annualFixed = 0;
  if (input.fuel_consumption_km_per_unit != null && input.fuel_unit_price_cents != null) {
    variable += nonNegative(input.fuel_unit_price_cents, "Preço do combustível") / positive(input.fuel_consumption_km_per_unit, "Consumo");
  }
  for (const item of input.cost_items) {
    const amount = nonNegative(item.amount_cents, "Componente de custo");
    if (item.cost_type === "variable_per_km") variable += amount;
    if (item.cost_type === "replacement_per_interval") {
      variable += amount / positive(item.interval_km ?? 0, "Intervalo de reposição");
    }
    if (["fixed_annual", "financing", "opportunity"].includes(item.cost_type)) {
      annualFixed += nonNegative(item.annual_amount_cents ?? amount, "Custo anual");
    }
  }
  const depreciationPerKm = Math.max(0, acquisition - residual) / lifetimeKm;
  return Math.round((variable + annualFixed / annualKm + depreciationPerKm) * 100) / 100;
}
