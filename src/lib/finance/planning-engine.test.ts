import { describe, expect, it } from "vitest";
import { calculateBenefitLedger, calculatePlanningMonth, isCashIncomeCategory, type PlanningMonthInput } from "./planning-engine";

const base = (overrides: Partial<PlanningMonthInput> = {}): PlanningMonthInput => ({
  period: "2026-01",
  incomes: [{ sourceKey: "revenue:salary:jan", period: "2026-01", expectedCents: 500000, receivedCents: 500000, confidence: "confirmed" }],
  obligations: [{ sourceKey: "annual:water:2026-01", period: "2026-01", expectedCents: 150000, paidCents: 150000 }],
  forecasts: [{ id: "fuel-jan", period: "2026-01", categoryId: "transport", plannedCents: 100000, actualCents: 90000 }],
  benefitOffsets: [], creditUses: [], ...overrides,
});

describe("planning engine", () => {
  it("does not classify benefits, credit received or cancelled entries as cash income", () => {
    expect(isCashIncomeCategory("Salário")).toBe(true);
    expect(isCashIncomeCategory("Renda Extra")).toBe(true);
    expect(isCashIncomeCategory("Empréstimo Devolvido")).toBe(false);
    expect(isCashIncomeCategory("Benefício")).toBe(false);
    expect(isCashIncomeCategory("Crédito recebido")).toBe(false);
    expect(isCashIncomeCategory("Cancelado")).toBe(false);
  });
  it("separates fixed, variable and seasonal income without changing the total", () => {
    const result = calculatePlanningMonth(base({
      incomes: [
        { sourceKey: "salary", period: "2026-01", expectedCents: 300000, confidence: "confirmed", incomeType: "fixed" },
        { sourceKey: "extra", period: "2026-01", expectedCents: 50000, confidence: "probable", incomeType: "variable" },
        { sourceKey: "bonus", period: "2026-01", expectedCents: 100000, confidence: "probable", incomeType: "seasonal" },
      ],
    }));
    expect(result.incomeExpectedCents).toBe(450000);
    expect(result.fixedIncomeExpectedCents).toBe(300000);
    expect(result.variableIncomeExpectedCents).toBe(50000);
    expect(result.seasonalIncomeExpectedCents).toBe(100000);
  });
  it("calculates budget surplus after monthly needs and existing obligations", () => {
    const result = calculatePlanningMonth(base());
    expect(result.budgetResultCents).toBe(250000);
    expect(result.budgetSurplusCents).toBe(250000);
    expect(result.budgetDeficitCents).toBe(0);
  });
  it("keeps credit out of income and preserves the underlying budget deficit", () => {
    const result = calculatePlanningMonth(base({
      incomes: [{ sourceKey: "salary", period: "2026-01", expectedCents: 100000, receivedCents: 100000, confidence: "confirmed" }],
      obligations: [{ sourceKey: "loan", period: "2026-01", expectedCents: 160000, paidCents: 160000 }],
      forecasts: [{ id: "medicine", period: "2026-01", categoryId: "health", plannedCents: 60000, actualCents: 40000 }],
      creditUses: [{ id: "card-cover", period: "2026-01", amountCents: 50000, purpose: "cover-month", source: "credit-card" }],
    }));
    expect(result.incomeExpectedCents).toBe(100000);
    expect(result.budgetDeficitCents).toBe(120000);
    expect(result.creditUsedToCoverMonthCents).toBe(50000);
    expect(result.unfundedCashGapCents).toBe(50000);
  });
  it("does not add duplicated mirrors of the same financial source", () => {
    const result = calculatePlanningMonth(base({
      obligations: [
        { sourceKey: "annual:loan:2026-01", period: "2026-01", expectedCents: 200000, paidCents: 50000 },
        { sourceKey: "annual:loan:2026-01", period: "2026-01", expectedCents: 200000, paidCents: 100000 },
      ],
    }));
    expect(result.obligationsExpectedCents).toBe(200000);
    expect(result.obligationsPaidCents).toBe(100000);
  });
  it("excludes possible income from the base projection", () => {
    const result = calculatePlanningMonth(base({
      incomes: [
        { sourceKey: "salary", period: "2026-01", expectedCents: 300000, confidence: "confirmed" },
        { sourceKey: "possible-job", period: "2026-01", expectedCents: 900000, confidence: "possible" },
      ],
    }));
    expect(result.incomeExpectedCents).toBe(300000);
  });
  it("tracks planned and actual benefit balances separately and limits use to available balance", () => {
    const result = calculateBenefitLedger({
      periods: ["2026-01", "2026-02"],
      benefits: [{ id: "food-card", name: "Vale-alimentação", openingBalanceCents: 10000, eligibleCategoryIds: ["food"] }],
      movements: [
        { id: "credit-jan", benefitId: "food-card", period: "2026-01", kind: "credit", plannedCents: 50000, actualCents: 40000 },
        { id: "use-jan", benefitId: "food-card", period: "2026-01", kind: "use", categoryId: "food", plannedCents: 30000, actualCents: 25000 },
        { id: "use-feb", benefitId: "food-card", period: "2026-02", kind: "use", categoryId: "food", plannedCents: 40000, actualCents: 30000 },
      ],
    });
    expect(result.balances[0]?.closingPlannedCents).toBe(30000);
    expect(result.balances[0]?.closingActualCents).toBe(25000);
    expect(result.balances[1]?.closingPlannedCents).toBe(0);
    expect(result.balances[1]?.unfulfilledPlannedUseCents).toBe(10000);
    expect(result.balances[1]?.unfulfilledActualUseCents).toBe(5000);
  });
  it("rejects benefit use outside eligible categories", () => {
    expect(() => calculateBenefitLedger({
      periods: ["2026-01"],
      benefits: [{ id: "transport", name: "Vale-transporte", openingBalanceCents: 0, eligibleCategoryIds: ["transport"] }],
      movements: [{ id: "bad-use", benefitId: "transport", period: "2026-01", kind: "use", categoryId: "food", plannedCents: 100, actualCents: 0 }],
    })).toThrow("Categoria não permitida");
  });
  it("expires the remaining benefit balance after its final valid month", () => {
    const result = calculateBenefitLedger({
      periods: ["2026-01", "2026-02"],
      benefits: [{ id: "gas", name: "Vale-gás", openingBalanceCents: 30000, eligibleCategoryIds: ["home"], validThrough: "2026-01" }],
      movements: [{ id: "expired-use", benefitId: "gas", period: "2026-02", kind: "use", categoryId: "home", plannedCents: 10000, actualCents: 10000 }],
    });
    expect(result.balances[0]?.expiredPlannedCents).toBe(30000);
    expect(result.balances[0]?.closingPlannedCents).toBe(0);
    expect(result.balances[1]?.openingPlannedCents).toBe(0);
    expect(result.balances[1]?.unfulfilledPlannedUseCents).toBe(10000);
    expect(result.balances[1]?.unfulfilledActualUseCents).toBe(10000);
  });
  it("places late receipts, payments and realized forecasts in their actual cash month", () => {
    const result = calculatePlanningMonth(base({
      incomes: [{ sourceKey: "late-income", period: "2025-12", expectedCents: 200000, receivedCents: 200000, receivedPeriod: "2026-01", confidence: "confirmed" }],
      obligations: [{ sourceKey: "late-bill", period: "2025-12", expectedCents: 30000, paidCents: 30000, paidPeriod: "2026-01" }],
      forecasts: [{ id: "late-need", period: "2025-12", categoryId: "health", plannedCents: 50000, actualCents: 40000, actualPeriod: "2026-01" }],
    }));
    expect(result.incomeExpectedCents).toBe(0);
    expect(result.incomeReceivedCents).toBe(200000);
    expect(result.obligationsExpectedCents).toBe(0);
    expect(result.obligationsPaidCents).toBe(30000);
    expect(result.needsPlannedCents).toBe(0);
    expect(result.needsActualCents).toBe(40000);
    expect(result.actualCashResultCents).toBe(130000);
  });
  it("applies benefits only to their matching planned and realized category needs", () => {
    const result = calculatePlanningMonth(base({
      forecasts: [{ id: "food", period: "2026-01", categoryId: "food", plannedCents: 90000, actualCents: 80000 }],
      benefitOffsets: [{ period: "2026-01", categoryId: "food", plannedCents: 50000, actualCents: 30000 }],
    }));
    expect(result.needsAfterBenefitsCents).toBe(40000);
    expect(result.needsActualAfterBenefitsCents).toBe(50000);
    expect(result.benefitsPlannedCents).toBe(50000);
    expect(result.benefitsUsedCents).toBe(30000);
  });
  it("carries benefit balances from historical periods into the selected year", () => {
    const result = calculateBenefitLedger({
      periods: ["2025-12", "2026-01"],
      benefits: [{ id: "food-card", name: "Vale-alimentação", openingBalanceCents: 10000, eligibleCategoryIds: ["food"] }],
      movements: [
        { id: "credit-dec", benefitId: "food-card", period: "2025-12", kind: "credit", plannedCents: 50000, actualCents: 40000 },
        { id: "use-dec", benefitId: "food-card", period: "2025-12", kind: "use", categoryId: "food", plannedCents: 30000, actualCents: 20000 },
      ],
    });
    expect(result.balances[0]?.closingPlannedCents).toBe(30000);
    expect(result.balances[0]?.closingActualCents).toBe(30000);
    expect(result.balances[1]?.openingPlannedCents).toBe(30000);
    expect(result.balances[1]?.openingActualCents).toBe(30000);
  });
  it("excludes cancelled needs from budget and realized cash totals", () => {
    const result = calculatePlanningMonth(base({
      forecasts: [{
        id: "cancelled-maintenance", period: "2026-01", categoryId: "home",
        plannedCents: 120000, actualCents: 30000, status: "cancelled",
      }],
    }));
    expect(result.needsPlannedCents).toBe(0);
    expect(result.needsActualCents).toBe(0);
  });
  it("does not treat planned credit-card purchases as month-covering credit", () => {
    const result = calculatePlanningMonth(base({
      creditUses: [{ id: "durable", period: "2026-01", amountCents: 80000, purpose: "planned-purchase", source: "credit-card" }],
    }));
    expect(result.creditUsedCents).toBe(80000);
    expect(result.creditUsedForPurchasesCents).toBe(80000);
    expect(result.creditUsedToCoverMonthCents).toBe(0);
  });
});
