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

export type ProviderInstallmentInput = {
  id: string;
  description: string;
  amountCents: number;
  period: string;
  installmentNumber: number | null;
  totalInstallments: number | null;
  purchaseDate?: string | null;
};

export type ProviderInstallmentProjection = {
  providerTransactionId: string;
  installmentNumber: number;
  totalInstallments: number;
  period: string;
  dueOn: string;
  amountCents: number;
};

/** Builds current/future installment rows from provider evidence without duplicating consecutive snapshots of the same purchase. */
export function projectProviderInstallmentRows(
  transactions: ProviderInstallmentInput[],
  dueDay: number,
): ProviderInstallmentProjection[] {
  if (!Number.isInteger(dueDay) || dueDay < 1 || dueDay > 31) throw new Error("Dia de vencimento inválido.");
  const groups = new Map<string, ProviderInstallmentInput[]>();
  for (const tx of transactions) {
    if (!tx.installmentNumber || !tx.totalInstallments || tx.totalInstallments <= 1
      || tx.installmentNumber > tx.totalInstallments || tx.totalInstallments > 120) continue;
    assertPeriod(tx.period);
    assertCents(tx.amountCents);
    if (tx.amountCents <= 0 || !tx.id) continue;
    const description = tx.description.trim().toLowerCase()
      .replace(/\b\d{1,3}\s*\/\s*\d{1,3}\b/g, "")
      .replace(/\s+/g, " ");
    const key = `${description}:${tx.amountCents}:${tx.totalInstallments}:${tx.purchaseDate?.slice(0, 10) ?? ""}`;
    groups.set(key, [...(groups.get(key) ?? []), tx]);
  }

  const output: ProviderInstallmentProjection[] = [];
  for (const group of groups.values()) {
    const byNumber = new Map<number, ProviderInstallmentInput[]>();
    for (const tx of group) {
      const n = tx.installmentNumber!;
      const rows = byNumber.get(n) ?? [];
      if (!rows.some(row => row.id === tx.id)) rows.push(tx);
      byNumber.set(n, rows);
    }
    const duplicateCount = Math.max(...[...byNumber.values()].map(rows => rows.length));
    const slots: ProviderInstallmentInput[][] = Array.from({ length: duplicateCount }, () => []);
    for (const rows of byNumber.values()) {
      rows.sort((a, b) => b.period.localeCompare(a.period) || b.id.localeCompare(a.id));
      rows.forEach((tx, index) => slots[index]?.push(tx));
    }
    for (const slot of slots) {
      slot.sort((a, b) => (b.installmentNumber ?? 0) - (a.installmentNumber ?? 0)
        || b.period.localeCompare(a.period) || b.id.localeCompare(a.id));
      const latest = slot[0];
      if (!latest) continue;
      const start = latest.installmentNumber!;
      for (let n = start; n <= latest.totalInstallments!; n++) {
        const [year, month] = latest.period.split("-").map(Number);
        const monthIndex = month! - 1 + n - start;
        const dueYear = year! + Math.floor(monthIndex / 12);
        const dueMonth = monthIndex % 12 + 1;
        const lastDay = new Date(Date.UTC(dueYear, dueMonth, 0, 12)).getUTCDate();
        const dueOn = `${dueYear}-${String(dueMonth).padStart(2, "0")}-${String(Math.min(dueDay, lastDay)).padStart(2, "0")}`;
        output.push({
          providerTransactionId: latest.id,
          installmentNumber: n,
          totalInstallments: latest.totalInstallments!,
          period: dueOn.slice(0, 7),
          dueOn,
          amountCents: latest.amountCents,
        });
      }
    }
  }
  return output.sort((a, b) => a.period.localeCompare(b.period)
    || a.providerTransactionId.localeCompare(b.providerTransactionId)
    || a.installmentNumber - b.installmentNumber);
}
