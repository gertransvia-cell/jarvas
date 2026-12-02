import { describe, expect, it } from "vitest";
import { brlToCents, calculateShiftProfit, calculateVehicleCost, calculateVehicleCostPerKm, centsToBRL, resolveExtraIncomeWorkspaceId } from "@/lib/finance/extra-income";

const vehicle = {
  annual_estimated_km: 36000, fuel_price_cents: 510, fuel_consumption_kml: 12,
  oil_change_interval_km: 6000, oil_change_cost_cents: 30000,
  tire_change_interval_km: 40000, tire_change_cost_cents: 120000,
  annual_ipva_cents: 150000, annual_licensing_dpvat_cents: 14000,
  annual_insurance_cents: 200000, annual_maintenance_cents: 150000,
  annual_wash_cents: 60000, annual_extra_cents: 0,
  purchase_value_cents: 5000000, fipe_or_residual_cents: 4000000, depreciation_years: 1.75,
};

describe("extra income calculations", () => {
  it("calculates variable and fixed cost per km from cents", () => {
    const result = calculateVehicleCost(vehicle);
    expect(result.fuel_cents_per_km).toBeCloseTo(42.5);
    expect(result.oil_cents_per_km).toBe(5);
    expect(result.tires_cents_per_km).toBe(3);
    expect(result.depreciation_annual_cents).toBeCloseTo(571428.571);
    expect(result.total_cents_per_km).toBeGreaterThan(80);
  });
  it("calculates the exact vehicle snapshot used by a delivery shift", () => {
    expect(calculateVehicleCostPerKm({
      annual_estimated_km: 36000,
      projected_lifetime_km: 150000,
      acquisition_value_cents: 5000000,
      residual_value_cents: 4000000,
      fuel_consumption_km_per_unit: 12,
      fuel_unit_price_cents: 510,
      cost_items: [
        { cost_type: "variable_per_km", amount_cents: 4 },
        { cost_type: "replacement_per_interval", amount_cents: 30000, interval_km: 6000 },
        { cost_type: "fixed_annual", amount_cents: 0, annual_amount_cents: 120000 },
        { cost_type: "financing", amount_cents: 0, annual_amount_cents: 60000 },
      ],
    })).toBeCloseTo(63.17, 2);
  });
  it("rejects invalid vehicle-cost denominators and residual values", () => {
    expect(() => calculateVehicleCostPerKm({
      annual_estimated_km: 0, projected_lifetime_km: 100000,
      acquisition_value_cents: 100000, residual_value_cents: 0,
      cost_items: [],
    })).toThrow("Quilometragem anual");
    expect(() => calculateVehicleCostPerKm({
      annual_estimated_km: 10000, projected_lifetime_km: 100000,
      acquisition_value_cents: 100000, residual_value_cents: 120000,
      cost_items: [],
    })).toThrow("Valor residual não pode superar o valor de aquisição.");
  });
  it("calculates route net profit and hourly/km rates", () => {
    expect(calculateShiftProfit(30000, 2500, 100, 84, 5)).toEqual({
      vehicle_cost_cents: 8400, net_profit_cents: 19100,
      earnings_per_hour_cents: 3820, net_per_km_cents: 191,
    });
  });
  it("does not divide by zero for missing time or distance", () => {
    expect(calculateShiftProfit(10000, 0, 0, 80, 0).earnings_per_hour_cents).toBeNull();
    expect(calculateShiftProfit(10000, 0, 0, 80, 0).net_per_km_cents).toBeNull();
  });
  it("requires explicit workspace when more than one membership is active", () => {
    expect(resolveExtraIncomeWorkspaceId(["w1"])).toBe("w1");
    expect(resolveExtraIncomeWorkspaceId(["w1","w2"],"w2")).toBe("w2");
    expect(() => resolveExtraIncomeWorkspaceId(["w1","w2"])).toThrow("Selecione explicitamente um workspace.");
    expect(() => resolveExtraIncomeWorkspaceId(["w1"],"w2")).toThrow("Workspace não autorizado para este usuário.");
    expect(() => resolveExtraIncomeWorkspaceId([])).toThrow("Nenhum workspace ativo foi encontrado para este usuário.");
  });
  it("converts BRL and cents without losing cent precision", () => {
    expect(brlToCents("1.234,56")).toBe(123456);
    expect(brlToCents(19.9)).toBe(1990);
    expect(centsToBRL(1990)).toContain("19,90");
  });
});
