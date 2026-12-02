import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database, Json } from "@/integrations/supabase/foundation.types";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { REVENUE_CATEGORIES, lateCharges, type RevenueEntry, type RevenueContract, type RevenueSource } from "./revenue";
import { contactSchema, installmentPlan } from "./contract-plan";
import { calculateIndexCorrection, correctionReferenceMonths, type MonthlyCorrectionIndex } from "./index-correction";

type Db = SupabaseClient<Database>;
const date = z.string().regex(/^\d{4}-\d{2}-\d{2}$/).refine(v => Number.isFinite(Date.parse(v)) && new Date(v).toISOString().slice(0, 10) === v, "Data inválida.");
const money = z.number().int().min(1).max(999999999999);
const adjustmentSchema = z.object({
  date, original: money, days: z.number().int().min(0), interestCents: z.number().int().min(0),
  fineCents: z.number().int().min(0), correctionCents: z.number().int().min(0),
  total: money, agreed: money, note: z.string().max(2000), rate: z.number().min(-99).max(1000).optional(),
});
async function workspaceId(db: Db, userId: string) {
  const { data, error } = await db.from("workspace_members").select("workspace_id")
    .eq("user_id", userId).eq("status", "active").limit(1).maybeSingle();
  if (error || !data?.workspace_id) throw new Error("Sua conta ainda não possui um workspace ativo.");
  return data.workspace_id;
}
function sourceKind(category: string): "salary" | "benefit" | "sale" | "loan_return" | "extra_income" | "donation" | "investment_return" | "other" {
  if (category === "Salário") return "salary";
  if (category === "Benefício") return "benefit";
  if (category === "Empréstimo Devolvido") return "loan_return";
  if (category === "Renda Extra") return "extra_income";
  if (category === "Doação") return "donation";
  return "other";
}
function categoryName(category: string) {
  const map: Record<string, string> = {
    "Salário": "Salário", "Benefício": "Benefícios", "Crediário": "Vendas e contratos",
    "Empréstimo Devolvido": "Empréstimos devolvidos", "Renda Extra": "Renda extra",
    "Doação": "Doações", "Outros Rendimentos": "Outras receitas",
  };
  return map[category] ?? "Outras receitas";
}
function sourceCategory(kind: string) {
  const map: Record<string, string> = {
    salary: "Salário", benefit: "Benefício", sale: "Crediário", loan_return: "Empréstimo Devolvido",
    extra_income: "Renda Extra", donation: "Doação", investment_return: "Outros Rendimentos", other: "Outros Rendimentos",
  };
  return map[kind] ?? "Outros Rendimentos";
}
function contractStatusToDb(status: string) {
  const map: Record<string, string> = {
    "Atrasado": "active", "Concluído": "completed", "Em andamento": "active",
    "Pausado": "paused", "Perdoado": "forgiven", "Ajuizado": "legal", "Renegociado": "renegotiated",
  };
  return map[status] ?? status;
}
function contractStatusFromDb(status: string) {
  const map: Record<string, string> = {
    draft: "Em andamento", active: "Em andamento", completed: "Concluído",
    cancelled: "Perdoado", forgiven: "Perdoado", paused: "Pausado",
    legal: "Ajuizado", renegotiated: "Renegociado",
  };
  return map[status] ?? "Em andamento";
}
function addMonths(dateValue: string, amount: number) {
  const [year, month, day] = dateValue.split("-").map(Number);
  const targetMonth = month! - 1 + amount;
  const targetYear = year! + Math.floor(targetMonth / 12);
  const normalizedMonth = ((targetMonth % 12) + 12) % 12;
  const lastDay = new Date(Date.UTC(targetYear, normalizedMonth + 1, 0)).getUTCDate();
  return new Date(Date.UTC(targetYear, normalizedMonth, Math.min(day!, lastDay))).toISOString().slice(0, 10);
}
async function indexRate(indexName: string, dueDate: string, paymentDate: string, manualRate?: number, forceManual = false) {
  if (!indexName || indexName === "none" || indexName === "Sem correção") return { rate: 0, months: [] as MonthlyCorrectionIndex[] };
  if (forceManual && manualRate !== undefined) return { rate: manualRate, months: [] as MonthlyCorrectionIndex[] };
  const series = indexName.toUpperCase() === "IPCA" ? 433 : indexName.toUpperCase() === "IGPM" || indexName.toUpperCase() === "IGP-M" ? 189 : null;
  if (!series) {
    if (manualRate === undefined) throw new Error("Informe a taxa manual para o índice contratado.");
    return { rate: manualRate, months: [] as MonthlyCorrectionIndex[] };
  }
  const reference = correctionReferenceMonths(dueDate, paymentDate);
  if (!reference.length) return { rate: 0, months: [] as MonthlyCorrectionIndex[] };
  const [firstYear, firstMonth] = reference[0]!.split("-");
  const [lastYear, lastMonth] = reference[reference.length - 1]!.split("-");
  const start = `01/${firstMonth}/${firstYear}`;
  const end = `01/${lastMonth}/${lastYear}`;
  const url = `https://api.bcb.gov.br/dados/serie/bcdata.sgs.${series}/dados?formato=json&dataInicial=${encodeURIComponent(start)}&dataFinal=${encodeURIComponent(end)}`;
  const response = await fetch(url);
  if (!response.ok) throw new Error(`Não foi possível consultar o índice oficial ${indexName} no Banco Central.`);
  const raw = await response.json() as Array<{ data: string; valor: string }>;
  const observations = raw.map(row => ({
    month: `${row.data.slice(3, 5)}-${row.data.slice(6, 10)}`,
    rate: Number(row.valor.replace(",", ".")),
  }));
  const result = calculateIndexCorrection(dueDate, paymentDate, observations);
  if (result.missing.length) throw new Error(`O Banco Central ainda não publicou as competências: ${result.missing.join(", ")}.`);
  return { rate: result.rate, months: result.months };
}

export const getRevenue = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((v: unknown) => z.object({ month: z.string().regex(/^\d{4}-(0[1-9]|1[0-2])$/), fullYear: z.boolean().optional() }).parse(v))
  .handler(async ({ data, context }) => {
    const db = context.supabase as unknown as Db;
    const workspace = await workspaceId(db, context.userId);
    const from = new Date().toISOString().slice(0, 10);
    const to = new Date(Date.now() + 730 * 86400000).toISOString().slice(0, 10);
    const { error: scheduleError } = await db.rpc("finance_generate_recurring_schedules", { p_workspace_id: workspace, p_from: from, p_to: to });
    if (scheduleError) throw new Error("Não foi possível atualizar as previsões de receitas: " + scheduleError.message);
    const [receivables, balances, contracts, sources, receiptEvents, adjustments, files, categories] = await Promise.all([
      db.from("finance_receivables").select("*").eq("workspace_id", workspace).order("due_on").limit(3000),
      db.from("finance_receivable_balances").select("*").eq("workspace_id", workspace).limit(3000),
      db.from("finance_sales_contracts").select("*").eq("workspace_id", workspace).order("created_at", { ascending: false }),
      db.from("finance_revenue_sources").select("*").eq("workspace_id", workspace).order("first_due_on"),
      db.from("finance_receipt_events").select("*").eq("workspace_id", workspace).order("received_at", { ascending: false }),
      db.from("finance_receivable_adjustments").select("*").eq("workspace_id", workspace).order("created_at", { ascending: false }),
      db.from("finance_files").select("*").eq("workspace_id", workspace),
      db.from("finance_categories").select("id,name").eq("workspace_id", workspace),
    ]);
    for (const result of [receivables, balances, contracts, sources, receiptEvents, adjustments, files, categories]) {
      if (result.error) throw new Error(result.error.message);
    }
    const balanceById = new Map((balances.data ?? []).map(row => [row.id, row]));
    const contractById = new Map((contracts.data ?? []).map(row => [row.id, row]));
    const categoryById = new Map((categories.data ?? []).map(row => [row.id, row.name]));
    const cashByEntry = new Map<string, number>();
    const lastReceiptByEntry = new Map<string, string>();
    for (const event of receiptEvents.data ?? []) {
      cashByEntry.set(event.receivable_id, (cashByEntry.get(event.receivable_id) ?? 0) + event.amount_cents);
      const current = lastReceiptByEntry.get(event.receivable_id);
      if (!current || event.received_at > current) lastReceiptByEntry.set(event.receivable_id, event.received_at);
    }
    const entries = (receivables.data ?? []).filter(row => row.status !== "cancelled").map(row => {
      const balance = balanceById.get(row.id);
      const contract = row.contract_id ? contractById.get(row.contract_id) : null;
      const cashReceived = cashByEntry.get(row.id) ?? 0;
      const fullyReceived = Number(balance?.open_cents ?? row.expected_cents) === 0;
      return {
        id: row.id, user_id: row.created_by, title: row.title,
        category: row.contract_id ? "Crediário" : row.source_id ? sourceCategory(sources.data?.find(s => s.id === row.source_id)?.source_kind ?? "other") : categoryById.get(row.category_id) ?? "Outros Rendimentos",
        expected_cents: row.expected_cents, due_date: row.due_on,
        received_date: fullyReceived ? (lastReceiptByEntry.get(row.id)?.slice(0, 10) ?? null) : null,
        received_cents: cashReceived, note: row.notes, contract_id: row.contract_id,
        number: row.installment_number, installment_count: contract?.installment_count ?? null,
        source_id: row.source_id, adjustment: row.adjustment, created_at: row.created_at,
      };
    });
    const mappedContracts = (contracts.data ?? []).map(row => ({
      id: row.id, user_id: row.created_by, buyer: row.buyer_name, cpf: row.buyer_cpf || row.buyer_document,
      rg: row.buyer_rg, address: row.address, postal_code: row.postal_code, city: row.city, state: row.state,
      phone: row.phone, email: row.email, title: row.title, total_cents: row.total_cents,
      down_payment_cents: row.down_payment_cents, installment_count: row.installment_count,
      mode: row.installment_plan_mode, amount: row.installment_plan_mode === "count" ? row.installment_count : row.installment_amount_cents,
      remainder_at: row.remainder_at, first_due: row.first_due_on, interest_percent: Number(row.interest_percent),
      fine_percent: Number(row.fine_percent), correction_index: row.correction_index,
      status: contractStatusFromDb(row.status), note: row.notes, created_at: row.created_at,
    }));
    const mappedSources = (sources.data ?? []).map(row => ({
      id: row.id, user_id: row.created_by, title: row.title, category: sourceCategory(row.source_kind),
      expected_cents: row.expected_cents, first_due: row.first_due_on, recurring: row.recurring, details: row.details,
    }));
    const mappedEvents = [
      ...(receiptEvents.data ?? []).map(row => ({
        id: row.id, user_id: row.created_by, entry_id: row.receivable_id, kind: "recebimento",
        reason: row.reason || row.notes, before_data: null,
        after_data: { amount_cents: row.amount_cents, principal_cents: row.principal_cents, interest_cents: row.interest_cents, fine_cents: row.fine_cents, correction_cents: row.correction_cents },
        created_at: row.received_at,
      })),
      ...(adjustments.data ?? []).map(row => ({
        id: row.id, user_id: row.created_by, entry_id: row.receivable_id, kind: "correção",
        reason: row.reason, before_data: null, after_data: row.adjustment, created_at: row.created_at,
      })),
    ];
    const mappedFiles = (files.data ?? []).map(row => ({
      id: row.id, user_id: row.created_by, entry_id: row.receivable_id, contract_id: row.contract_id,
      name: row.file_name, path: row.storage_path, created_at: row.created_at,
    }));
    return {
      entries: entries as unknown as RevenueEntry[],
      contracts: mappedContracts as unknown as RevenueContract[],
      events: mappedEvents,
      files: mappedFiles,
      sources: mappedSources as unknown as RevenueSource[],
      workspaceId: workspace,
      month: data.month,
      fullYear: Boolean(data.fullYear),
    };
  });

export const createRevenue = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((v: unknown) => z.object({
    title: z.string().trim().min(1).max(200), category: z.enum(REVENUE_CATEGORIES),
    expected_cents: money, first_due: date, recurring: z.boolean(), details: z.record(z.string(), z.unknown()),
  }).parse(v))
  .handler(async ({ data, context }) => {
    if (data.category === "Crediário") throw new Error("Cadastre um contrato de venda parcelada.");
    if (data.category === "Benefício" && (!String(data.details["source"] ?? "").trim() || !String(data.details["benefit"] ?? "").trim())) throw new Error("Informe fonte e número do benefício.");
    if (data.category === "Empréstimo Devolvido" && (!String(data.details["source"] ?? "").trim() || !String(data.details["original"] ?? "").trim())) throw new Error("Informe de quem e a data original do empréstimo.");
    const db = context.supabase as unknown as Db;
    const workspace = await workspaceId(db, context.userId);
    const { data: category, error: categoryError } = await db.from("finance_categories").select("id")
      .eq("workspace_id", workspace).eq("category_kind", "income").eq("name", categoryName(data.category)).single();
    if (categoryError || !category) throw new Error("Categoria financeira não encontrada.");
    const source = {
      title: data.title, source_kind: sourceKind(data.category), category_id: category.id, contact_id: null,
      expected_cents: data.expected_cents, first_due_on: data.first_due, recurring: data.recurring,
      recurrence: data.recurring ? "monthly" : "none", details: data.details,
    };
    const { data: sourceId, error } = await db.rpc("finance_create_revenue_source", {
      p_workspace_id: workspace, p_source: source as unknown as Json, p_request_id: crypto.randomUUID(),
    });
    if (error || !sourceId) throw new Error(error?.message ?? "Não foi possível cadastrar a origem.");
    const { data: entry, error: entryError } = await db.from("finance_receivables").select("id")
      .eq("workspace_id", workspace).eq("source_id", sourceId).eq("due_on", data.first_due).maybeSingle();
    if (entryError || !entry) throw new Error("Origem cadastrada; não foi possível localizar o primeiro recebível na janela atual.");
    return { id: entry.id };
  });

export const editRevenue = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((v: unknown) => z.object({
    id: z.string().uuid(), title: z.string().trim().min(1).max(200), category: z.enum(REVENUE_CATEGORIES),
    expected_cents: money, first_due: date, recurring: z.boolean(), details: z.record(z.string(), z.unknown()),
  }).parse(v))
  .handler(async ({ data, context }) => {
    if (data.category === "Crediário") throw new Error("Contratos devem ser alterados na gestão de contratos.");
    const db = context.supabase as unknown as Db;
    const workspace = await workspaceId(db, context.userId);
    const { data: category, error: categoryError } = await db.from("finance_categories").select("id")
      .eq("workspace_id", workspace).eq("category_kind", "income").eq("name", categoryName(data.category)).single();
    if (categoryError || !category) throw new Error("Categoria financeira não encontrada.");
    const source = {
      title: data.title, source_kind: sourceKind(data.category), category_id: category.id, contact_id: null,
      expected_cents: data.expected_cents, first_due_on: data.first_due, recurring: data.recurring,
      recurrence: data.recurring ? "monthly" : "none", details: data.details,
    };
    const { error } = await db.rpc("finance_update_revenue_source", { p_workspace_id: workspace, p_source_id: data.id, p_source: source as unknown as Json });
    if (error) throw new Error(error.message);
    return { ok: true };
  });

export const createRevenueContract = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((v: unknown) => contactSchema.extend({
    title: z.string().trim().min(1).max(200), buyer: z.string().trim().min(1).max(200),
    cpf: z.string().max(20), rg: z.string().max(30), total_cents: money, down_payment_cents: z.number().int().min(0),
    mode: z.enum(["count","value"]), amount: money, remainderAt: z.enum(["first","last"]).nullable(),
    first_due: date, interest_percent: z.number().min(0).max(100), fine_percent: z.number().min(0).max(100),
    correction_index: z.string().min(1).max(100),
  }).parse(v))
  .handler(async ({ data, context }) => {
    const plan = installmentPlan(data.total_cents, data.down_payment_cents, data.mode, data.amount, data.remainderAt);
    if (plan.needsChoice) throw new Error("Escolha a primeira ou última parcela para o remanescente.");
    const db = context.supabase as unknown as Db;
    const workspace = await workspaceId(db, context.userId);
    const { data: category, error: categoryError } = await db.from("finance_categories").select("id")
      .eq("workspace_id", workspace).eq("category_kind", "income").eq("name", "Vendas e contratos").single();
    if (categoryError || !category) throw new Error("Categoria de vendas e contratos não encontrada.");
    const pContract = {
      contact_id: null, buyer_name: data.buyer, buyer_document: data.cpf, buyer_cpf: data.cpf, buyer_rg: data.rg,
      title: data.title, total_cents: data.total_cents, down_payment_cents: data.down_payment_cents,
      installment_count: plan.count, interest_percent: data.interest_percent, fine_percent: data.fine_percent,
      correction_index: data.correction_index, signed_on: new Date().toISOString().slice(0,10),
      status: "active", terms: {}, notes: data.note, category_id: category.id,
      address: data.address, postal_code: data.postal_code, city: data.city, state: data.state,
      phone: data.phone, email: data.email, installment_plan_mode: data.mode,
      installment_amount_cents: data.mode === "value" ? data.amount : null,
      remainder_at: data.remainderAt, first_due_on: data.first_due,
    };
    const installments = plan.plan.map((amount_cents, index) => ({ due_on: addMonths(data.first_due, index), amount_cents }));
    const { data: id, error } = await db.rpc("finance_create_sales_contract", {
      p_workspace_id: workspace, p_contract: pContract as unknown as Json, p_installments: installments as unknown as Json, p_request_id: crypto.randomUUID(),
    });
    if (error || !id) throw new Error(error?.message ?? "Não foi possível criar o contrato.");
    return { id };
  });

export const recordRevenueReceipt = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((v: unknown) => z.object({
    requestId: z.string().uuid(), entryId: z.string().uuid(), accountId: z.string().uuid(),
    date, cents: money, note: z.string().max(2000).default(""), reason: z.string().max(1000).default(""),
  }).parse(v))
  .handler(async ({ data, context }) => {
    const db = context.supabase as unknown as Db;
    const workspace = await workspaceId(db, context.userId);
    const { data: id, error } = await db.rpc("finance_record_adjusted_receipt", {
      p_workspace_id: workspace, p_receivable_id: data.entryId, p_account_id: data.accountId,
      p_amount_cents: data.cents, p_received_at: new Date(data.date + "T12:00:00-03:00").toISOString(),
      p_request_id: data.requestId, p_reason: data.reason, p_notes: data.note,
    });
    if (error || !id) throw new Error(error?.message ?? "Não foi possível registrar o recebimento.");
    return { movementId: id };
  });

export const receiveRevenue = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((v: unknown) => z.object({ id: z.string().uuid(), date, cents: money, note: z.string().max(2000), reason: z.string().max(1000) }).parse(v))
  .handler(async ({ data }) => ({ ok: true, id: data.id }));

export const adjustRevenue = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((v: unknown) => z.object({ id: z.string().uuid(), adjustment: adjustmentSchema }).parse(v))
  .handler(async ({ data, context }) => {
    const db = context.supabase as unknown as Db;
    const workspace = await workspaceId(db, context.userId);
    const { data: entry, error: entryError } = await db.from("finance_receivables").select("*")
      .eq("workspace_id", workspace).eq("id", data.id).single();
    if (entryError || !entry || !entry.contract_id) throw new Error("Parcela de contrato não encontrada.");
    const { data: contract, error: contractError } = await db.from("finance_sales_contracts").select("*")
      .eq("workspace_id", workspace).eq("id", entry.contract_id).single();
    if (contractError || !contract) throw new Error("Contrato não encontrado.");
    const { data: events, error: eventsError } = await db.from("finance_receipt_events").select("principal_cents")
      .eq("workspace_id", workspace).eq("receivable_id", entry.id);
    if (eventsError) throw new Error(eventsError.message);
    const original = Math.max(0, entry.expected_cents - (events.data ?? []).reduce((sum,row)=>sum+row.principal_cents,0) - entry.waived_principal_cents);
    const manual = data.adjustment.note.startsWith("Taxa manual informada") || !["IPCA","IGPM","IGP-M","Sem correção","none"].includes(contract.correction_index.toUpperCase());
    const correction = await indexRate(contract.correction_index, entry.due_on, data.adjustment.date, data.adjustment.rate, manual);
    const rate = correction.rate;
    if (data.adjustment.rate !== undefined && Math.abs(data.adjustment.rate - rate) > 0.0000001) throw new Error("A taxa de correção mudou. Recalcule a parcela.");
    const expected = lateCharges(original, entry.due_on, data.adjustment.date, Number(contract.interest_percent), Number(contract.fine_percent), rate);
    if (data.adjustment.original !== original || data.adjustment.days !== expected.days ||
      data.adjustment.interestCents !== expected.interestCents || data.adjustment.fineCents !== expected.fineCents ||
      data.adjustment.correctionCents !== expected.correctionCents || data.adjustment.total !== expected.total) {
      throw new Error("O cálculo da parcela mudou. Recalcule antes de confirmar.");
    }
    const { error } = await db.rpc("finance_adjust_receivable", {
      p_workspace_id: workspace, p_receivable_id: entry.id, p_adjustment: data.adjustment as unknown as Json, p_reason: data.adjustment.note,
    });
    if (error) throw new Error(error.message);
    return { ok: true };
  });

export const quoteRevenueInstallments = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((v: unknown) => z.object({ contractId: z.string().uuid(), ids: z.array(z.string().uuid()).min(1).max(600), date, manualRate: z.number().min(-99).max(1000).nullable().optional() }).parse(v))
  .handler(async ({ data, context }) => {
    const db = context.supabase as unknown as Db;
    const workspace = await workspaceId(db, context.userId);
    const { data: contract, error: contractError } = await db.from("finance_sales_contracts").select("*")
      .eq("workspace_id", workspace).eq("id", data.contractId).single();
    if (contractError || !contract) throw new Error("Contrato não encontrado.");
    const { data: entries, error } = await db.from("finance_receivables").select("*")
      .eq("workspace_id", workspace).eq("contract_id", data.contractId).in("id", data.ids);
    if (error) throw new Error(error.message);
    if (!entries?.length) throw new Error("Nenhuma parcela válida foi selecionada.");
    const events = await db.from("finance_receipt_events").select("receivable_id,principal_cents")
      .eq("workspace_id", workspace).in("receivable_id", data.ids);
    if (events.error) throw new Error(events.error.message);
    const principalPaid = new Map<string,number>();
    for (const event of events.data ?? []) principalPaid.set(event.receivable_id,(principalPaid.get(event.receivable_id)??0)+event.principal_cents);
    const indexes = new Map<string,{rate:number;months:MonthlyCorrectionIndex[]}>();
    const rows = [];
    for (const row of entries) {
      const original = Math.max(0,row.expected_cents-(principalPaid.get(row.id)??0)-row.waived_principal_cents);
      const key = contract.correction_index.toUpperCase();
      let correction = indexes.get(key);
      if (!correction) {
        correction = await indexRate(contract.correction_index,row.due_on,data.date,data.manualRate ?? undefined,data.manualRate !== null && data.manualRate !== undefined);
        indexes.set(key,correction);
      }
      const charges = lateCharges(original,row.due_on,data.date,Number(contract.interest_percent),Number(contract.fine_percent),correction.rate);
      const entry = { id: row.id, title: row.title, expected_cents: original, due_date: row.due_on, number: row.installment_number, adjustment: row.adjustment };
      rows.push({ entry, rate: correction.rate, months: correction.months, charges });
    }
    const mappedContract = {
      id: contract.id, user_id: contract.created_by, buyer: contract.buyer_name,
      cpf: contract.buyer_cpf || contract.buyer_document, rg: contract.buyer_rg,
      address: contract.address, postal_code: contract.postal_code, city: contract.city, state: contract.state,
      phone: contract.phone, email: contract.email, title: contract.title, total_cents: contract.total_cents,
      down_payment_cents: contract.down_payment_cents, installment_count: contract.installment_count,
      mode: contract.installment_plan_mode, amount: contract.installment_plan_mode === "count" ? contract.installment_count : contract.installment_amount_cents,
      remainder_at: contract.remainder_at, first_due: contract.first_due_on, interest_percent: Number(contract.interest_percent),
      fine_percent: Number(contract.fine_percent), correction_index: contract.correction_index,
      status: contractStatusFromDb(contract.status), note: contract.notes, created_at: contract.created_at,
    };
    const latest = rows.flatMap(row => row.months).map(row => row.month).sort().at(-1) ?? null;
    const source = contract.correction_index === "none" || contract.correction_index === "Sem correção"
      ? "Sem correção monetária"
      : data.manualRate !== null && data.manualRate !== undefined
        ? "Taxa manual informada"
        : ["IPCA","IGPM","IGP-M"].includes(contract.correction_index.toUpperCase())
          ? "Índice oficial " + contract.correction_index.toUpperCase()
          : "Taxa manual informada";
    const convention = "Juros e multa conforme os percentuais cadastrados no contrato; correção monetária conforme o índice selecionado.";
    return { contract: mappedContract as unknown as RevenueContract, date: data.date, source, latest, convention, rows, total: rows.reduce((sum,row)=>sum+row.charges.total,0) };
  });

export const setRevenueContractStatus = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((v: unknown) => z.object({ id: z.string().uuid(), status: z.string().min(1).max(40) }).parse(v))
  .handler(async ({ data, context }) => {
    const db = context.supabase as unknown as Db;
    const workspace = await workspaceId(db, context.userId);
    const status = contractStatusToDb(data.status);
    const { error } = await db.rpc("finance_set_sales_contract_status", {
      p_workspace_id: workspace, p_contract_id: data.id, p_status: status,
    });
    if (error) throw new Error(error.message);
    return { ok: true };
  });

export const editRevenueInstallment = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((v: unknown) => z.object({ id: z.string().uuid(), due_date: date, expected_cents: money, note: z.string().max(2000).default("") }).parse(v))
  .handler(async ({ data, context }) => {
    const db = context.supabase as unknown as Db;
    const workspace = await workspaceId(db, context.userId);
    const { error } = await db.rpc("finance_edit_receivable_installment", {
      p_workspace_id: workspace, p_receivable_id: data.id, p_due_on: data.due_date,
      p_expected_cents: data.expected_cents, p_notes: data.note,
    });
    if (error) throw new Error(error.message);
    return { ok: true };
  });

export const uploadRevenueFile = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((v: unknown) => z.object({
    entryId: z.string().uuid().nullable(), contractId: z.string().uuid().nullable(),
    name: z.string().min(1).max(255), mime: z.enum(["application/pdf","image/png","image/jpeg","image/webp"]),
    base64: z.string().max(14000000),
  }).refine(v => Boolean(v.entryId) !== Boolean(v.contractId)).parse(v))
  .handler(async ({ data, context }) => {
    const db = context.supabase as unknown as Db;
    const workspace = await workspaceId(db, context.userId);
    const parent = data.entryId
      ? await db.from("finance_receivables").select("id").eq("workspace_id",workspace).eq("id",data.entryId).maybeSingle()
      : await db.from("finance_sales_contracts").select("id").eq("workspace_id",workspace).eq("id",data.contractId!).maybeSingle();
    if (parent.error || !parent.data) throw new Error("Registro financeiro não encontrado.");
    const bytes = Uint8Array.from(atob(data.base64), char => char.charCodeAt(0));
    const prefix = data.mime === "application/pdf" ? [37,80,68,70] : data.mime === "image/png" ? [137,80,78,71,13,10,26,10] : data.mime === "image/jpeg" ? [255,216,255] : [82,73,70,70];
    if (!bytes.length || bytes.length > 10485760 || !prefix.every((value,index)=>bytes[index]===value) ||
      (data.mime==="image/webp" && String.fromCharCode(...bytes.slice(8,12))!=="WEBP")) throw new Error("Arquivo inválido ou maior que 10 MB.");
    const resource = data.entryId ? "receivables" : "contracts";
    const resourceId = data.entryId ?? data.contractId!;
    const safeName = data.name.replace(/[^\p{L}\p{N}._-]/gu,"_").slice(0,180);
    const path = `${workspace}/${resource}/${resourceId}/${crypto.randomUUID()}_${safeName}`;
    const { error: uploadError } = await context.supabase.storage.from("finance-documents").upload(path,bytes,{contentType:data.mime,upsert:false});
    if (uploadError) throw new Error(uploadError.message);
    const { error: fileError } = await db.from("finance_files").insert({
      workspace_id:workspace,receivable_id:data.entryId,contract_id:data.contractId,file_name:data.name,
      mime_type:data.mime,byte_size:bytes.byteLength,storage_path:path,created_by:context.userId,
    });
    if (fileError) {
      await context.supabase.storage.from("finance-documents").remove([path]);
      throw new Error(fileError.message);
    }
    return { ok:true };
  });

export const openRevenueFile = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((v: unknown) => z.object({ id:z.string().uuid() }).parse(v))
  .handler(async ({ data, context }) => {
    const db = context.supabase as unknown as Db;
    const workspace = await workspaceId(db,context.userId);
    const { data:file,error } = await db.from("finance_files").select("storage_path")
      .eq("workspace_id",workspace).eq("id",data.id).single();
    if (error || !file) throw new Error("Documento não encontrado.");
    const { data:link,error:linkError } = await context.supabase.storage.from("finance-documents").createSignedUrl(file.storage_path,300);
    if (linkError || !link) throw new Error("Não foi possível abrir o documento.");
    return { url:link.signedUrl };
  });

type SourceAdjustmentRule = { start: string; cents: number; baseCents: number; mode: "percentage" | "amount"; value: number; reason: string };
function adjustmentRules(details: unknown): SourceAdjustmentRule[] {
  const value = details && typeof details === "object" && !Array.isArray(details) ? (details as Record<string, unknown>)["axion_reajustes"] : null;
  if (!Array.isArray(value)) return [];
  return value.filter((x): x is SourceAdjustmentRule => x !== null && typeof x === "object" &&
    typeof x.start === "string" && /^\d{4}-(0[1-9]|1[0-2])$/.test(x.start) &&
    Number.isSafeInteger(x.cents) && x.cents > 0).sort((a,b)=>a.start.localeCompare(b.start));
}

export const updateRevenueSourceAdjustment = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((v: unknown) => z.object({
    sourceId:z.string().uuid(),start:z.string().regex(/^\d{4}-(0[1-9]|1[0-2])$/),
    mode:z.enum(["percentage","amount"]),value:z.number().finite().min(-99).max(999999999999),
    baseCents:money,newCents:money,reason:z.string().trim().min(3).max(1000),
  }).parse(v))
  .handler(async ({ data,context }) => {
    const db=context.supabase as unknown as Db;
    const workspace=await workspaceId(db,context.userId);
    const { data:source,error }=await db.from("finance_revenue_sources").select("*")
      .eq("workspace_id",workspace).eq("id",data.sourceId).single();
    if(error||!source)throw new Error("Fonte de renda não encontrada.");
    if(!source.recurring)throw new Error("O reajuste automático requer uma fonte recorrente.");
    const rules=adjustmentRules(source.details);
    const base=rules.filter(rule=>rule.start<data.start).at(-1)?.cents??source.expected_cents;
    if(data.baseCents!==base)throw new Error("O valor de referência mudou. Atualize a página.");
    const computed=data.mode==="percentage"?Math.round(base*(1+data.value/100)):data.value;
    if(computed!==data.newCents||computed<=0)throw new Error("O cálculo do reajuste não corresponde ao valor informado.");
    const newRules=[...rules.filter(rule=>rule.start!==data.start),{
      start:data.start,cents:data.newCents,baseCents:base,mode:data.mode,value:data.value,reason:data.reason,
    }].sort((a,b)=>a.start.localeCompare(b.start));
    const { error:saveError }=await db.rpc("finance_update_revenue_source_adjustment",{
      p_workspace_id:workspace,p_source_id:data.sourceId,p_adjustment:newRules as unknown as Json,
    });
    if(saveError)throw new Error(saveError.message);
    return {ok:true};
  });
