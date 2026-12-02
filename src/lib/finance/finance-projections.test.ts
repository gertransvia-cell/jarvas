import { describe, expect, it } from "vitest";
import { buildCardInstallmentSchedule, combineMonthlyCommitments, projectCardInvoiceMonths } from "./finance-projections";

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
