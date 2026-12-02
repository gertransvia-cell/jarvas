export type CardInstallmentInput = {
  installmentNumber: number;
  totalInstallments: number;
  totalCents: number;
  firstDueOn: string;
};

export type CardInstallment = {
  installmentNumber: number;
  totalInstallments: number;
  period: string;
  dueOn: string;
  amountCents: number;
};

function parseDate(value: string): Date {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) throw new Error("Data inválida.");
  const date = new Date(`${value}T12:00:00.000Z`);
  if (!Number.isFinite(date.getTime()) || date.toISOString().slice(0, 10) !== value) throw new Error("Data inválida.");
  return date;
}

function addMonthsKeepingDay(date: Date, months: number): Date {
  const year = date.getUTCFullYear();
  const month = date.getUTCMonth() + months;
  const targetFirst = new Date(Date.UTC(year, month, 1, 12));
  const lastDay = new Date(Date.UTC(targetFirst.getUTCFullYear(), targetFirst.getUTCMonth() + 1, 0, 12)).getUTCDate();
  return new Date(Date.UTC(targetFirst.getUTCFullYear(), targetFirst.getUTCMonth(), Math.min(date.getUTCDate(), lastDay), 12));
}

/** Distributes every cent exactly once; any remainder is added to the final installment. */
export function buildCardInstallmentSchedule(input: CardInstallmentInput): CardInstallment[] {
  const { installmentNumber, totalInstallments, totalCents } = input;
  if (!Number.isInteger(totalCents) || totalCents <= 0) throw new Error("Valor deve ser positivo em centavos.");
  if (!Number.isInteger(totalInstallments) || totalInstallments < 1 || totalInstallments > 120) throw new Error("Quantidade de parcelas inválida.");
  if (!Number.isInteger(installmentNumber) || installmentNumber !== 1) throw new Error("A geração manual deve começar na primeira parcela.");
  const firstDue = parseDate(input.firstDueOn);
  const base = Math.floor(totalCents / totalInstallments);
  const remainder = totalCents - base * totalInstallments;
  return Array.from({ length: totalInstallments }, (_, index) => {
    const due = addMonthsKeepingDay(firstDue, index);
    const dueOn = due.toISOString().slice(0, 10);
    return {
      installmentNumber: index + 1,
      totalInstallments,
      period: dueOn.slice(0, 7),
      dueOn,
      amountCents: base + (index === totalInstallments - 1 ? remainder : 0),
    };
  });
}

export type CardInvoiceInput = {
  cardId: string;
  period: string;
  totalCents: number;
  status: "open" | "closed" | "paid" | "cancelled";
  origin: "manual" | "open_finance";
};

export type InstallmentProjectionInput = {
  cardId: string;
  period: string;
  amountCents: number;
  status: "planned" | "posted" | "settled" | "cancelled";
};

export type ExistingObligationInput = {
  id: string;
  period: string;
  openCents: number;
};

export type CardLiabilityLinkInput = {
  obligationId: string;
  cardId: string;
  linkedCents: number;
};

export type CardMonthProjection = {
  cardId: string;
  period: string;
  amountCents: number;
  confirmed: boolean;
  source: "invoice" | "installments";
  installmentCount: number;
};

function assertPeriod(period: string) {
  if (!/^\d{4}-(0[1-9]|1[0-2])$/.test(period)) throw new Error("Competência inválida.");
}

function assertCents(amount: number) {
  if (!Number.isSafeInteger(amount) || amount < 0) throw new Error("Valor inválido em centavos.");
}

/** Official invoice total replaces, never stacks with, installment forecasts for that card/period. */
export function projectCardInvoiceMonths(
  invoices: CardInvoiceInput[],
  installments: InstallmentProjectionInput[],
): CardMonthProjection[] {
  const invoiceMap = new Map<string, CardInvoiceInput>();
  for (const invoice of invoices) {
    assertPeriod(invoice.period);
    assertCents(invoice.totalCents);
    if (invoice.status === "cancelled") continue;
    const key = `${invoice.cardId}:${invoice.period}`;
    if (invoiceMap.has(key)) throw new Error("Fatura duplicada para cartão e competência.");
    invoiceMap.set(key, invoice);
  }

  const sums = new Map<string, { amountCents: number; installmentCount: number }>();
  for (const installment of installments) {
    assertPeriod(installment.period);
    assertCents(installment.amountCents);
    if (installment.status === "cancelled" || installment.status === "settled") continue;
    const key = `${installment.cardId}:${installment.period}`;
    if (invoiceMap.has(key)) continue;
    const previous = sums.get(key) ?? { amountCents: 0, installmentCount: 0 };
    previous.amountCents += installment.amountCents;
    previous.installmentCount += 1;
    sums.set(key, previous);
  }

  const result: CardMonthProjection[] = [];
  for (const invoice of invoiceMap.values()) {
    result.push({
      cardId: invoice.cardId, period: invoice.period, amountCents: invoice.totalCents,
      confirmed: true, source: "invoice", installmentCount: 0,
    });
  }
  for (const [key, value] of sums) {
    const [cardId, period] = key.split(":");
    result.push({ cardId: cardId!, period: period!, amountCents: value.amountCents, confirmed: false, source: "installments", installmentCount: value.installmentCount });
  }
  return result.sort((a, b) => a.period.localeCompare(b.period) || a.cardId.localeCompare(b.cardId));
}

/** Combines card projections with ordinary obligations, subtracting only explicit, period-matched overlaps. */
export function combineMonthlyCommitments(
  obligations: ExistingObligationInput[],
  cardProjection: CardMonthProjection[],
  links: CardLiabilityLinkInput[],
): Array<{ period: string; obligationsCents: number; cardsCents: number; totalCents: number }> {
  const projectionByCardPeriod = new Map(cardProjection.map(item => [`${item.cardId}:${item.period}`, item]));
  const linkByObligation = new Map<string, CardLiabilityLinkInput>();
  for (const link of links) {
    assertCents(link.linkedCents);
    if (linkByObligation.has(link.obligationId)) throw new Error("Obrigação vinculada mais de uma vez a cartão.");
    linkByObligation.set(link.obligationId, link);
  }

  const totals = new Map<string, { obligationsCents: number; cardsCents: number }>();
  for (const obligation of obligations) {
    assertPeriod(obligation.period);
    assertCents(obligation.openCents);
    const link = linkByObligation.get(obligation.id);
    const projection = link ? projectionByCardPeriod.get(`${link.cardId}:${obligation.period}`) : undefined;
    const overlap = projection ? Math.min(obligation.openCents, link!.linkedCents) : 0;
    const row = totals.get(obligation.period) ?? { obligationsCents: 0, cardsCents: 0 };
    row.obligationsCents += obligation.openCents - overlap;
    totals.set(obligation.period, row);
  }
  for (const projection of cardProjection) {
    const row = totals.get(projection.period) ?? { obligationsCents: 0, cardsCents: 0 };
    row.cardsCents += projection.amountCents;
    totals.set(projection.period, row);
  }
  return [...totals.entries()].map(([period, value]) => ({
    period, obligationsCents: value.obligationsCents, cardsCents: value.cardsCents,
    totalCents: value.obligationsCents + value.cardsCents,
  })).sort((a, b) => a.period.localeCompare(b.period));
}
