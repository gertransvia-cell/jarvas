/**
 * Motor puro do Planejamento Orçamentário.
 * O módulo lê fontes financeiras externas, mas mantém previsões, benefícios e
 * simulações próprios. Valores monetários são centavos inteiros.
 * Créditos nunca são tratados como receita e espelhos são deduplicados por chave técnica.
 */
export type PlanningPeriod = string;
export type IncomeConfidence = "confirmed" | "probable" | "possible";
export type CreditPurpose = "cover-month" | "planned-purchase" | "other";
export type IncomeType = "fixed" | "variable" | "seasonal";

/** Benefícios e crédito recebido não representam renda em dinheiro disponível. */
export function isCashIncomeCategory(category: string): boolean {
  return category !== "Benefício" && category !== "Crédito recebido" && category !== "Empréstimo Devolvido" && category !== "Cancelado";
}

export type PlanningIncome = {
  sourceKey: string; period: PlanningPeriod; expectedCents: number;
  receivedCents?: number | null; receivedPeriod?: PlanningPeriod | null; confidence: IncomeConfidence; incomeType?: IncomeType;
};
export type PlanningObligation = {
  sourceKey: string; period: PlanningPeriod; expectedCents: number; paidCents?: number | null; paidPeriod?: PlanningPeriod | null;
};
export type PlanningForecast = {
  id: string; period: PlanningPeriod; categoryId: string; subcategoryId?: string | null;
  plannedCents: number; actualCents?: number | null; actualPeriod?: PlanningPeriod | null;
  status?: "estimated" | "confirmed" | "changed" | "cancelled" | "realized";
};
export type PlanningBenefit = {
  id: string; name: string; openingBalanceCents: number;
  eligibleCategoryIds: string[]; validThrough?: PlanningPeriod | null;
};
export type PlanningBenefitMovement = {
  id: string; benefitId: string; period: PlanningPeriod;
  kind: "credit" | "use" | "expiry"; plannedCents: number;
  actualCents?: number | null; actualPeriod?: PlanningPeriod | null; categoryId?: string | null;
};
export type PlanningBenefitBalance = {
  benefitId: string; period: PlanningPeriod; openingPlannedCents: number;
  openingActualCents: number; creditedPlannedCents: number; creditedActualCents: number;
  usedPlannedCents: number; usedActualCents: number; expiredPlannedCents: number;
  expiredActualCents: number; closingPlannedCents: number; closingActualCents: number;
  unfulfilledPlannedUseCents: number; unfulfilledActualUseCents: number;
};
export type PlanningBenefitOffset = {
  period: PlanningPeriod; categoryId: string; plannedCents: number; actualCents: number; actualPeriod?: PlanningPeriod;
};
export type PlanningCreditUse = {
  id: string; period: PlanningPeriod; amountCents: number; purpose: CreditPurpose;
  source: "credit-card" | "loan" | "overdraft" | "other"; note?: string;
};
export type PlanningMonthInput = {
  period: PlanningPeriod; incomes: PlanningIncome[]; obligations: PlanningObligation[];
  forecasts: PlanningForecast[]; benefitOffsets: PlanningBenefitOffset[];
  creditUses: PlanningCreditUse[];
};
export type PlanningMonthResult = {
  period: PlanningPeriod; incomeExpectedCents: number; incomeReceivedCents: number;
  fixedIncomeExpectedCents: number; variableIncomeExpectedCents: number; seasonalIncomeExpectedCents: number;
  obligationsExpectedCents: number; obligationsPaidCents: number;
  needsPlannedCents: number; needsAfterBenefitsCents: number;
  needsActualCents: number; needsActualAfterBenefitsCents: number;
  benefitsPlannedCents: number; benefitsUsedCents: number;
  budgetResultCents: number; budgetSurplusCents: number; budgetDeficitCents: number;
  actualCashResultCents: number; actualCashSurplusCents: number; actualCashDeficitCents: number;
  creditUsedCents: number; creditUsedToCoverMonthCents: number;
  creditUsedForPurchasesCents: number; unfundedCashGapCents: number;
};

const PERIOD_RE = /^\d{4}-(0[1-9]|1[0-2])$/;
function cents(value: number | null | undefined): number {
  if (value == null) return 0;
  if (!Number.isSafeInteger(value) || value < 0) throw new Error("Valores monetários devem ser centavos inteiros não negativos.");
  return value;
}
function assertPeriod(period: string): void {
  if (!PERIOD_RE.test(period)) throw new Error("Competência inválida; use AAAA-MM.");
}
function sum(values: number[]): number { return values.reduce((total, value) => total + value, 0); }

/** Deduplica espelhos técnicos: a mesma origem nunca é somada duas vezes. */
function uniqueBySource<T extends { sourceKey: string }>(entries: T[], merge: (previous: T, next: T) => T): T[] {
  const byKey = new Map<string, T>();
  for (const entry of entries) {
    if (!entry.sourceKey.trim()) throw new Error("Registro financeiro sem chave de origem.");
    const previous = byKey.get(entry.sourceKey);
    byKey.set(entry.sourceKey, previous ? merge(previous, entry) : entry);
  }
  return [...byKey.values()];
}

export function calculateBenefitLedger(input: {
  periods: PlanningPeriod[]; benefits: PlanningBenefit[]; movements: PlanningBenefitMovement[];
}): { balances: PlanningBenefitBalance[]; offsets: PlanningBenefitOffset[] } {
  const periods = [...new Set(input.periods)].sort();
  periods.forEach(assertPeriod);
  const benefitById = new Map(input.benefits.map(benefit => [benefit.id, benefit]));
  if (benefitById.size !== input.benefits.length) throw new Error("Benefício duplicado.");
  const movementIds = new Set<string>();
  for (const movement of input.movements) {
    assertPeriod(movement.period);
    if (movement.actualPeriod) assertPeriod(movement.actualPeriod);
    if (movementIds.has(movement.id)) throw new Error("Movimentação de benefício duplicada.");
    movementIds.add(movement.id);
    if (!benefitById.has(movement.benefitId)) throw new Error("Movimentação vinculada a benefício inexistente.");
    cents(movement.plannedCents); cents(movement.actualCents);
    if (movement.kind === "use") {
      const benefit = benefitById.get(movement.benefitId)!;
      if (!movement.categoryId || (benefit.eligibleCategoryIds.length &&
        !benefit.eligibleCategoryIds.includes(movement.categoryId))) {
        throw new Error("Categoria não permitida para este benefício.");
      }
    }
  }
  const balances: PlanningBenefitBalance[] = [];
  const offsets = new Map<string, PlanningBenefitOffset>();
  const addOffset = (period: string, categoryId: string, kind: "plannedCents" | "actualCents", amount: number) => {
    const key = period + ":" + categoryId;
    const previous = offsets.get(key) ?? { period, categoryId, plannedCents: 0, actualCents: 0 };
    previous[kind] += amount;
    offsets.set(key, previous);
  };
  for (const benefit of input.benefits) {
    if (benefit.validThrough) assertPeriod(benefit.validThrough);
    let plannedBalance = cents(benefit.openingBalanceCents);
    let actualBalance = cents(benefit.openingBalanceCents);
    for (const period of periods) {
      const plannedMoves = input.movements.filter(m => m.benefitId === benefit.id && m.period === period)
        .sort((a, b) => a.id.localeCompare(b.id));
      const actualMoves = input.movements.filter(m => m.benefitId === benefit.id &&
        (m.actualPeriod ?? (m.actualCents != null ? m.period : "")) === period)
        .sort((a, b) => a.id.localeCompare(b.id));
      if (benefit.validThrough && period > benefit.validThrough) {
        balances.push({
          benefitId: benefit.id, period, openingPlannedCents: 0, openingActualCents: 0,
          creditedPlannedCents: 0, creditedActualCents: 0, usedPlannedCents: 0, usedActualCents: 0,
          expiredPlannedCents: 0, expiredActualCents: 0, closingPlannedCents: 0, closingActualCents: 0,
          unfulfilledPlannedUseCents: sum(plannedMoves.filter(m => m.kind === "use").map(m => cents(m.plannedCents))),
          unfulfilledActualUseCents: sum(actualMoves.filter(m => m.kind === "use").map(m => cents(m.actualCents))),
        });
        plannedBalance = 0; actualBalance = 0;
        continue;
      }
      const openingPlannedCents = plannedBalance, openingActualCents = actualBalance;
      const plannedCredits = plannedMoves.filter(m => m.kind === "credit");
      const actualCredits = actualMoves.filter(m => m.kind === "credit");
      const plannedExpiry = plannedMoves.filter(m => m.kind === "expiry");
      const actualExpiry = actualMoves.filter(m => m.kind === "expiry");
      const plannedUses = plannedMoves.filter(m => m.kind === "use");
      const actualUses = actualMoves.filter(m => m.kind === "use");
      const creditedPlannedCents = sum(plannedCredits.map(m => cents(m.plannedCents)));
      const creditedActualCents = sum(actualCredits.map(m => cents(m.actualCents)));
      plannedBalance += creditedPlannedCents; actualBalance += creditedActualCents;
      const expiredPlannedCents = sum(plannedExpiry.map(m => cents(m.plannedCents)));
      const expiredActualCents = sum(actualExpiry.map(m => cents(m.actualCents)));
      plannedBalance = Math.max(0, plannedBalance - expiredPlannedCents);
      actualBalance = Math.max(0, actualBalance - expiredActualCents);
      let usedPlannedCents = 0, usedActualCents = 0;
      let unfulfilledPlannedUseCents = 0, unfulfilledActualUseCents = 0;
      for (const movement of plannedUses) {
        const request = cents(movement.plannedCents);
        const applied = Math.min(plannedBalance, request);
        plannedBalance -= applied; usedPlannedCents += applied;
        unfulfilledPlannedUseCents += request - applied;
        addOffset(period, movement.categoryId!, "plannedCents", applied);
      }
      for (const movement of actualUses) {
        const request = cents(movement.actualCents);
        const applied = Math.min(actualBalance, request);
        actualBalance -= applied; usedActualCents += applied;
        unfulfilledActualUseCents += request - applied;
        addOffset(movement.actualPeriod ?? movement.period, movement.categoryId!, "actualCents", applied);
      }
      let expiredPlannedTotal = expiredPlannedCents, expiredActualTotal = expiredActualCents;
      if (benefit.validThrough === period) {
        expiredPlannedTotal += plannedBalance; expiredActualTotal += actualBalance;
        plannedBalance = 0; actualBalance = 0;
      }
      balances.push({
        benefitId: benefit.id, period, openingPlannedCents, openingActualCents,
        creditedPlannedCents, creditedActualCents, usedPlannedCents, usedActualCents,
        expiredPlannedCents: expiredPlannedTotal, expiredActualCents: expiredActualTotal,
        closingPlannedCents: plannedBalance, closingActualCents: actualBalance,
        unfulfilledPlannedUseCents, unfulfilledActualUseCents,
      });
    }
  }
  return { balances, offsets: [...offsets.values()] };
}

export function calculatePlanningMonth(input: PlanningMonthInput): PlanningMonthResult {
  assertPeriod(input.period);
  const incomes = uniqueBySource(input.incomes, (previous, next) => ({
    ...previous,
    expectedCents: Math.max(cents(previous.expectedCents), cents(next.expectedCents)),
    receivedCents: Math.max(cents(previous.receivedCents), cents(next.receivedCents)),
    receivedPeriod: previous.receivedPeriod ?? next.receivedPeriod,
    confidence: previous.confidence === "confirmed" || next.confidence === "confirmed" ? "confirmed" : "probable",
  }));
  const obligations = uniqueBySource(input.obligations, (previous, next) => ({
    ...previous,
    expectedCents: Math.max(cents(previous.expectedCents), cents(next.expectedCents)),
    paidCents: Math.max(cents(previous.paidCents), cents(next.paidCents)),
    paidPeriod: previous.paidPeriod ?? next.paidPeriod,
  }));
  const allForecasts = input.forecasts;
  const forecastIds = new Set<string>();
  for (const forecast of allForecasts) {
    assertPeriod(forecast.period);
    if (forecast.actualPeriod) assertPeriod(forecast.actualPeriod);
    if (forecastIds.has(forecast.id)) throw new Error("Previsão duplicada.");
    forecastIds.add(forecast.id); cents(forecast.plannedCents); cents(forecast.actualCents);
  }
  const plannedForecasts = allForecasts.filter(entry => entry.period === input.period && entry.status !== "cancelled");
  const actualForecasts = allForecasts.filter(entry => entry.status !== "cancelled" &&
    (entry.actualPeriod ?? (entry.actualCents != null ? entry.period : "")) === input.period);
  const plannedByCategory = new Map<string, number>(), actualByCategory = new Map<string, number>();
  for (const forecast of plannedForecasts) {
    plannedByCategory.set(forecast.categoryId, (plannedByCategory.get(forecast.categoryId) ?? 0) + cents(forecast.plannedCents));
  }
  for (const forecast of actualForecasts) {
    actualByCategory.set(forecast.categoryId, (actualByCategory.get(forecast.categoryId) ?? 0) + cents(forecast.actualCents));
  }
  let benefitsPlannedCents = 0, benefitsUsedCents = 0;
  for (const offset of input.benefitOffsets) {
    if (offset.period === input.period) {
      const plannedNeed = plannedByCategory.get(offset.categoryId) ?? 0;
      const applied = Math.min(plannedNeed, cents(offset.plannedCents));
      plannedByCategory.set(offset.categoryId, plannedNeed - applied);
      benefitsPlannedCents += applied;
    }
    if ((offset.actualPeriod ?? offset.period) === input.period) {
      const actualNeed = actualByCategory.get(offset.categoryId) ?? 0;
      const applied = Math.min(actualNeed, cents(offset.actualCents));
      actualByCategory.set(offset.categoryId, actualNeed - applied);
      benefitsUsedCents += applied;
    }
  }
  const expectedIncomes = incomes.filter(entry => entry.period === input.period && entry.confidence !== "possible");
  const receivedIncomes = incomes.filter(entry =>
    (entry.receivedPeriod ?? (entry.receivedCents != null ? entry.period : "")) === input.period);
  const expectedObligations = obligations.filter(entry => entry.period === input.period);
  const paidObligations = obligations.filter(entry =>
    (entry.paidPeriod ?? (entry.paidCents != null ? entry.period : "")) === input.period);
  const incomeExpectedCents = sum(expectedIncomes.map(entry => cents(entry.expectedCents)));
  const incomeReceivedCents = sum(receivedIncomes.map(entry => cents(entry.receivedCents)));
  const fixedIncomeExpectedCents = sum(expectedIncomes.filter(entry => entry.incomeType === "fixed").map(entry => cents(entry.expectedCents)));
  const seasonalIncomeExpectedCents = sum(expectedIncomes.filter(entry => entry.incomeType === "seasonal").map(entry => cents(entry.expectedCents)));
  const variableIncomeExpectedCents = sum(expectedIncomes.filter(entry => !entry.incomeType || entry.incomeType === "variable").map(entry => cents(entry.expectedCents)));
  const obligationsExpectedCents = sum(expectedObligations.map(entry => cents(entry.expectedCents)));
  const obligationsPaidCents = sum(paidObligations.map(entry => cents(entry.paidCents)));
  const needsPlannedCents = sum(plannedForecasts.map(entry => cents(entry.plannedCents)));
  const needsAfterBenefitsCents = sum([...plannedByCategory.values()]);
  const needsActualCents = sum(actualForecasts.map(entry => cents(entry.actualCents)));
  const needsActualAfterBenefitsCents = sum([...actualByCategory.values()]);
  const budgetResultCents = incomeExpectedCents - obligationsExpectedCents - needsAfterBenefitsCents;
  const actualCashResultCents = incomeReceivedCents - obligationsPaidCents - needsActualAfterBenefitsCents;
  const creditUses = input.creditUses.filter(entry => entry.period === input.period);
  creditUses.forEach(entry => cents(entry.amountCents));
  const creditUsedCents = sum(creditUses.map(entry => cents(entry.amountCents)));
  const creditUsedToCoverMonthCents = sum(creditUses.filter(entry => entry.purpose === "cover-month").map(entry => cents(entry.amountCents)));
  const creditUsedForPurchasesCents = sum(creditUses.filter(entry => entry.purpose !== "cover-month").map(entry => cents(entry.amountCents)));
  return {
    period: input.period, incomeExpectedCents, incomeReceivedCents,
    fixedIncomeExpectedCents, variableIncomeExpectedCents, seasonalIncomeExpectedCents,
    obligationsExpectedCents, obligationsPaidCents,
    needsPlannedCents, needsAfterBenefitsCents, needsActualCents, needsActualAfterBenefitsCents,
    benefitsPlannedCents, benefitsUsedCents, budgetResultCents,
    budgetSurplusCents: Math.max(0, budgetResultCents), budgetDeficitCents: Math.max(0, -budgetResultCents),
    actualCashResultCents, actualCashSurplusCents: Math.max(0, actualCashResultCents),
    actualCashDeficitCents: Math.max(0, -actualCashResultCents), creditUsedCents,
    creditUsedToCoverMonthCents, creditUsedForPurchasesCents,
    unfundedCashGapCents: Math.max(0, -actualCashResultCents - creditUsedToCoverMonthCents),
  };
}

export const DEFAULT_PLANNING_CATEGORIES = [
  { name: "Moradia e serviços", subcategories: ["Água", "Energia elétrica", "Gás", "Internet e telefone", "Aluguel", "Manutenção da casa"] },
  { name: "Alimentação", subcategories: ["Mercado", "Feira", "Refeições", "Alimentação fora de casa"] },
  { name: "Transporte", subcategories: ["Combustível", "Vale-transporte", "Transporte público", "Aplicativos", "Manutenção do veículo", "Documentação"] },
  { name: "Saúde", subcategories: ["Medicamentos", "Consultas", "Exames", "Tratamentos", "Emergências"] },
  { name: "Família e pessoal", subcategories: ["Educação", "Vestuário", "Cuidados pessoais", "Lazer", "Necessidades familiares"] },
  { name: "Manutenção e bens", subcategories: ["Reparos", "Eletrodomésticos", "Móveis", "Equipamentos", "Melhorias"] },
  { name: "Reservas e provisões", subcategories: ["Emergência", "Reserva financeira", "Despesas sazonais", "Gastos extraordinários"] },
] as const;
