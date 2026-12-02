import { describe, expect, it } from "vitest";
import { calculateBenefitLedger, calculatePlanningMonth } from "@/lib/finance/planning-engine";

describe("Planejamento Orçamentário", () => {
  it("calcula déficit e superávit sem tratar crédito como receita", () => {
    const result = calculatePlanningMonth({
      period: "2026-12",
      incomes: [{ sourceKey: "salary", period: "2026-12", expectedCents: 500000, confidence: "confirmed", incomeType: "fixed" }],
      obligations: [{ sourceKey: "bills", period: "2026-12", expectedCents: 300000 }],
      forecasts: [{ id: "need-1", period: "2026-12", categoryId: "home", plannedCents: 250000 }],
      benefitOffsets: [],
      creditUses: [{ id: "credit-1", period: "2026-12", amountCents: 200000, purpose: "cover-month", source: "credit-card" }],
    });
    expect(result).toMatchObject({
      incomeExpectedCents: 500000,
      obligationsExpectedCents: 300000,
      needsAfterBenefitsCents: 250000,
      budgetResultCents: -50000,
      budgetDeficitCents: 50000,
      creditUsedCents: 200000,
      creditUsedToCoverMonthCents: 200000,
    });
  });

  it("desconta benefícios da necessidade em dinheiro sem alterar a despesa original", () => {
    const ledger = calculateBenefitLedger({
      periods: ["2026-12"],
      benefits: [{ id: "meal", name: "Alimentação", openingBalanceCents: 100000, eligibleCategoryIds: ["food"] }],
      movements: [{ id: "use-1", benefitId: "meal", period: "2026-12", kind: "use", categoryId: "food", plannedCents: 70000, actualCents: 50000, actualPeriod: "2026-12" }],
    });
    const result = calculatePlanningMonth({
      period: "2026-12",
      incomes: [{ sourceKey: "income", period: "2026-12", expectedCents: 300000, confidence: "confirmed" }],
      obligations: [],
      forecasts: [{ id: "food-plan", period: "2026-12", categoryId: "food", plannedCents: 90000, actualCents: 80000, actualPeriod: "2026-12" }],
      benefitOffsets: ledger.offsets,
      creditUses: [],
    });
    expect(result.needsPlannedCents).toBe(90000);
    expect(result.benefitsPlannedCents).toBe(70000);
    expect(result.needsAfterBenefitsCents).toBe(20000);
    expect(result.needsActualAfterBenefitsCents).toBe(30000);
    expect(ledger.balances[0]?.closingPlannedCents).toBe(30000);
  });
});
