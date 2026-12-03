import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "@/integrations/supabase/foundation.types";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";

type Db = SupabaseClient<Database>;

async function resolveWorkspace(db: Db, userId: string, requestedId?: string) {
  let query = db.from("workspace_members").select("workspace_id,created_at")
    .eq("user_id", userId).eq("status", "active").order("created_at", { ascending: true }).limit(1);
  if (requestedId) query = db.from("workspace_members").select("workspace_id")
    .eq("user_id", userId).eq("status", "active").eq("workspace_id", requestedId).limit(1);
  const { data, error } = await query;
  if (error) throw new Error("Não foi possível identificar o workspace financeiro: " + error.message);
  const workspaceId = data?.[0]?.workspace_id;
  if (!workspaceId) throw new Error("Seu workspace ainda não foi ativado. O cadastro financeiro ficará disponível após o provisionamento do primeiro Owner.");
  return workspaceId as string;
}

const workspaceInput = z.object({ workspaceId: z.string().uuid().optional() });
const cents = z.number().int().positive().max(9_000_000_000_000);
const date = z.string().date();
const accountKind = z.enum(["cash", "wallet", "checking", "savings", "investment", "credit_card", "other"]);
const cardSchema = z.object({
  card_kind: z.enum(["credit", "charge"]).default("credit"),
  brand: z.enum(["VISA", "MASTERCARD", "ELO", "AMEX", "HIPERCARD", "OTHER"]).default("OTHER"),
  holder_name: z.string().max(140).default(""),
  last_four: z.string().regex(/^$|^\d{4}$/).default(""),
  credit_limit_cents: z.number().int().nonnegative().default(0),
  closing_day: z.number().int().min(1).max(31).nullable().default(null),
  due_day: z.number().int().min(1).max(31).nullable().default(null),
  payment_account_id: z.string().uuid().nullable().default(null),
});

export const getFinanceDashboard = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .inputValidator((v: unknown) => workspaceInput.parse(v ?? {}))
  .handler(async ({ data, context }) => {
    const db = context.supabase as unknown as Db;
    const workspaceId = await resolveWorkspace(db, context.userId, data.workspaceId);
    const [workspace, accounts, balances, cards, categories, movements, invoices, projections, commitments, receivables, providerItems, receivableRows, obligationRows, salesContracts, loans, loanInstallments] = await Promise.all([
      db.from("workspaces").select("id,name").eq("id", workspaceId).single(),
      db.from("finance_accounts").select("id,account_kind,origin,name,institution,currency_code,number_masked,opening_balance_cents,opening_balance_date,is_active,created_at").eq("workspace_id", workspaceId).eq("is_active", true).order("name"),
      db.from("finance_account_balances").select("*").eq("workspace_id", workspaceId),
      db.from("finance_cards").select("id,account_id,card_kind,brand,holder_name,last_four,credit_limit_cents,closing_day,due_day,payment_account_id,is_active").eq("workspace_id", workspaceId).eq("is_active", true),
      db.from("finance_categories").select("id,category_kind,name,parent_id,color,position").eq("workspace_id", workspaceId).is("archived_at", null).order("position").order("name"),
      db.from("finance_movements").select("id,movement_type,amount_cents,currency_code,occurred_at,due_on,status,source_account_id,destination_account_id,source_contact_id,destination_contact_id,source_label,destination_label,category_id,description,source_module").eq("workspace_id", workspaceId).neq("status", "cancelled").order("occurred_at", { ascending: false }).limit(40),
      db.from("finance_card_invoices").select("id,card_id,period,closing_on,due_on,total_cents,origin,status,created_at").eq("workspace_id", workspaceId).neq("status", "cancelled").order("period", { ascending: false }).limit(36),
      db.from("finance_card_invoice_projection").select("*").eq("workspace_id", workspaceId).order("period"),
      db.from("finance_monthly_commitments").select("*").eq("workspace_id", workspaceId).order("period"),
      db.from("finance_monthly_receivables").select("*").eq("workspace_id", workspaceId).order("period"),
      db.from("finance_provider_items").select("id,provider,external_item_id,connection_name,connection_slot,status,last_sync_at,last_error").eq("workspace_id", workspaceId),
      db.from("finance_receivable_balances").select("*").eq("workspace_id", workspaceId).order("due_on").limit(300),
      db.from("finance_obligation_balances").select("*").eq("workspace_id", workspaceId).order("due_on").limit(300),
      db.from("finance_sales_contracts").select("id,title,buyer_name,total_cents,down_payment_cents,installment_count,status,signed_on").eq("workspace_id", workspaceId).order("created_at", { ascending: false }).limit(100),
      db.from("finance_loans").select("id,direction,counterparty_name,title,principal_cents,installment_count,status,first_due_on").eq("workspace_id", workspaceId).order("created_at", { ascending: false }).limit(100),
      db.from("finance_loan_installment_balances").select("*").eq("workspace_id", workspaceId).order("due_on").limit(300),
    ]);
    for (const result of [workspace, accounts, balances, cards, categories, movements, invoices, projections, commitments, receivables, providerItems, receivableRows, obligationRows, salesContracts, loans, loanInstallments]) {
      if (result.error) throw new Error("Falha ao carregar o módulo financeiro: " + result.error.message);
    }
    return {
      workspace: workspace.data,
      workspaceId,
      accounts: accounts.data ?? [],
      balances: balances.data ?? [],
      cards: cards.data ?? [],
      categories: categories.data ?? [],
      movements: movements.data ?? [],
      invoices: invoices.data ?? [],
      cardProjection: projections.data ?? [],
      monthlyCommitments: commitments.data ?? [],
      monthlyReceivables: receivables.data ?? [],
      providerItems: providerItems.data ?? [],
      receivableRows: receivableRows.data ?? [],
      obligationRows: obligationRows.data ?? [],
      salesContracts: salesContracts.data ?? [],
      loans: loans.data ?? [],
      loanInstallments: loanInstallments.data ?? [],
    };
  });

export const createFinanceAccount = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((v: unknown) => z.object({
    account_kind: accountKind,
    name: z.string().trim().min(1).max(140),
    institution: z.string().max(140).default(""),
    opening_balance_cents: z.number().int().default(0),
    opening_balance_date: date.nullable().default(null),
    card: cardSchema.nullable().default(null),
  }).superRefine((v, ctx) => {
    if (v.account_kind === "credit_card" && !v.card) ctx.addIssue({ code: "custom", path: ["card"], message: "Informe os dados do cartão." });
    if (v.account_kind !== "credit_card" && v.card) ctx.addIssue({ code: "custom", path: ["card"], message: "Dados de cartão não se aplicam a esta conta." });
  }).parse(v))
  .handler(async ({ data, context }) => {
    const db = context.supabase as unknown as Db;
    const workspaceId = await resolveWorkspace(db, context.userId);
    const { data: id, error } = await db.rpc("finance_create_account", {
      p_workspace_id: workspaceId,
      p_account_kind: data.account_kind,
      p_name: data.name,
      p_institution: data.institution,
      p_opening_balance_cents: data.opening_balance_cents,
      p_opening_balance_date: data.opening_balance_date,
      p_card: data.card,
    });
    if (error) throw new Error("Não foi possível cadastrar a conta: " + error.message);
    return { id: id as string };
  });

const movementSchema = z.object({
  movement_type: z.enum(["income", "expense", "transfer", "card_purchase", "card_payment", "loan_disbursement", "loan_repayment", "adjustment"]),
  amount_cents: cents,
  occurred_at: z.string().datetime(),
  due_on: date.nullable().optional(),
  status: z.enum(["planned", "pending", "posted", "settled"]).default("posted"),
  source_account_id: z.string().uuid().nullable().optional(),
  destination_account_id: z.string().uuid().nullable().optional(),
  source_contact_id: z.string().uuid().nullable().optional(),
  destination_contact_id: z.string().uuid().nullable().optional(),
  source_label: z.string().max(200).default(""),
  destination_label: z.string().max(200).default(""),
  category_id: z.string().uuid().nullable().optional(),
  description: z.string().max(500).default(""),
  notes: z.string().max(4000).default(""),
  settled_at: z.string().datetime().nullable().optional(),
  idempotency_key: z.string().uuid().optional(),
});
export const createFinanceMovement = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((v: unknown) => movementSchema.parse(v))
  .handler(async ({ data, context }) => {
    const db = context.supabase as unknown as Db;
    const workspaceId = await resolveWorkspace(db, context.userId);
    const { data: id, error } = await db.rpc("finance_create_movement", {
      p_workspace_id: workspaceId,
      p_movement: { ...data, source_module: "manual" },
    });
    if (error) throw new Error("Não foi possível registrar o lançamento: " + error.message);
    return { id: id as string };
  });

export const createRevenueSource = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((v: unknown) => z.object({
    title: z.string().trim().min(1).max(200),
    source_kind: z.enum(["salary", "benefit", "sale", "loan_return", "extra_income", "donation", "investment_return", "other"]),
    category_id: z.string().uuid(),
    contact_id: z.string().uuid().nullable().default(null),
    expected_cents: z.number().int().nonnegative(),
    first_due_on: date.nullable().default(null),
    recurring: z.boolean().default(false),
    recurrence: z.enum(["none", "weekly", "monthly", "quarterly", "yearly"]).default("none"),
    details: z.record(z.string(), z.unknown()).default({}),
  }).superRefine((v, ctx) => {
    if (v.recurring === (v.recurrence === "none")) ctx.addIssue({ code: "custom", path: ["recurrence"], message: "Defina uma periodicidade para fontes recorrentes." });
    if (v.expected_cents > 0 && !v.first_due_on) ctx.addIssue({ code: "custom", path: ["first_due_on"], message: "Informe o primeiro vencimento." });
  }).parse(v))
  .handler(async ({ data, context }) => {
    const db = context.supabase as unknown as Db;
    const workspaceId = await resolveWorkspace(db, context.userId);
    const { data: id, error } = await db.rpc("finance_create_revenue_source", {
      p_workspace_id: workspaceId, p_source: data, p_request_id: crypto.randomUUID(),
    });
    if (error) throw new Error("Não foi possível cadastrar a origem da receita: " + error.message);
    return { id: id as string };
  });

export const createReceivable = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((v: unknown) => z.object({
    source_id: z.string().uuid().nullable().default(null),
    category_id: z.string().uuid(),
    contact_id: z.string().uuid().nullable().default(null),
    title: z.string().trim().min(1).max(200),
    due_on: date,
    expected_cents: cents,
    notes: z.string().max(2000).default(""),
  }).parse(v))
  .handler(async ({ data, context }) => {
    const db = context.supabase as unknown as Db;
    const workspaceId = await resolveWorkspace(db, context.userId);
    const { data: row, error } = await db.from("finance_receivables")
      .insert({ ...data, workspace_id: workspaceId, created_by: context.userId }).select("id").single();
    if (error) throw new Error("Não foi possível criar o recebível: " + error.message);
    return row;
  });

export const createSalesContract = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((v: unknown) => z.object({
    contact_id: z.string().uuid().nullable().default(null),
    buyer_name: z.string().trim().min(1).max(200),
    buyer_document: z.string().max(40).default(""),
    title: z.string().trim().min(1).max(200),
    total_cents: cents,
    down_payment_cents: z.number().int().nonnegative(),
    installment_count: z.number().int().min(0).max(600),
    interest_percent: z.number().min(0).max(100).default(0),
    fine_percent: z.number().min(0).max(100).default(0),
    correction_index: z.string().max(100).default("none"),
    signed_on: date.nullable().default(null),
    category_id: z.string().uuid(),
    status: z.enum(["draft", "active"]).default("active"),
    terms: z.record(z.string(), z.unknown()).default({}),
    notes: z.string().max(4000).default(""),
    installments: z.array(z.object({ due_on: date, amount_cents: cents })).max(600),
    request_id: z.string().uuid(),
  }).superRefine((v, ctx) => {
    if (v.installments.length !== v.installment_count) ctx.addIssue({ code: "custom", path: ["installments"], message: "Quantidade de parcelas não confere." });
    if (v.installments.reduce((s, i) => s + i.amount_cents, v.down_payment_cents) !== v.total_cents) ctx.addIssue({ code: "custom", path: ["total_cents"], message: "Entrada e parcelas devem fechar o valor total do contrato." });
  }).parse(v))
  .handler(async ({ data, context }) => {
    const db = context.supabase as unknown as Db;
    const workspaceId = await resolveWorkspace(db, context.userId);
    const { installments, request_id, category_id, ...contract } = data;
    const { data: id, error } = await db.rpc("finance_create_sales_contract", {
      p_workspace_id: workspaceId,
      p_contract: { ...contract, category_id },
      p_installments: installments.map((item, index) => ({ number: index + 1, ...item })),
      p_request_id: request_id,
    });
    if (error) throw new Error("Não foi possível criar o contrato e suas parcelas: " + error.message);
    return { id: id as string };
  });

export const recordFinanceReceipt = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((v: unknown) => z.object({
    receivable_id: z.string().uuid(), account_id: z.string().uuid(), amount_cents: cents,
    received_at: z.string().datetime(), request_id: z.string().uuid(), reason: z.string().max(1000).default(""), notes: z.string().max(2000).default(""),
  }).parse(v))
  .handler(async ({ data, context }) => {
    const db = context.supabase as unknown as Db;
    const workspaceId = await resolveWorkspace(db, context.userId);
    const { data: id, error } = await db.rpc("finance_record_adjusted_receipt", {
      p_workspace_id: workspaceId, p_receivable_id: data.receivable_id, p_account_id: data.account_id,
      p_amount_cents: data.amount_cents, p_received_at: data.received_at, p_request_id: data.request_id, p_reason: data.reason, p_notes: data.notes,
    });
    if (error) throw new Error("Não foi possível registrar o recebimento: " + error.message);
    return { movementId: id as string };
  });

export const createExpenseSource = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((v: unknown) => z.object({
    title: z.string().trim().min(1).max(200),
    source_kind: z.enum(["recurring", "one_off", "contract", "service", "other"]),
    category_id: z.string().uuid(),
    contact_id: z.string().uuid().nullable().default(null),
    expected_cents: z.number().int().nonnegative(),
    first_due_on: date.nullable().default(null),
    recurring: z.boolean().default(false),
    recurrence: z.enum(["none", "weekly", "monthly", "quarterly", "yearly"]).default("none"),
    details: z.record(z.string(), z.unknown()).default({}),
  }).superRefine((v, ctx) => {
    if (v.recurring === (v.recurrence === "none")) ctx.addIssue({ code: "custom", path: ["recurrence"], message: "Defina uma periodicidade para fontes recorrentes." });
    if (v.expected_cents > 0 && !v.first_due_on) ctx.addIssue({ code: "custom", path: ["first_due_on"], message: "Informe o primeiro vencimento." });
  }).parse(v))
  .handler(async ({ data, context }) => {
    const db = context.supabase as unknown as Db;
    const workspaceId = await resolveWorkspace(db, context.userId);
    const { data: id, error } = await db.rpc("finance_create_expense_source", {
      p_workspace_id: workspaceId, p_source: data, p_request_id: crypto.randomUUID(),
    });
    if (error) throw new Error("Não foi possível cadastrar a origem da despesa: " + error.message);
    return { id: id as string };
  });

export const createObligation = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((v: unknown) => z.object({
    source_id: z.string().uuid().nullable().default(null),
    category_id: z.string().uuid(),
    contact_id: z.string().uuid().nullable().default(null),
    title: z.string().trim().min(1).max(200),
    due_on: date,
    expected_cents: cents,
    notes: z.string().max(2000).default(""),
  }).parse(v))
  .handler(async ({ data, context }) => {
    const db = context.supabase as unknown as Db;
    const workspaceId = await resolveWorkspace(db, context.userId);
    const { data: row, error } = await db.from("finance_obligations")
      .insert({ ...data, workspace_id: workspaceId, created_by: context.userId }).select("id").single();
    if (error) throw new Error("Não foi possível criar a obrigação: " + error.message);
    return row;
  });

export const recordFinancePayment = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((v: unknown) => z.object({
    obligation_id: z.string().uuid(), account_id: z.string().uuid(), amount_cents: cents,
    paid_at: z.string().datetime(), request_id: z.string().uuid(), notes: z.string().max(2000).default(""),
  }).parse(v))
  .handler(async ({ data, context }) => {
    const db = context.supabase as unknown as Db;
    const workspaceId = await resolveWorkspace(db, context.userId);
    const { data: id, error } = await db.rpc("finance_record_payment", {
      p_workspace_id: workspaceId, p_obligation_id: data.obligation_id, p_account_id: data.account_id,
      p_amount_cents: data.amount_cents, p_paid_at: data.paid_at, p_request_id: data.request_id, p_notes: data.notes,
    });
    if (error) throw new Error("Não foi possível registrar o pagamento: " + error.message);
    return { movementId: id as string };
  });

export const createLoan = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((v: unknown) => z.object({
    direction: z.enum(["borrowed", "lent"]),
    contact_id: z.string().uuid().nullable().default(null),
    counterparty_name: z.string().trim().min(1).max(200),
    title: z.string().trim().min(1).max(200),
    principal_cents: cents,
    contract_date: date.nullable().default(null),
    first_due_on: date.nullable().default(null),
    installment_count: z.number().int().min(1).max(600),
    interest_percent: z.number().min(0).max(100).default(0),
    correction_index: z.string().max(100).default("none"),
    status: z.enum(["draft", "active"]).default("active"),
    terms: z.record(z.string(), z.unknown()).default({}),
    notes: z.string().max(4000).default(""),
    installments: z.array(z.object({ due_on: date, principal_cents: z.number().int().nonnegative(), interest_cents: z.number().int().nonnegative().default(0), fees_cents: z.number().int().nonnegative().default(0) })).max(600),
    request_id: z.string().uuid(),
  }).superRefine((v, ctx) => {
    if (v.installments.length !== v.installment_count) ctx.addIssue({ code: "custom", path: ["installments"], message: "Quantidade de parcelas não confere." });
    if (v.installments.reduce((s, i) => s + i.principal_cents, 0) !== v.principal_cents) ctx.addIssue({ code: "custom", path: ["principal_cents"], message: "A soma do principal das parcelas deve corresponder ao principal do empréstimo." });
  }).parse(v))
  .handler(async ({ data, context }) => {
    const db = context.supabase as unknown as Db;
    const workspaceId = await resolveWorkspace(db, context.userId);
    const { installments, request_id, ...loan } = data;
    const { data: id, error } = await db.rpc("finance_create_loan", {
      p_workspace_id: workspaceId, p_loan: loan, p_installments: installments, p_request_id: request_id,
    });
    if (error) throw new Error("Não foi possível cadastrar o empréstimo: " + error.message);
    return { id: id as string };
  });

export const recordLoanEvent = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((v: unknown) => z.object({
    loan_id: z.string().uuid(), installment_id: z.string().uuid().nullable().default(null),
    event_type: z.enum(["disbursement", "repayment", "grant", "collection"]),
    account_id: z.string().uuid(), amount_cents: cents, principal_cents: z.number().int().nonnegative(),
    interest_cents: z.number().int().nonnegative(), fees_cents: z.number().int().nonnegative(),
    occurred_at: z.string().datetime(), request_id: z.string().uuid(), category_id: z.string().uuid().nullable().default(null),
  }).superRefine((v, ctx) => {
    if (v.principal_cents + v.interest_cents + v.fees_cents !== v.amount_cents) ctx.addIssue({ code: "custom", path: ["amount_cents"], message: "Principal, juros e taxas devem somar o valor do evento." });
  }).parse(v))
  .handler(async ({ data, context }) => {
    const db = context.supabase as unknown as Db;
    const workspaceId = await resolveWorkspace(db, context.userId);
    const { data: id, error } = await db.rpc("finance_record_loan_event", {
      p_workspace_id: workspaceId, p_loan_id: data.loan_id, p_installment_id: data.installment_id,
      p_event_type: data.event_type, p_account_id: data.account_id, p_amount_cents: data.amount_cents,
      p_principal_cents: data.principal_cents, p_interest_cents: data.interest_cents, p_fees_cents: data.fees_cents,
      p_occurred_at: data.occurred_at, p_request_id: data.request_id, p_category_id: data.category_id,
    });
    if (error) throw new Error("Não foi possível registrar o evento do empréstimo: " + error.message);
    return { movementId: id as string };
  });

export const createCardInvoice = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((v: unknown) => z.object({
    card_id: z.string().uuid(), period: z.string().regex(/^\d{4}-(0[1-9]|1[0-2])$/),
    closing_on: date.nullable().default(null), due_on: date, total_cents: z.number().int().nonnegative(),
    status: z.enum(["open", "closed"]).default("closed"), notes: z.string().max(2000).default(""),
  }).parse(v))
  .handler(async ({ data, context }) => {
    const db = context.supabase as unknown as Db;
    const workspaceId = await resolveWorkspace(db, context.userId);
    const { data: row, error } = await db.from("finance_card_invoices")
      .insert({ ...data, workspace_id: workspaceId, origin: "manual", created_by: context.userId })
      .select("id").single();
    if (error) throw new Error("Não foi possível registrar a fatura: " + error.message);
    return row;
  });

export const createCardPurchase = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((v: unknown) => z.object({
    card_id: z.string().uuid(), category_id: z.string().uuid(),
    description: z.string().trim().min(1).max(300), merchant_name: z.string().max(200).default(""),
    purchase_on: date, first_due_on: date, total_cents: cents,
    installment_count: z.number().int().min(1).max(120), request_id: z.string().uuid(),
  }).parse(v))
  .handler(async ({ data, context }) => {
    const db = context.supabase as unknown as Db;
    const workspaceId = await resolveWorkspace(db, context.userId);
    const { data: id, error } = await db.rpc("finance_create_card_purchase", {
      p_workspace_id: workspaceId, p_card_id: data.card_id, p_category_id: data.category_id,
      p_description: data.description, p_merchant_name: data.merchant_name,
      p_purchase_on: data.purchase_on, p_first_due_on: data.first_due_on,
      p_total_cents: data.total_cents, p_installment_count: data.installment_count, p_request_id: data.request_id,
    });
    if (error) throw new Error("Não foi possível registrar a compra parcelada: " + error.message);
    return { id: id as string };
  });

export const recordCardInvoicePayment = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((v: unknown) => z.object({
    invoice_id: z.string().uuid(), source_account_id: z.string().uuid(),
    amount_cents: cents, paid_at: z.string().datetime(), request_id: z.string().uuid(),
  }).parse(v))
  .handler(async ({ data, context }) => {
    const db = context.supabase as unknown as Db;
    const workspaceId = await resolveWorkspace(db, context.userId);
    const { data: id, error } = await db.rpc("finance_record_card_invoice_payment", {
      p_workspace_id: workspaceId, p_invoice_id: data.invoice_id, p_source_account_id: data.source_account_id,
      p_amount_cents: data.amount_cents, p_paid_at: data.paid_at, p_request_id: data.request_id,
    });
    if (error) throw new Error("Não foi possível registrar o pagamento da fatura: " + error.message);
    return { movementId: id as string };
  });

export const reconcileFinanceMovement = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((v: unknown) => z.object({
    movement_id: z.string().uuid(), provider_transaction_id: z.string().uuid(), allocated_cents: cents,
  }).parse(v))
  .handler(async ({ data, context }) => {
    const db = context.supabase as unknown as Db;
    const workspaceId = await resolveWorkspace(db, context.userId);
    const { data: id, error } = await db.rpc("finance_reconcile_provider_transaction", {
      p_workspace_id: workspaceId, p_movement_id: data.movement_id,
      p_provider_transaction_id: data.provider_transaction_id, p_allocated_cents: data.allocated_cents,
    });
    if (error) throw new Error("Não foi possível conciliar os lançamentos: " + error.message);
    return { id: id as string };
  });

export const generateFinanceRecurringSchedules = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    const db = context.supabase as unknown as Db;
    const workspaceId = await resolveWorkspace(db, context.userId);
    const from = new Date().toISOString().slice(0, 10);
    const to = new Date(Date.now() + 730 * 86400000).toISOString().slice(0, 10);
    const { data, error } = await db.rpc("finance_generate_recurring_schedules", {
      p_workspace_id: workspaceId, p_from: from, p_to: to,
    });
    if (error) throw new Error("Não foi possível atualizar as previsões recorrentes: " + error.message);
    return { created: Number(data ?? 0) };
  });


export const getFinanceMovements = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((v: unknown) => z.object({
    from: date.optional(), to: date.optional(), account_id: z.string().uuid().optional(),
    movement_type: movementSchema.shape.movement_type.optional(), limit: z.number().int().min(1).max(500).default(100),
  }).parse(v))
  .handler(async ({ data, context }) => {
    const db = context.supabase as unknown as Db;
    const workspaceId = await resolveWorkspace(db, context.userId);
    let query = db.from("finance_movements").select("*").eq("workspace_id", workspaceId)
      .neq("status", "cancelled").order("occurred_at", { ascending: false }).limit(data.limit);
    if (data.from) query = query.gte("occurred_at", data.from + "T00:00:00");
    if (data.to) query = query.lte("occurred_at", data.to + "T23:59:59");
    if (data.account_id) query = query.or(`source_account_id.eq.${data.account_id},destination_account_id.eq.${data.account_id}`);
    if (data.movement_type) query = query.eq("movement_type", data.movement_type);
    const { data: rows, error } = await query;
    if (error) throw new Error("Não foi possível consultar os lançamentos: " + error.message);
    return rows ?? [];
  });

export const getFinanceReceivables = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((v: unknown) => z.object({ period: z.string().regex(/^\d{4}-(0[1-9]|1[0-2])$/).optional() }).parse(v ?? {}))
  .handler(async ({ data, context }) => {
    const db = context.supabase as unknown as Db;
    const workspaceId = await resolveWorkspace(db, context.userId);
    let query = db.from("finance_receivable_balances").select("*").eq("workspace_id", workspaceId).order("due_on");
    if (data.period) query = query.gte("due_on", data.period + "-01").lt("due_on", new Date(Date.UTC(Number(data.period.slice(0,4)), Number(data.period.slice(5,7)), 1)).toISOString().slice(0,10));
    const { data: rows, error } = await query;
    if (error) throw new Error("Não foi possível consultar recebíveis: " + error.message);
    return rows ?? [];
  });

export const getFinanceObligations = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((v: unknown) => z.object({ period: z.string().regex(/^\d{4}-(0[1-9]|1[0-2])$/).optional() }).parse(v ?? {}))
  .handler(async ({ data, context }) => {
    const db = context.supabase as unknown as Db;
    const workspaceId = await resolveWorkspace(db, context.userId);
    let query = db.from("finance_obligation_balances").select("*").eq("workspace_id", workspaceId).order("due_on");
    if (data.period) query = query.gte("due_on", data.period + "-01").lt("due_on", new Date(Date.UTC(Number(data.period.slice(0,4)), Number(data.period.slice(5,7)), 1)).toISOString().slice(0,10));
    const { data: rows, error } = await query;
    if (error) throw new Error("Não foi possível consultar obrigações: " + error.message);
    return rows ?? [];
  });
