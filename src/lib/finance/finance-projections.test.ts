import { describe, expect, it } from "vitest";
import { buildCardInstallmentSchedule, combineMonthlyCommitments, projectCardInvoiceMonths, projectProviderInstallmentRows } from "./finance-projections";

describe("projeção financeira de cartões", () => {
  it("distribui os centavos sem perder nem criar valor", () => {
    const schedule = buildCardInstallmentSchedule({ installmentNumber: 1, totalInstallments: 3, totalCents: 10000, firstDueOn: "2026-12-31" });
    expect(schedule.map(x => x.amountCents)).toEqual([3333, 3333, 3334]);
    expect(schedule.map(x => x.dueOn)).toEqual(["2026-12-31", "2027-01-31", "2027-02-28"]);
    expect(schedule.reduce((sum, x) => sum + x.amountCents, 0)).toBe(10000);
  });

  it("usa a fatura oficial em vez de somar novamente as parcelas do mesmo período", () => {
    const projection = projectCardInvoiceMonths(
      [{ cardId: "card-a", period: "2027-01", totalCents: 125000, status: "closed", origin: "manual" }],
      [
        { cardId: "card-a", period: "2027-01", amountCents: 30000, status: "posted" },
        { cardId: "card-a", period: "2027-01", amountCents: 20000, status: "planned" },
        { cardId: "card-a", period: "2027-02", amountCents: 20000, status: "planned" },
      ],
    );
    expect(projection).toEqual([
      { cardId: "card-a", period: "2027-01", amountCents: 125000, confirmed: true, source: "invoice", installmentCount: 0 },
      { cardId: "card-a", period: "2027-02", amountCents: 20000, confirmed: false, source: "installments", installmentCount: 1 },
    ]);
  });

  it("combina obrigações e faturas, abatendo apenas vínculos explícitos na mesma competência", () => {
    const projection = projectCardInvoiceMonths(
      [{ cardId: "card-a", period: "2027-01", totalCents: 10000, status: "closed", origin: "open_finance" }],
      [],
    );
    const result = combineMonthlyCommitments(
      [
        { id: "obligation-linked", period: "2027-01", openCents: 4000 },
        { id: "obligation-other", period: "2027-01", openCents: 7000 },
      ],
      projection,
      [{ obligationId: "obligation-linked", cardId: "card-a", linkedCents: 4000 }],
    );
    expect(result).toEqual([{ period: "2027-01", obligationsCents: 7000, cardsCents: 10000, totalCents: 17000 }]);
  });

  it("ignora parcelas canceladas/quitadas e faturas canceladas", () => {
    const projection = projectCardInvoiceMonths(
      [{ cardId: "card-a", period: "2027-01", totalCents: 10000, status: "cancelled", origin: "manual" }],
      [
        { cardId: "card-a", period: "2027-01", amountCents: 2000, status: "settled" },
        { cardId: "card-a", period: "2027-01", amountCents: 3000, status: "cancelled" },
        { cardId: "card-a", period: "2027-01", amountCents: 5000, status: "planned" },
      ],
    );
    expect(projection[0]?.amountCents).toBe(5000);
  });
});

describe("projeção de parcelas informadas pelo Open Finance", () => {
  it("continua a partir da última parcela observada e não duplica a mesma compra", () => {
    const rows = projectProviderInstallmentRows([
      { id: "tx-1", description: "Loja 1/6", amountCents: 12500, period: "2026-11", installmentNumber: 1, totalInstallments: 6 },
      { id: "tx-2", description: "Loja 2/6", amountCents: 12500, period: "2026-12", installmentNumber: 2, totalInstallments: 6 },
    ], 15);
    expect(rows.map(row => [row.installmentNumber, row.period, row.amountCents])).toEqual([
      [2, "2026-12", 12500], [3, "2027-01", 12500], [4, "2027-02", 12500],
      [5, "2027-03", 12500], [6, "2027-04", 12500],
    ]);
  });

  it("preserva compras distintas com descrição e valor iguais", () => {
    const rows = projectProviderInstallmentRows([
      { id: "a1", description: "Loja", amountCents: 5000, period: "2026-12", installmentNumber: 1, totalInstallments: 2 },
      { id: "b1", description: "Loja", amountCents: 5000, period: "2026-12", installmentNumber: 1, totalInstallments: 2 },
    ], 10);
    expect(rows).toHaveLength(4);
    expect(rows.filter(row => row.installmentNumber === 2)).toHaveLength(2);
  });
});
