import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { DEFAULT_PLANNING_CATEGORIES, isCashIncomeCategory } from "./planning-engine";

type Ctx = { supabase: any; userId: string };
const periodSchema = z.string().regex(/^\d{4}-(0[1-9]|1[0-2])$/, "Competência inválida.");
const uuid = z.string().uuid();
const cents = z.number().int().min(0).max(999999999999);

function nextPeriod(period: string): string {
  const [year = 0, month = 1] = period.split("-").map(Number);
  return month === 12 ? String(year + 1) + "-01-01" : String(year) + "-" + String(month + 1).padStart(2, "0") + "-01";
}
function periodDistance(from: string, to: string): number {
  const [fy = 0, fm = 1] = from.split("-").map(Number), [ty = 0, tm = 1] = to.split("-").map(Number);
  return (ty - fy) * 12 + tm - fm;
}
function mergeById<T extends { id: string }>(...groups: T[][]): T[] {
  const rows = new Map<string, T>();
  for (const group of groups) for (const row of group) rows.set(row.id, { ...(rows.get(row.id) ?? {} as T), ...row });
  return [...rows.values()];
}
async function pages(makeQuery: () => any): Promise<any[]> {
  const result: any[] = [];
  for (let offset = 0; offset < 1000000; offset += 500) {
    const { data, error } = await makeQuery().range(offset, offset + 499);
    if (error) throw new Error(error.message);
    const batch = data ?? [];
    result.push(...batch);
    if (batch.length < 500) return result;
  }
  throw new Error("Limite de segurança excedido na consulta do Planejamento.");
}
function monthOf(date: string | null | undefined): string | null {
  return date && /^\d{4}-\d{2}-\d{2}$/.test(date) ? date.slice(0, 7) : null;
}
function inRange(period: string | null, from: string, to: string): boolean {
  return !!period && period >= from && period <= to;
}

const rangeSchema = z.object({ fromPeriod: periodSchema, toPeriod: periodSchema })
  .refine(v => v.toPeriod >= v.fromPeriod && periodDistance(v.fromPeriod, v.toPeriod) <= 59,
    "O horizonte deve ter entre 1 e 60 meses.");

export const getPlanningWorkspace = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input: unknown) => rangeSchema.parse(input))
  .handler(async ({ data, context }) => {
    const { supabase, userId } = context as Ctx;
    const startDate = data.fromPeriod + "-01";
    const endDate = nextPeriod(data.toPeriod);
    const fromYear = Number(data.fromPeriod.slice(0, 4));
    const toYear = Number(data.toPeriod.slice(0, 4));

    const [revenueDue, revenueReceived, revenueSources, annualRows, billsDue, billsPaid, installmentsDue,
      installmentsPaid, cardInvoices, contracts, profiles, debtLinks, cardSnapshots,
      cardLimits, categories, subcategories, forecastsDue, forecastsActual, benefits, benefitCategories,
      benefitMovesByPlan, benefitMovesByActual, creditUses] = await Promise.all([
      pages(() => supabase.from("revenue_entries").select("id,category,due_date,expected_cents,received_cents,received_date,title,contract_id,source_id")
        .eq("user_id", userId).gte("due_date", startDate).lt("due_date", endDate).order("due_date").order("id")),
      pages(() => supabase.from("revenue_entries").select("id,category,due_date,expected_cents,received_cents,received_date,title,contract_id,source_id")
        .eq("user_id", userId).gte("received_date", startDate).lt("received_date", endDate).order("received_date").order("id")),
      pages(() => supabase.from("revenue_sources").select("id,category,recurring,details").eq("user_id", userId)),
      pages(() => supabase.from("annual_expenses").select("id,year,creditor,expense_kind,expense_source,source_contract_id,source_template_id,consumption_value_type")
        .eq("user_id", userId).gte("year", fromYear).lte("year", toYear).order("year").order("position")),
      pages(() => supabase.from("finance_bills").select("id,source_annual_id,source_period,contract_id,installment_number,creditor,description,due_date,expected_cents,paid_cents,paid_date,is_settled,expense_kind")
        .eq("user_id", userId).gte("due_date", startDate).lt("due_date", endDate).order("due_date").order("id")),
      pages(() => supabase.from("finance_bills").select("id,source_annual_id,source_period,contract_id,installment_number,creditor,description,due_date,expected_cents,paid_cents,paid_date,is_settled,expense_kind")
        .eq("user_id", userId).gte("paid_date", startDate).lt("paid_date", endDate).order("paid_date").order("id")),
      pages(() => supabase.from("installment_entries").select("id,contract_id,number,due_date,expected_cents,paid_cents,paid_date,is_settled,note")
        .eq("user_id", userId).gte("due_date", startDate).lt("due_date", endDate).order("due_date").order("contract_id").order("number")),
      pages(() => supabase.from("installment_entries").select("id,contract_id,number,due_date,expected_cents,paid_cents,paid_date,is_settled,note")
        .eq("user_id", userId).gte("paid_date", startDate).lt("paid_date", endDate).order("paid_date").order("contract_id").order("number")),
      pages(() => supabase.from("finance_card_closed_invoices").select("account_id,annual_expense_id,period,due_date,amount_cents,origin")
        .eq("user_id", userId).gte("due_date", startDate).lt("due_date", endDate).order("due_date").order("account_id")),
      pages(() => supabase.from("installment_contracts").select("id,name,description,archived_at")
        .eq("user_id", userId).order("name")),
      pages(() => supabase.from("finance_account_profiles").select("account_id,annual_expense_id,display_name,card_brand")
        .eq("user_id", userId).order("account_id")),
      pages(() => supabase.from("finance_card_debt_links").select("card_id,liability_key")
        .eq("user_id", userId).order("card_id")),
      pages(() => supabase.from("finance_card_month_snapshots").select("account_id,period,invoice_cents,total_limit_cents,used_limit_cents,available_limit_cents,due_date,closing_date,captured_at")
        .eq("user_id", userId).gte("period", data.fromPeriod).lte("period", data.toPeriod).order("period")),
      pages(() => supabase.from("finance_card_limit_overrides").select("account_id,limit_cents,used_cents")
        .eq("user_id", userId).order("account_id")),
      pages(() => supabase.from("planning_categories").select("*").eq("user_id", userId).order("position").order("name")),
      pages(() => supabase.from("planning_subcategories").select("*").eq("user_id", userId).order("position").order("name")),
      pages(() => supabase.from("planning_forecasts").select("*").eq("user_id", userId)
        .gte("period", data.fromPeriod).lte("period", data.toPeriod).order("period").order("created_at")),
      pages(() => supabase.from("planning_forecasts").select("*").eq("user_id", userId)
        .gte("actual_period", data.fromPeriod).lte("actual_period", data.toPeriod).order("actual_period").order("created_at")),
      pages(() => supabase.from("planning_benefits").select("*").eq("user_id", userId).order("name")),
      pages(() => supabase.from("planning_benefit_categories").select("benefit_id,category_id").eq("user_id", userId)),
      pages(() => supabase.from("planning_benefit_movements").select("*").eq("user_id", userId)
        .lte("period", data.toPeriod).order("period").order("id")),
      pages(() => supabase.from("planning_benefit_movements").select("*").eq("user_id", userId)
        .lte("actual_period", data.toPeriod).order("actual_period").order("id")),
      pages(() => supabase.from("planning_credit_uses").select("*").eq("user_id", userId)
        .gte("period", data.fromPeriod).lte("period", data.toPeriod).order("period").order("created_at")),
    ]);

    const revenues = mergeById(revenueDue, revenueReceived);
    const sourceById = new Map((revenueSources as any[]).map(source => [source.id, source]));
    const bills = mergeById(billsDue, billsPaid);
    const installments = mergeById(installmentsDue, installmentsPaid);
    const movements = mergeById(benefitMovesByPlan, benefitMovesByActual);
    const forecasts = mergeById(forecastsDue, forecastsActual);
    const revenueRows = revenues.filter(row => isCashIncomeCategory(row.category))
      .map(row => ({
        sourceKey: "revenue:" + row.id, period: monthOf(row.due_date)!,
        expectedCents: Number(row.expected_cents ?? 0), receivedCents: row.received_cents == null ? null : Number(row.received_cents),
        receivedPeriod: monthOf(row.received_date), confidence: row.contract_id ? "confirmed" as const : "probable" as const,
        incomeType: (() => { const source: any = row.source_id ? sourceById.get(row.source_id) : null;
          const details = source?.details && typeof source.details === "object" ? source.details : {};
          const explicit = details.planning_income_type;
          if (explicit === "fixed" || explicit === "seasonal" || explicit === "variable") return explicit;
          return source?.category === "Salário" && source?.recurring ? "fixed" as const : "variable" as const;
        })(),
      })).filter(row => inRange(row.period, data.fromPeriod, data.toPeriod) ||
        inRange(row.receivedPeriod, data.fromPeriod, data.toPeriod));

    const monthRows = annualRows.length
      ? await pages(() => supabase.from("annual_expense_months").select("annual_expense_id,month,expected_cents")
          .in("annual_expense_id", annualRows.map((row: any) => row.id)).order("annual_expense_id").order("month"))
      : [];
    const annualById = new Map(annualRows.map((row: any) => [row.id, row]));
    const annualCellKeys = new Set<string>();
    const obligations: any[] = [];
    for (const cell of monthRows) {
      const row: any = annualById.get(cell.annual_expense_id);
      if (!row || cell.expected_cents == null) continue;
      const period = String(row.year) + "-" + String(cell.month).padStart(2, "0");
      if (!inRange(period, data.fromPeriod, data.toPeriod)) continue;
      annualCellKeys.add(row.id + ":" + period);
      obligations.push({
        sourceKey: "annual:" + row.id + ":" + period, period,
        expectedCents: Number(cell.expected_cents), paidCents: null,
      });
    }

    // Pagamentos vinculados são lidos como fluxo efetivo, sem repetir a obrigação anual.
    for (const row of annualRows as any[]) {
      const cells = monthRows.filter((cell: any) => cell.annual_expense_id === row.id && cell.expected_cents != null);
      for (const cell of cells) {
        const period = String(row.year) + "-" + String(cell.month).padStart(2, "0");
        if (!inRange(period, data.fromPeriod, data.toPeriod)) continue;
        const linkedBills = bills.filter((bill: any) => bill.source_annual_id === row.id &&
          (bill.source_period ?? monthOf(bill.due_date)) === period);
        const linkedInstallments = row.source_contract_id
          ? installments.filter((entry: any) => entry.contract_id === row.source_contract_id && monthOf(entry.due_date) === period)
          : [];
        for (const entry of linkedInstallments) if (entry.paid_date && Number(entry.paid_cents ?? 0) > 0) {
          obligations.push({
            sourceKey: "payment:installment:" + entry.contract_id + ":" + entry.number,
            period, expectedCents: 0, paidCents: Number(entry.paid_cents),
            paidPeriod: monthOf(entry.paid_date),
          });
        }
        for (const bill of linkedBills) if (bill.paid_date && Number(bill.paid_cents ?? 0) > 0) {
          const paymentKey = bill.contract_id && bill.installment_number != null
            ? "payment:installment:" + bill.contract_id + ":" + bill.installment_number
            : "payment:annual:" + row.id + ":" + period;
          obligations.push({
            sourceKey: paymentKey, period, expectedCents: 0,
            paidCents: Number(bill.paid_cents), paidPeriod: monthOf(bill.paid_date),
          });
        }
      }
    }

    const installmentKeys = new Set(installments.map((entry: any) => entry.contract_id + ":" + entry.number));
    for (const entry of installments as any[]) {
      const period = monthOf(entry.due_date);
      const paidPeriod = monthOf(entry.paid_date);
      const dueInRange = inRange(period, data.fromPeriod, data.toPeriod);
      const linkedAnnual = (annualRows as any[]).some(row => row.source_contract_id === entry.contract_id &&
        annualCellKeys.has(row.id + ":" + period));
      if (dueInRange && !linkedAnnual) {
        obligations.push({
          sourceKey: "installment:" + entry.id, period, expectedCents: Number(entry.expected_cents ?? 0),
          paidCents: entry.paid_date ? Number(entry.paid_cents ?? 0) : null,
          paidPeriod,
        });
      } else if (!dueInRange && inRange(paidPeriod, data.fromPeriod, data.toPeriod) &&
          Number(entry.paid_cents ?? 0) > 0) {
        // Quitações de parcelas antigas entram no caixa do mês pago, mesmo fora do horizonte de vencimento.
        obligations.push({
          sourceKey: "payment:installment:" + entry.contract_id + ":" + entry.number,
          period: period ?? paidPeriod!, expectedCents: 0,
          paidCents: Number(entry.paid_cents), paidPeriod,
        });
      }
    }
    for (const bill of bills as any[]) {
      const period = monthOf(bill.due_date);
      const paidPeriod = monthOf(bill.paid_date);
      const dueInRange = inRange(period, data.fromPeriod, data.toPeriod);
      const annualPeriod = bill.source_period ?? period;
      const linkedAnnual = !!bill.source_annual_id && annualCellKeys.has(bill.source_annual_id + ":" + annualPeriod);
      const linkedInstallment = !!bill.contract_id && bill.installment_number != null &&
        installmentKeys.has(bill.contract_id + ":" + bill.installment_number);
      if (dueInRange && !linkedAnnual && !linkedInstallment) {
        obligations.push({
          sourceKey: "bill:" + bill.id, period, expectedCents: Number(bill.expected_cents ?? 0),
          paidCents: bill.paid_date ? Number(bill.paid_cents ?? 0) : null,
          paidPeriod,
        });
      } else if (!dueInRange && inRange(paidPeriod, data.fromPeriod, data.toPeriod) &&
          Number(bill.paid_cents ?? 0) > 0) {
        // Baixas atrasadas são preservadas como fluxo efetivo sem recriar a obrigação original.
        const paymentKey = bill.contract_id && bill.installment_number != null
          ? "payment:installment:" + bill.contract_id + ":" + bill.installment_number
          : bill.source_annual_id
            ? "payment:annual:" + bill.source_annual_id + ":" + (annualPeriod ?? period ?? paidPeriod)
            : "payment:bill:" + bill.id;
        obligations.push({
          sourceKey: paymentKey, period: period ?? paidPeriod!, expectedCents: 0,
          paidCents: Number(bill.paid_cents), paidPeriod,
        });
      }
    }

    const debtLinkKeys = new Set((debtLinks as any[]).map(row => row.liability_key));
    for (const invoice of cardInvoices as any[]) {
      const period = monthOf(invoice.due_date) ?? invoice.period;
      if (!inRange(period, data.fromPeriod, data.toPeriod)) continue;
      if (invoice.annual_expense_id && annualCellKeys.has(invoice.annual_expense_id + ":" + period)) continue;
      const month = Number(period.slice(5, 7));
      const linkedLiability = invoice.annual_expense_id
        ? "annual:" + invoice.annual_expense_id + ":" + month
        : "";
      if (linkedLiability && debtLinkKeys.has(linkedLiability) &&
        obligations.some(item => item.sourceKey === linkedLiability || item.sourceKey.startsWith("annual:" + invoice.annual_expense_id + ":"))) continue;
      obligations.push({
        sourceKey: "card-invoice:" + invoice.account_id + ":" + period, period,
        expectedCents: Number(invoice.amount_cents ?? 0), paidCents: null,
      });
    }

    const categoryIdsByBenefit = new Map<string, string[]>();
    for (const row of benefitCategories as any[]) {
      categoryIdsByBenefit.set(row.benefit_id, [...(categoryIdsByBenefit.get(row.benefit_id) ?? []), row.category_id]);
    }
    return {
      range: { fromPeriod: data.fromPeriod, toPeriod: data.toPeriod },
      incomes: revenueRows,
      obligations,
      categories: categories ?? [],
      subcategories: subcategories ?? [],
      forecasts: (forecasts as any[]).map(row => ({
        id: row.id, period: row.period, categoryId: row.category_id, subcategoryId: row.subcategory_id,
        plannedCents: Number(row.planned_cents), actualCents: row.actual_cents == null ? null : Number(row.actual_cents),
        actualPeriod: row.actual_period, title: row.title, status: row.status, note: row.note,
      })),
      benefits: (benefits as any[]).map(row => ({
        id: row.id, name: row.name, openingBalanceCents: Number(row.opening_balance_cents),
        eligibleCategoryIds: categoryIdsByBenefit.get(row.id) ?? [], validThrough: row.valid_through,
        benefitType: row.benefit_type, provider: row.provider, active: row.active,
      })),
      benefitMovements: (movements as any[]).map(row => ({
        id: row.id, benefitId: row.benefit_id, period: row.period, actualPeriod: row.actual_period,
        kind: row.movement_type, plannedCents: Number(row.planned_cents),
        actualCents: row.actual_cents == null ? null : Number(row.actual_cents),
        categoryId: row.category_id, note: row.note,
      })),
      creditUses: (creditUses as any[]).map(row => ({
        id: row.id, period: row.period, amountCents: Number(row.amount_cents),
        source: row.source, purpose: row.purpose, note: row.note,
      })),
      cardSnapshots: cardSnapshots ?? [], cardLimits: cardLimits ?? [],
      cardProfiles: profiles ?? [],
      annualCardLinks: (annualRows as any[]).filter(row => row.expense_source === "card").map(row => ({
        id: row.id, templateId: row.source_template_id ?? row.id, year: row.year, creditor: row.creditor,
      })),
      contracts: (contracts as any[]).map(row => ({ id: row.id, name: row.name, description: row.description, archivedAt: row.archived_at })),
    };
  });

export const seedPlanningCategories = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    const { supabase, userId } = context as Ctx;
    const { data: existing, error } = await supabase.from("planning_categories")
      .select("id,name").eq("user_id", userId).is("archived_at", null);
    if (error) throw new Error(error.message);
    const byName = new Map((existing ?? []).map((row: any) => [row.name.toLocaleLowerCase("pt-BR"), row.id]));
    let created = 0;
    for (const [position, item] of DEFAULT_PLANNING_CATEGORIES.entries()) {
      let categoryId = byName.get(item.name.toLocaleLowerCase("pt-BR")) as string | undefined;
      if (!categoryId) {
        const { data, error: insertError } = await supabase.from("planning_categories")
          .insert({ user_id: userId, name: item.name, position }).select("id").single();
        if (insertError) throw new Error(insertError.message);
        categoryId = data.id; created++;
      }
      const { data: existingSubs, error: subError } = await supabase.from("planning_subcategories")
        .select("name").eq("user_id", userId).eq("category_id", categoryId).is("archived_at", null);
      if (subError) throw new Error(subError.message);
      const names = new Set((existingSubs ?? []).map((row: any) => row.name.toLocaleLowerCase("pt-BR")));
      const missing = item.subcategories.filter(name => !names.has(name.toLocaleLowerCase("pt-BR")));
      if (missing.length) {
        const { error: insertSubsError } = await supabase.from("planning_subcategories").insert(
          missing.map((name, index) => ({ user_id: userId, category_id: categoryId, name, position: index })),
        );
        if (insertSubsError) throw new Error(insertSubsError.message);
      }
    }
    return { created };
  });

export const savePlanningCategory = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input: unknown) => z.object({ id: uuid.optional(), name: z.string().trim().min(1).max(100), position: z.number().int().min(0).max(10000).default(0) }).parse(input))
  .handler(async ({ data, context }) => {
    const { supabase, userId } = context as Ctx;
    const query = data.id
      ? supabase.from("planning_categories").update({ name: data.name, position: data.position }).eq("id", data.id).eq("user_id", userId)
      : supabase.from("planning_categories").insert({ user_id: userId, name: data.name, position: data.position });
    const { data: row, error } = await query.select("id").single();
    if (error) throw new Error(error.message);
    return { id: row.id };
  });

export const savePlanningSubcategory = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input: unknown) => z.object({ id: uuid.optional(), categoryId: uuid, name: z.string().trim().min(1).max(100), position: z.number().int().min(0).max(10000).default(0) }).parse(input))
  .handler(async ({ data, context }) => {
    const { supabase, userId } = context as Ctx;
    const { data: category, error: categoryError } = await supabase.from("planning_categories").select("id")
      .eq("id", data.categoryId).eq("user_id", userId).maybeSingle();
    if (categoryError || !category) throw new Error("Categoria não encontrada neste cadastro.");
    const query = data.id
      ? supabase.from("planning_subcategories").update({ category_id: data.categoryId, name: data.name, position: data.position }).eq("id", data.id).eq("user_id", userId)
      : supabase.from("planning_subcategories").insert({ user_id: userId, category_id: data.categoryId, name: data.name, position: data.position });
    const { data: row, error } = await query.select("id").single();
    if (error) throw new Error(error.message);
    return { id: row.id };
  });

export const savePlanningForecast = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input: unknown) => z.object({
    id: uuid.optional(), categoryId: uuid, subcategoryId: uuid.nullable().optional(),
    period: periodSchema, title: z.string().trim().min(1).max(160),
    plannedCents: cents, actualCents: cents.nullable().optional(), actualPeriod: periodSchema.nullable().optional(),
    status: z.enum(["estimated","confirmed","changed","cancelled","realized"]).default("estimated"),
    note: z.string().max(2000).default(""),
  }).parse(input))
  .handler(async ({ data, context }) => {
    const { supabase, userId } = context as Ctx;
    const { data: category, error: categoryError } = await supabase.from("planning_categories").select("id")
      .eq("id", data.categoryId).eq("user_id", userId).maybeSingle();
    if (categoryError || !category) throw new Error("Categoria não encontrada.");
    if (data.subcategoryId) {
      const { data: subcategory, error } = await supabase.from("planning_subcategories").select("id")
        .eq("id", data.subcategoryId).eq("category_id", data.categoryId).eq("user_id", userId).maybeSingle();
      if (error || !subcategory) throw new Error("Subcategoria não pertence à categoria selecionada.");
    }
    const payload = {
      user_id: userId, category_id: data.categoryId, subcategory_id: data.subcategoryId ?? null,
      period: data.period, title: data.title, planned_cents: data.plannedCents,
      actual_cents: data.actualCents ?? null, actual_period: data.actualPeriod ?? null,
      status: data.status, note: data.note, updated_at: new Date().toISOString(),
    };
    const query = data.id
      ? supabase.from("planning_forecasts").update(payload).eq("id", data.id).eq("user_id", userId)
      : supabase.from("planning_forecasts").insert(payload);
    const { data: row, error } = await query.select("id").single();
    if (error) throw new Error(error.message);
    return { id: row.id };
  });

export const savePlanningBenefit = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input: unknown) => z.object({
    id: uuid.optional(), name: z.string().trim().min(1).max(120),
    benefitType: z.enum(["food","gas","transport","social","health","other"]).default("other"),
    provider: z.string().max(160).default(""), openingBalanceCents: cents,
    validThrough: periodSchema.nullable().optional(), active: z.boolean().default(true),
    eligibleCategoryIds: z.array(uuid).max(100).default([]),
  }).parse(input))
  .handler(async ({ data, context }) => {
    const { supabase, userId } = context as Ctx;
    if (data.eligibleCategoryIds.length) {
      const { data: owned, error } = await supabase.from("planning_categories").select("id")
        .eq("user_id", userId).in("id", data.eligibleCategoryIds);
      if (error || (owned ?? []).length !== new Set(data.eligibleCategoryIds).size) throw new Error("Uma ou mais categorias não pertencem ao usuário.");
    }
    const payload = {
      user_id: userId, name: data.name, benefit_type: data.benefitType, provider: data.provider,
      opening_balance_cents: data.openingBalanceCents, valid_through: data.validThrough ?? null,
      active: data.active, updated_at: new Date().toISOString(),
    };
    const query = data.id
      ? supabase.from("planning_benefits").update(payload).eq("id", data.id).eq("user_id", userId)
      : supabase.from("planning_benefits").insert(payload);
    const { data: benefit, error } = await query.select("id").single();
    if (error) throw new Error(error.message);
    const { error: deleteError } = await supabase.from("planning_benefit_categories")
      .delete().eq("user_id", userId).eq("benefit_id", benefit.id);
    if (deleteError) throw new Error(deleteError.message);
    if (data.eligibleCategoryIds.length) {
      const { error: insertError } = await supabase.from("planning_benefit_categories").insert(
        data.eligibleCategoryIds.map(categoryId => ({ user_id: userId, benefit_id: benefit.id, category_id: categoryId })),
      );
      if (insertError) throw new Error(insertError.message);
    }
    return { id: benefit.id };
  });

export const savePlanningBenefitMovement = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input: unknown) => z.object({
    id: uuid.optional(), benefitId: uuid, period: periodSchema, actualPeriod: periodSchema.nullable().optional(),
    kind: z.enum(["credit","use","expiry"]), categoryId: uuid.nullable().optional(),
    plannedCents: cents, actualCents: cents.nullable().optional(), note: z.string().max(2000).default(""),
  }).parse(input))
  .handler(async ({ data, context }) => {
    const { supabase, userId } = context as Ctx;
    const { data: benefit, error } = await supabase.from("planning_benefits").select("id")
      .eq("id", data.benefitId).eq("user_id", userId).maybeSingle();
    if (error || !benefit) throw new Error("Benefício não encontrado.");
    if (data.kind === "use" && !data.categoryId) throw new Error("Informe a categoria atendida pelo benefício.");
    if (data.categoryId) {
      const { data: category } = await supabase.from("planning_categories").select("id")
        .eq("id", data.categoryId).eq("user_id", userId).maybeSingle();
      if (!category) throw new Error("Categoria do benefício não encontrada.");
    }
    if (data.kind === "use") {
      const { data: eligible, error: eligibilityError } = await supabase.from("planning_benefit_categories")
        .select("category_id").eq("user_id", userId).eq("benefit_id", data.benefitId);
      if (eligibilityError) throw new Error(eligibilityError.message);
      const eligibleIds = (eligible ?? []).map((row: any) => row.category_id);
      if (eligibleIds.length && !eligibleIds.includes(data.categoryId)) {
        throw new Error("Este benefício não pode atender à categoria selecionada.");
      }
    }
    const payload = {
      user_id: userId, benefit_id: data.benefitId, period: data.period,
      actual_period: data.actualPeriod ?? null, movement_type: data.kind,
      category_id: data.categoryId ?? null, planned_cents: data.plannedCents,
      actual_cents: data.actualCents ?? null, note: data.note,
    };
    const query = data.id
      ? supabase.from("planning_benefit_movements").update(payload).eq("id", data.id).eq("user_id", userId)
      : supabase.from("planning_benefit_movements").insert(payload);
    const { data: row, error: saveError } = await query.select("id").single();
    if (saveError) throw new Error(saveError.message);
    return { id: row.id };
  });

export const savePlanningCreditUse = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input: unknown) => z.object({
    id: uuid.optional(), period: periodSchema, amountCents: z.number().int().positive().max(999999999999),
    source: z.enum(["credit-card","loan","overdraft","other"]),
    purpose: z.enum(["cover-month","planned-purchase","other"]), note: z.string().max(2000).default(""),
  }).parse(input))
  .handler(async ({ data, context }) => {
    const { supabase, userId } = context as Ctx;
    const payload = {
      user_id: userId, period: data.period, amount_cents: data.amountCents,
      source: data.source, purpose: data.purpose, note: data.note,
    };
    const query = data.id
      ? supabase.from("planning_credit_uses").update(payload).eq("id", data.id).eq("user_id", userId)
      : supabase.from("planning_credit_uses").insert(payload);
    const { data: row, error } = await query.select("id").single();
    if (error) throw new Error(error.message);
    return { id: row.id };
  });


export const archivePlanningCategory = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input: unknown) => z.object({ id: uuid }).parse(input))
  .handler(async ({ data, context }) => {
    const { supabase, userId } = context as Ctx;
    const archivedAt = new Date().toISOString();
    const { data: category, error } = await supabase.from("planning_categories")
      .update({ archived_at: archivedAt }).eq("id", data.id).eq("user_id", userId)
      .is("archived_at", null).select("id").single();
    if (error || !category) throw new Error(error?.message ?? "Categoria não encontrada.");
    const { error: subcategoryError } = await supabase.from("planning_subcategories")
      .update({ archived_at: archivedAt }).eq("category_id", data.id).eq("user_id", userId).is("archived_at", null);
    if (subcategoryError) throw new Error(subcategoryError.message);
    return { id: category.id };
  });

export const archivePlanningSubcategory = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input: unknown) => z.object({ id: uuid }).parse(input))
  .handler(async ({ data, context }) => {
    const { supabase, userId } = context as Ctx;
    const { data: subcategory, error } = await supabase.from("planning_subcategories")
      .update({ archived_at: new Date().toISOString() }).eq("id", data.id).eq("user_id", userId)
      .is("archived_at", null).select("id").single();
    if (error || !subcategory) throw new Error(error?.message ?? "Subcategoria não encontrada.");
    return { id: subcategory.id };
  });


export const savePlanningForecastBatch = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input: unknown) => z.object({
    categoryId: uuid, subcategoryId: uuid.nullable().optional(),
    title: z.string().trim().min(1).max(160),
    entries: z.array(z.object({ period: periodSchema, plannedCents: cents })).min(1).max(12),
  }).parse(input))
  .handler(async ({ data, context }) => {
    const { supabase, userId } = context as Ctx;
    const { data: category, error: categoryError } = await supabase.from("planning_categories").select("id")
      .eq("id", data.categoryId).eq("user_id", userId).is("archived_at", null).maybeSingle();
    if (categoryError || !category) throw new Error("Categoria não encontrada.");
    if (data.subcategoryId) {
      const { data: subcategory, error } = await supabase.from("planning_subcategories").select("id")
        .eq("id", data.subcategoryId).eq("category_id", data.categoryId).eq("user_id", userId)
        .is("archived_at", null).maybeSingle();
      if (error || !subcategory) throw new Error("Subcategoria não pertence à categoria selecionada.");
    }
    const periods = data.entries.map(entry => entry.period);
    if (new Set(periods).size !== periods.length) throw new Error("Há competências repetidas na distribuição mensal.");
    const { data: rows, error } = await supabase.from("planning_forecasts").insert(
      data.entries.map(entry => ({
        user_id: userId, category_id: data.categoryId, subcategory_id: data.subcategoryId ?? null,
        period: entry.period, title: data.title, planned_cents: entry.plannedCents,
        status: "estimated", note: "", updated_at: new Date().toISOString(),
      })),
    ).select("id");
    if (error) throw new Error(error.message);
    return { created: rows?.length ?? 0 };
  });
