import { describe, expect, it } from "vitest";
import { brlToCents, calculateShiftProfit, calculateVehicleCost, centsToBRL, resolveExtraIncomeWorkspaceId } from "@/lib/finance/extra-income";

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
