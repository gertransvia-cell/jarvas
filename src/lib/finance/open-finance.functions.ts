import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "@/integrations/supabase/foundation.types";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { projectProviderInstallmentRows } from "./finance-projections";
import { isInstallmentProviderTransaction } from "./open-finance";

const PLUGGY_API = "https://api.pluggy.ai";
type Db = SupabaseClient<Database>;
type Slot = "primary" | "secondary";
type PluggyAccount = {
  id: string; itemId: string; type: "BANK" | "CREDIT"; subtype?: string; name: string;
  marketingName?: string | null; number?: string; balance: number; currencyCode?: string;
  creditData?: {
    creditLimit?: number; availableCreditLimit?: number; brand?: string;
    balanceDueDate?: string; balanceCloseDate?: string;
  } | null;
};
type PluggyItem = { id: string; clientUserId?: string; connector?: { name?: string; imageUrl?: string; primaryColor?: string } };
type PluggyTransaction = {
  id: string; description: string; amount: number; date: string; type: "DEBIT" | "CREDIT";
  status?: string; category?: string | null; currencyCode?: string;
  merchant?: { name?: string; businessName?: string; cnpj?: string } | null;
  billId?: string | null; billForecastDate?: string | null; billPostDate?: string | null;
  creditCardMetadata?: { installmentNumber?: number | null; totalInstallments?: number | null; totalAmount?: number | null; billForecastDate?: string | null; billPostDate?: string | null } | null;
  installmentNumber?: number | null; totalInstallments?: number | null;
};
type PluggyBill = { id: string; dueDate: string; billClosingDate?: string | null; totalAmount: number; totalAmountCurrencyCode: string };

async function workspaceFor(db: Db, userId: string, permission: "finance.read" | "finance.write" = "finance.read") {
  const { data, error } = await db.from("workspace_members").select("workspace_id,role_id")
    .eq("user_id", userId).eq("status", "active").order("created_at", { ascending: true }).limit(2);
  if (error) throw new Error("Não foi possível identificar o workspace.");
  if ((data ?? []).length > 1) throw new Error("Selecione explicitamente um workspace para esta integração.");
  const membership = data?.[0];
  if (!membership?.workspace_id || !membership.role_id) throw new Error("Seu workspace ainda não foi ativado.");
  const admin = await adminClient();
  const { data: grant, error: grantError } = await admin.from("role_permissions").select("permission_key")
    .eq("role_id", membership.role_id).eq("permission_key", permission).maybeSingle();
  if (grantError || !grant) throw new Error("Você não tem permissão para esta operação no workspace.");
  return membership.workspace_id as string;
}

async function adminClient() {
  const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
  return supabaseAdmin as unknown as Db;
}

async function itemsForWorkspace(admin: Db, workspaceId: string) {
  const { data, error } = await admin.from("finance_provider_items").select("*")
    .eq("workspace_id", workspaceId).eq("provider", "pluggy").neq("status", "disabled");
  if (error) throw new Error("Falha ao consultar conexões Open Finance.");
  return (data ?? []) as Array<{ id: string; external_item_id: string; connection_name: string; connection_slot: Slot; status: string; last_sync_at: string | null; last_error: string | null }>;
}

async function credentialsForWorkspace(admin: Db, workspaceId: string, slot: Slot) {
  const { data, error } = await admin.from("finance_provider_credentials")
    .select("client_id,client_secret,updated_at")
    .eq("workspace_id", workspaceId).eq("provider", "pluggy").eq("connection_slot", slot).maybeSingle();
  if (error) throw new Error("Falha ao consultar credenciais protegidas.");
  if (data?.client_id && data?.client_secret) {
    return { clientId: data.client_id as string, clientSecret: data.client_secret as string, custom: true, updatedAt: data.updated_at as string };
  }
  if (slot === "secondary") throw new Error("Cadastre as credenciais do Meu Pluggy 02.");
  return {
    clientId: process.env["PLUGGY_CLIENT_ID"] ?? "",
    clientSecret: process.env["PLUGGY_CLIENT_SECRET"] ?? "",
    custom: false,
    updatedAt: null as string | null,
  };
}

async function apiKeyForWorkspace(admin: Db, workspaceId: string, slot: Slot) {
  const credentials = await credentialsForWorkspace(admin, workspaceId, slot);
  if (!credentials.clientId || !credentials.clientSecret) throw new Error("Configure as credenciais da Pluggy.");
  const response = await fetch(`${PLUGGY_API}/auth`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ clientId: credentials.clientId, clientSecret: credentials.clientSecret }),
  });
  if (!response.ok) throw new Error("Credenciais Pluggy inválidas.");
  const body = await response.json() as { apiKey: string };
  return body.apiKey;
}

async function pluggyGet<T>(apiKey: string, path: string): Promise<T> {
  const response = await fetch(`${PLUGGY_API}${path}`, { headers: { "X-API-KEY": apiKey } });
  if (!response.ok) throw new Error(`Pluggy respondeu com erro ${response.status}.`);
  return await response.json() as T;
}

async function getAllTransactions(apiKey: string, accountId: string, from: string): Promise<PluggyTransaction[]> {
  const query = new URLSearchParams({ accountId, dateFrom: from });
  const seenCursors = new Set<string>();
  const seenIds = new Set<string>();
  const transactions: PluggyTransaction[] = [];
  let path = `/v2/transactions?${query.toString()}`;
  for (let page = 0; page < 1000; page++) {
    const response = await pluggyGet<{ results: PluggyTransaction[]; next?: string | null }>(apiKey, path);
    for (const tx of response.results ?? []) {
      if (!tx.id || seenIds.has(tx.id)) continue;
      seenIds.add(tx.id);
      transactions.push(tx);
    }
    if (!response.next) return transactions;
    const next = response.next.startsWith("?") ? `/v2/transactions${response.next}`
      : response.next.startsWith("/v2/transactions?") ? response.next : null;
    if (!next || seenCursors.has(next)) throw new Error("Paginação inesperada na Pluggy.");
    seenCursors.add(next);
    path = next;
  }
  throw new Error("O extrato excedeu o limite de páginas desta sincronização.");
}

function toDate(value?: string | null) {
  if (!value) return null;
  const result = value.slice(0, 10);
  return /^\d{4}-\d{2}-\d{2}$/.test(result) ? result : null;
}

function normalizedBrand(value?: string | null) {
  const brand = (value ?? "").toUpperCase();
  return ["VISA","MASTERCARD","ELO","AMEX","HIPERCARD"].includes(brand) ? brand : "OTHER";
}

function toPeriod(value?: string | null, fallback?: string) {
  if (value && /^\d{4}-(0[1-9]|1[0-2])/.test(value)) return value.slice(0, 7);
  return fallback?.slice(0, 7) ?? null;
}

async function syncAccount(admin: Db, workspaceId: string, userId: string, itemId: string, account: PluggyAccount, apiKey: string, institution: string) {
  let invoiceCount = 0;
  const { data: existingMap, error: mapError } = await admin.from("finance_provider_accounts")
    .select("id,account_id").eq("workspace_id", workspaceId).eq("provider_item_id", itemId).eq("external_account_id", account.id).maybeSingle();
  if (mapError) throw new Error("Falha ao consultar o vínculo da conta bancária.");

  const providerKey = `${itemId}:${account.id}`;
  let accountId = existingMap?.account_id as string | undefined;
  if (!accountId) {
    const { data: orphanedAccount, error: orphanError } = await admin.from("finance_accounts")
      .select("id").eq("workspace_id", workspaceId).eq("provider_account_key", providerKey).maybeSingle();
    if (orphanError) throw new Error("Falha ao recuperar o vínculo de conta Open Finance.");
    accountId = orphanedAccount?.id as string | undefined;
  }
  if (!accountId) {
    const accountKind = account.type === "CREDIT" ? "credit_card"
      : /savings/i.test(account.subtype ?? "") ? "savings" : "checking";
    const { data: created, error } = await admin.from("finance_accounts").insert({
      workspace_id: workspaceId, account_kind: accountKind, origin: "open_finance",
      provider_account_key: providerKey,
      name: account.marketingName || account.name, institution,
      currency_code: account.currencyCode || "BRL", number_masked: (account.number ?? "").slice(-4),
      opening_balance_cents: 0, created_by: userId,
    }).select("id").single();
    if (error || !created) throw new Error("Não foi possível criar a conta importada.");
    accountId = created.id as string;
  } else {
    await admin.from("finance_accounts").update({
      name: account.marketingName || account.name, institution,
      currency_code: account.currencyCode || "BRL", number_masked: (account.number ?? "").slice(-4),
    }).eq("workspace_id", workspaceId).eq("id", accountId);
  }

  if (account.type === "CREDIT") {
    const dueDay = toDate(account.creditData?.balanceDueDate)?.slice(8, 10);
    const closingDay = toDate(account.creditData?.balanceCloseDate)?.slice(8, 10);
    const { error: cardError } = await admin.from("finance_cards").upsert({
      workspace_id: workspaceId, account_id: accountId, card_kind: "credit",
      brand: normalizedBrand(account.creditData?.brand), last_four: (account.number ?? "").slice(-4),
      credit_limit_cents: Math.round((account.creditData?.creditLimit ?? 0) * 100),
      due_day: dueDay ? Number(dueDay) : null, closing_day: closingDay ? Number(closingDay) : null,
      created_by: userId,
    }, { onConflict: "workspace_id,account_id" });
    if (cardError) throw new Error("Não foi possível criar ou atualizar o perfil do cartão importado.");
  }

  const { error: linkError } = await admin.from("finance_provider_accounts").upsert({
    workspace_id: workspaceId, provider_item_id: itemId, external_account_id: account.id,
    account_id: accountId, external_type: account.type, external_name: account.marketingName || account.name,
  }, { onConflict: "workspace_id,provider_item_id,external_account_id" });
  if (linkError) throw new Error("Não foi possível vincular a conta importada.");

  const { data: providerAccount, error: providerAccountError } = await admin.from("finance_provider_accounts")
    .select("id").eq("workspace_id", workspaceId).eq("provider_item_id", itemId).eq("external_account_id", account.id).single();
  if (providerAccountError || !providerAccount) throw new Error("Vínculo Open Finance indisponível.");

  const capturedAt = new Date().toISOString();
  const { error: snapshotError } = await admin.from("finance_account_snapshots").insert({
    workspace_id: workspaceId, account_id: accountId, provider_account_id: providerAccount.id,
    snapshot_source: "open_finance", balance_cents: Math.round(account.balance * 100),
    available_cents: account.type === "CREDIT" && account.creditData?.availableCreditLimit != null
      ? Math.round(account.creditData.availableCreditLimit * 100) : null,
    credit_limit_cents: account.type === "CREDIT" && account.creditData?.creditLimit != null
      ? Math.round(account.creditData.creditLimit * 100) : null,
    captured_at: capturedAt, created_by: userId,
  });
  if (snapshotError) throw new Error("Saldo importado não pôde ser preservado.");

  if (account.type === "CREDIT") {
    const cardFields: Record<string, unknown> = {};
    if (account.creditData?.brand) cardFields.brand = normalizedBrand(account.creditData.brand);
    if (account.creditData?.creditLimit != null) cardFields.credit_limit_cents = Math.round(account.creditData.creditLimit * 100);
    const dueDay = toDate(account.creditData?.balanceDueDate)?.slice(8, 10);
    const closingDay = toDate(account.creditData?.balanceCloseDate)?.slice(8, 10);
    if (dueDay) cardFields.due_day = Number(dueDay);
    if (closingDay) cardFields.closing_day = Number(closingDay);
    if (Object.keys(cardFields).length) {
      const { error } = await admin.from("finance_cards").update(cardFields).eq("workspace_id", workspaceId).eq("account_id", accountId);
      if (error) throw new Error("Perfil do cartão não pôde ser atualizado.");
    }
  }

  const from = new Date(Date.now() - 365 * 86400000).toISOString().slice(0, 10);
  const transactions = await getAllTransactions(apiKey, account.id, from);
  const rows = transactions.map(tx => {
    const number = tx.creditCardMetadata?.installmentNumber ?? tx.installmentNumber ?? null;
    const total = tx.creditCardMetadata?.totalInstallments ?? tx.totalInstallments ?? null;
    const billPeriod = toPeriod(tx.creditCardMetadata?.billForecastDate ?? tx.billForecastDate
      ?? tx.creditCardMetadata?.billPostDate ?? tx.billPostDate, tx.date);
    return {
      workspace_id: workspaceId, provider_account_id: providerAccount.id,
      external_transaction_id: tx.id, amount_cents: Math.round(Math.abs(tx.amount) * 100),
      currency_code: tx.currencyCode || account.currencyCode || "BRL",
      direction: tx.type === "CREDIT" ? "credit" : "debit",
      provider_status: tx.status === "PENDING" ? "PENDING" : tx.status === "POSTED" ? "POSTED" : "OTHER",
      description: (tx.description ?? "").slice(0, 500), transaction_date: tx.date,
      merchant_name: (tx.merchant?.name ?? "").slice(0, 200),
      category_name: (tx.category ?? "").slice(0, 100), bill_external_id: tx.billId ?? null,
      bill_forecast_period: billPeriod, installment_number: number, total_installments: total,
      metadata: {
        billForecastDate: tx.creditCardMetadata?.billForecastDate ?? tx.billForecastDate ?? null,
        billPostDate: tx.creditCardMetadata?.billPostDate ?? tx.billPostDate ?? null,
        totalAmount: tx.creditCardMetadata?.totalAmount ?? null,
        purchaseDate: tx.creditCardMetadata?.purchaseDate ?? null,
      },
      captured_at: capturedAt,
    };
  });
  for (let i = 0; i < rows.length; i += 500) {
    const batch = rows.slice(i, i + 500);
    const { error } = await admin.from("finance_provider_transactions").upsert(batch, {
      onConflict: "workspace_id,provider_account_id,external_transaction_id",
    });
    if (error) throw new Error("Transações importadas não puderam ser atualizadas.");
  }

  if (account.type === "CREDIT") {
    const { data: card } = await admin.from("finance_cards").select("id,due_day")
      .eq("workspace_id", workspaceId).eq("account_id", accountId).single();
    if (card) {
      const { data: providerRows, error: providerRowsError } = await admin.from("finance_provider_transactions")
        .select("id,description,amount_cents,transaction_date,bill_forecast_period,installment_number,total_installments,provider_status,metadata")
        .eq("workspace_id", workspaceId).eq("provider_account_id", providerAccount.id)
        .not("installment_number", "is", null).not("total_installments", "is", null);
      if (providerRowsError) throw new Error("Parcelas do cartão não puderam ser consultadas.");
      const schedules = projectProviderInstallmentRows((providerRows ?? []).map(tx => ({
        id: tx.id, description: tx.description, amountCents: Number(tx.amount_cents),
        period: tx.bill_forecast_period ?? tx.transaction_date.slice(0, 7),
        installmentNumber: tx.installment_number, totalInstallments: tx.total_installments, purchaseDate: tx.metadata?.purchaseDate ?? null,
      })), card.due_day ?? 10);
      await admin.from("finance_card_installments").update({ status: "cancelled" })
        .eq("workspace_id", workspaceId).eq("card_id", card.id).eq("origin", "open_finance")
        .in("status", ["planned", "posted"]);
      const installmentRows = schedules.map(s => ({
        workspace_id: workspaceId, card_id: card.id, purchase_id: null,
        provider_transaction_id: s.providerTransactionId,
        installment_number: s.installmentNumber, total_installments: s.totalInstallments,
        period: s.period, due_on: s.dueOn, amount_cents: s.amountCents,
        status: s.installmentNumber === (providerRows ?? []).find(r => r.id === s.providerTransactionId)?.installment_number
          && (providerRows ?? []).find(r => r.id === s.providerTransactionId)?.provider_status === "POSTED"
          ? "posted" : "planned",
        origin: "open_finance",
      }));
      for (let i = 0; i < installmentRows.length; i += 500) {
        const { error } = await admin.from("finance_card_installments").upsert(installmentRows.slice(i, i + 500), {
          onConflict: "workspace_id,provider_transaction_id,installment_number",
        });
        if (error) throw new Error("Projeções de parcelas não puderam ser salvas.");
      }

      const bills = await fetchBills(apiKey, account.id);
      for (const bill of bills) {
        const dueOn = toDate(bill.dueDate);
        const closingOn = toDate(bill.billClosingDate);
        if (!dueOn || !closingOn || bill.totalAmountCurrencyCode !== "BRL"
          || !Number.isFinite(bill.totalAmount) || bill.totalAmount < 0) continue;
        const period = dueOn.slice(0, 7);
        const { data: existingInvoice } = await admin.from("finance_card_invoices")
          .select("id,origin,status").eq("workspace_id", workspaceId).eq("card_id", card.id).eq("period", period).maybeSingle();
        if (existingInvoice?.origin === "manual" || existingInvoice?.status === "paid") continue;
        const invoice = {
          workspace_id: workspaceId, card_id: card.id, period, due_on: dueOn, closing_on: closingOn,
          total_cents: Math.round(bill.totalAmount * 100), origin: "open_finance",
          provider_bill_id: bill.id, status: "closed", captured_at: capturedAt, created_by: userId,
        };
        const { error } = await admin.from("finance_card_invoices").upsert(invoice, { onConflict: "workspace_id,card_id,period" });
        if (error) throw new Error("Fatura oficial não pôde ser sincronizada.");
        invoiceCount++;
      }
    }
  }

  await admin.from("finance_provider_accounts").update({ last_sync_at: capturedAt })
    .eq("workspace_id", workspaceId).eq("id", providerAccount.id);
  return { accountId, importedTransactions: rows.length, accountType: account.type, invoiceCount };
}

async function fetchBills(apiKey: string, accountId: string): Promise<PluggyBill[]> {
  const results: PluggyBill[] = [];
  for (let page = 1; page <= 5; page++) {
    const response = await pluggyGet<{ results: PluggyBill[]; totalPages?: number }>(
      apiKey, `/bills?accountId=${encodeURIComponent(accountId)}&pageSize=100&page=${page}`
    );
    results.push(...(response.results ?? []));
    if (!response.totalPages || page >= response.totalPages) break;
  }
  return results;
}

export const getOpenFinanceCredentialStatus = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .inputValidator((v: unknown) => z.object({ slot: z.enum(["primary", "secondary"]).default("primary") }).parse(v ?? {}))
  .handler(async ({ data, context }) => {
    const admin = await adminClient();
    const workspaceId = await workspaceFor(context.supabase as unknown as Db, context.userId);
    try {
      const c = await credentialsForWorkspace(admin, workspaceId, data.slot);
      return { slot: data.slot, configured: !!c.clientId && !!c.clientSecret, clientId: c.clientId, custom: c.custom,
        updatedAt: c.updatedAt, secretHint: c.clientSecret ? "••••" + c.clientSecret.slice(-4) : "" };
    } catch (error) {
      if (data.slot === "secondary") return { slot: data.slot, configured: false, clientId: "", custom: true, updatedAt: null, secretHint: "" };
      throw error;
    }
  });

export const updateOpenFinanceCredentials = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((v: unknown) => z.object({
    slot: z.enum(["primary", "secondary"]).default("primary"),
    clientId: z.string().trim().min(8).max(100),
    clientSecret: z.string().trim().min(8).max(500),
  }).parse(v))
  .handler(async ({ data, context }) => {
    const admin = await adminClient();
    const workspaceId = await workspaceFor(context.supabase as unknown as Db, context.userId, "finance.write");
    const auth = await fetch(`${PLUGGY_API}/auth`, {
      method: "POST", headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ clientId: data.clientId, clientSecret: data.clientSecret }),
    });
    if (!auth.ok) throw new Error("A Pluggy recusou as credenciais informadas.");
    const items = await itemsForWorkspace(admin, workspaceId);
    const current = await credentialsForWorkspace(admin, workspaceId, data.slot).catch(() => null);
    if (items.some(item => item.connection_slot === data.slot) && current && current.clientId !== data.clientId) {
      throw new Error("Esta conexão possui instituições vinculadas. Remova ou migre as conexões antes de trocar o Client ID.");
    }
    const { error } = await admin.from("finance_provider_credentials").upsert({
      workspace_id: workspaceId, provider: "pluggy", connection_slot: data.slot,
      client_id: data.clientId, client_secret: data.clientSecret, created_by: context.userId, updated_at: new Date().toISOString(),
    }, { onConflict: "workspace_id,provider,connection_slot" });
    if (error) throw new Error("Não foi possível guardar as credenciais protegidas.");
    return { ok: true, slot: data.slot };
  });

export const createOpenFinanceConnectToken = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((v: unknown) => z.object({ slot: z.enum(["primary", "secondary"]).default("primary") }).parse(v ?? {}))
  .handler(async ({ data, context }) => {
    const admin = await adminClient();
    const workspaceId = await workspaceFor(context.supabase as unknown as Db, context.userId, "finance.write");
    const apiKey = await apiKeyForWorkspace(admin, workspaceId, data.slot);
    const response = await fetch(`${PLUGGY_API}/connect_token`, {
      method: "POST", headers: { "X-API-KEY": apiKey, "Content-Type": "application/json" },
      body: JSON.stringify({ clientUserId: workspaceId }),
    });
    if (!response.ok) throw new Error("Não foi possível iniciar a conexão Open Finance.");
    const body = await response.json() as { accessToken: string };
    return { connectToken: body.accessToken, slot: data.slot };
  });

export const saveOpenFinanceItem = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((v: unknown) => z.object({
    itemId: z.string().trim().min(1).max(200), connectorName: z.string().max(140).default(""),
    slot: z.enum(["primary", "secondary"]).default("primary"),
  }).parse(v))
  .handler(async ({ data, context }) => {
    const admin = await adminClient();
    const workspaceId = await workspaceFor(context.supabase as unknown as Db, context.userId, "finance.write");
    const apiKey = await apiKeyForWorkspace(admin, workspaceId, data.slot);
    const item = await pluggyGet<PluggyItem>(apiKey, `/items/${encodeURIComponent(data.itemId)}`);
    if (item.clientUserId && item.clientUserId !== workspaceId) throw new Error("A conexão não pertence a este workspace.");
    const { error } = await admin.from("finance_provider_items").upsert({
      workspace_id: workspaceId, provider: "pluggy", external_item_id: data.itemId,
      connection_name: data.connectorName || item.connector?.name || "Instituição financeira",
      connection_slot: data.slot, status: "active", created_by: context.userId, last_error: "",
    }, { onConflict: "workspace_id,provider,external_item_id" });
    if (error) throw new Error("Não foi possível salvar a conexão Open Finance.");
    return { ok: true };
  });

export const removeOpenFinanceItem = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((v: unknown) => z.object({ itemId: z.string().min(1).max(200) }).parse(v))
  .handler(async ({ data, context }) => {
    const admin = await adminClient();
    const workspaceId = await workspaceFor(context.supabase as unknown as Db, context.userId, "finance.write");
    const { error } = await admin.from("finance_provider_items").update({ status: "disabled" })
      .eq("workspace_id", workspaceId).eq("external_item_id", data.itemId);
    if (error) throw new Error("Não foi possível desconectar a instituição.");
    return { ok: true };
  });

export const syncOpenFinanceWorkspace = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    const admin = await adminClient();
    const workspaceId = await workspaceFor(context.supabase as unknown as Db, context.userId, "finance.write");
    const items = await itemsForWorkspace(admin, workspaceId);
    if (!items.length) return { items: 0, accounts: 0, transactions: 0, invoices: 0, errors: [] as string[] };
    const keys = new Map<Slot, string>();
    const errors: string[] = [];
    for (const slot of ["primary", "secondary"] as const) {
      if (!items.some(item => item.connection_slot === slot)) continue;
      try { keys.set(slot, await apiKeyForWorkspace(admin, workspaceId, slot)); }
      catch (error) { errors.push(`${slot}: ${error instanceof Error ? error.message : "Credenciais indisponíveis"}`); }
    }
    let accounts = 0, transactions = 0, invoices = 0;
    for (const savedItem of items) {
      const apiKey = keys.get(savedItem.connection_slot);
      if (!apiKey) continue;
      try {
        const item = await pluggyGet<PluggyItem>(apiKey, `/items/${encodeURIComponent(savedItem.external_item_id)}`);
        const institution = item.connector?.name || savedItem.connection_name || "Instituição financeira";
        const response = await pluggyGet<{ results: PluggyAccount[] }>(apiKey, `/accounts?itemId=${encodeURIComponent(savedItem.external_item_id)}`);
        for (const account of response.results ?? []) {
          try {
            const synced = await syncAccount(admin, workspaceId, context.userId, savedItem.id, account, apiKey, institution);
            accounts++;
            transactions += synced.importedTransactions;
            invoices += synced.invoiceCount;
          } catch (error) {
            errors.push(`${account.marketingName || account.name}: ${error instanceof Error ? error.message : "Falha na sincronização"}`);
          }
        }
        await admin.from("finance_provider_items").update({ last_sync_at: new Date().toISOString(), status: "active", last_error: "" })
          .eq("workspace_id", workspaceId).eq("id", savedItem.id);
        const { data: syncedInvoices } = await admin.from("finance_card_invoices").select("id")
          .eq("workspace_id", workspaceId).eq("origin", "open_finance").gte("captured_at", new Date(Date.now() - 60000).toISOString());
        invoices += syncedInvoices?.length ?? 0;
      } catch (error) {
        const message = error instanceof Error ? error.message : "Falha na conexão";
        errors.push(`${savedItem.connection_name || savedItem.external_item_id}: ${message}`);
        await admin.from("finance_provider_items").update({ status: "error", last_error: message.slice(0, 900) })
          .eq("workspace_id", workspaceId).eq("id", savedItem.id);
      }
    }
    return { items: items.length, accounts, transactions, invoices, errors };
  });

export const getUnreconciledProviderTransactions = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((v: unknown) => z.object({ from: z.string().date().optional(), to: z.string().date().optional() }).parse(v ?? {}))
  .handler(async ({ data, context }) => {
    const db = context.supabase as unknown as Db;
    const workspaceId = await workspaceFor(db, context.userId);
    let query = db.from("finance_provider_transactions")
      .select("id,provider_account_id,external_transaction_id,amount_cents,currency_code,direction,provider_status,description,transaction_date,merchant_name,category_name,bill_forecast_period,installment_number,total_installments")
      .eq("workspace_id", workspaceId).order("transaction_date", { ascending: false }).limit(500);
    if (data.from) query = query.gte("transaction_date", data.from + "T00:00:00");
    if (data.to) query = query.lte("transaction_date", data.to + "T23:59:59");
    const { data: rows, error } = await query;
    if (error) throw new Error("Não foi possível consultar o extrato importado.");
    const ids = (rows ?? []).map(row => row.id);
    const { data: links, error: linkError } = await db.from("finance_reconciliations")
      .select("provider_transaction_id,allocated_cents,status").eq("workspace_id", workspaceId).in("provider_transaction_id", ids.length ? ids : ["00000000-0000-0000-0000-000000000000"]).neq("status", "reversed");
    if (linkError) throw new Error("Não foi possível consultar conciliações.");
    const used = new Map<string, number>();
    for (const link of links ?? []) used.set(link.provider_transaction_id, (used.get(link.provider_transaction_id) ?? 0) + Number(link.allocated_cents));
    return (rows ?? []).map(row => ({
      ...row, matchedCents: used.get(row.id) ?? 0,
      openCents: Math.max(0, Number(row.amount_cents) - (used.get(row.id) ?? 0)),
    })).filter(row => row.openCents > 0);
  });

export const getOpenFinanceOverview = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    const admin = await adminClient();
    const workspaceId = await workspaceFor(context.supabase as unknown as Db, context.userId);
    const items = await itemsForWorkspace(admin, workspaceId);
    const slots = await Promise.all((["primary", "secondary"] as const).map(async slot => {
      try {
        const credentials = await credentialsForWorkspace(admin, workspaceId, slot);
        return { slot, configured: !!credentials.clientId && !!credentials.clientSecret, custom: credentials.custom,
          updatedAt: credentials.updatedAt, connections: items.filter(item => item.connection_slot === slot).map(item => ({ name: item.connection_name, status: item.status, lastSyncAt: item.last_sync_at, lastError: item.last_error })) };
      } catch {
        return { slot, configured: false, custom: slot === "secondary", updatedAt: null, connections: [] as Array<{ name: string; status: string; lastSyncAt: string | null; lastError: string | null }> };
      }
    }));
    return { provider: "pluggy", workspaceId, slots };
  });

export export type OpenFinanceWalletAccount = {
  id: string; itemId: string; connectionSlot: Slot; institution: string; logo: string | null; color: string | null;
  type: "BANK" | "CREDIT"; name: string; number: string; balance: number; creditLimit: number; available: number;
  brand: string; dueDate: string | null; closingDate: string | null;
};
export type OpenFinanceWalletTransaction = {
  id: string; connectionSlot: Slot; accountId: string; description: string; amount: number; date: string;
  category: string; account: string; accountType: "BANK" | "CREDIT"; institution: string; logo: string | null; color: string | null;
};

export const getOpenFinanceWallet = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    const db = context.supabase as unknown as Db;
    const workspaceId = await workspaceFor(db, context.userId, "finance.read");
    const [accountsResult, snapshotsResult, cardsResult, providerAccountsResult, itemsResult, transactionsResult, invoicesResult] = await Promise.all([
      db.from("finance_accounts").select("id,account_kind,name,institution,number_masked").eq("workspace_id", workspaceId).eq("origin", "open_finance").eq("is_active", true),
      db.from("finance_account_snapshots").select("account_id,balance_cents,available_cents,credit_limit_cents,captured_at").eq("workspace_id", workspaceId).order("captured_at", { ascending: false }),
      db.from("finance_cards").select("id,account_id,brand,credit_limit_cents,due_day,closing_day").eq("workspace_id", workspaceId).eq("is_active", true),
      db.from("finance_provider_accounts").select("id,account_id,provider_item_id,external_account_id").eq("workspace_id", workspaceId),
      db.from("finance_provider_items").select("id,external_item_id,connection_name,connection_slot,status,last_error").eq("workspace_id", workspaceId).eq("provider", "pluggy").neq("status", "disabled"),
      db.from("finance_provider_transactions").select("id,provider_account_id,external_transaction_id,amount_cents,direction,description,transaction_date,category_name,installment_number,total_installments,metadata").eq("workspace_id", workspaceId).gte("transaction_date", new Date(Date.now() - 365 * 86400000).toISOString()).order("transaction_date", { ascending: false }).limit(5000),
      db.from("finance_card_invoices").select("card_id,due_on,closing_on").eq("workspace_id", workspaceId).neq("status", "cancelled").order("due_on"),
    ]);
    for (const result of [accountsResult,snapshotsResult,cardsResult,providerAccountsResult,itemsResult,transactionsResult,invoicesResult]) {
      if (result.error) throw new Error("Falha ao carregar dados Open Finance: " + result.error.message);
    }
    const accounts = accountsResult.data ?? [];
    const providerAccounts = providerAccountsResult.data ?? [];
    const providerItems = itemsResult.data ?? [];
    const snapshots = snapshotsResult.data ?? [];
    const cards = cardsResult.data ?? [];
    const invoices = invoicesResult.data ?? [];
    const latestSnapshot = new Map<string, typeof snapshots[number]>();
    for (const snapshot of snapshots) if (!latestSnapshot.has(snapshot.account_id)) latestSnapshot.set(snapshot.account_id, snapshot);
    const itemById = new Map(providerItems.map(item => [item.id, item]));
    const providerById = new Map(providerAccounts.map(item => [item.id, item]));
    const cardByAccount = new Map(cards.map(card => [card.account_id, card]));
    const walletAccounts: OpenFinanceWalletAccount[] = accounts.flatMap(account => {
      const provider = providerAccounts.find(item => item.account_id === account.id);
      const item = provider ? itemById.get(provider.provider_item_id) : null;
      if (!provider || !item) return [];
      const snapshot = latestSnapshot.get(account.id);
      const card = cardByAccount.get(account.id);
      const nextInvoice = invoices.find(invoice => card && invoice.card_id === card.id);
      const type = account.account_kind === "credit_card" ? "CREDIT" : "BANK";
      return [{
        id: account.id, itemId: item.external_item_id, connectionSlot: item.connection_slot as Slot,
        institution: account.institution || item.connection_name || "Instituição financeira", logo: null, color: null,
        type, name: account.name, number: (account.number_masked ?? "").slice(-4),
        balance: Number(snapshot?.balance_cents ?? 0) / 100,
        creditLimit: Number(snapshot?.credit_limit_cents ?? card?.credit_limit_cents ?? 0) / 100,
        available: Number(snapshot?.available_cents ?? 0) / 100, brand: card?.brand ?? "",
        dueDate: nextInvoice?.due_on ?? null, closingDate: nextInvoice?.closing_on ?? null,
      }];
    });
    const transactionRows = (transactionsResult.data ?? []).filter(transaction => !isInstallmentProviderTransaction(transaction));
    const walletTransactions: OpenFinanceWalletTransaction[] = transactionRows.flatMap(transaction => {
      const provider = providerById.get(transaction.provider_account_id);
      const account = provider ? accounts.find(item => item.id === provider.account_id) : null;
      const item = provider ? itemById.get(provider.provider_item_id) : null;
      if (!provider || !account || !item) return [];
      const type = account.account_kind === "credit_card" ? "CREDIT" : "BANK";
      return [{
        id: transaction.external_transaction_id || transaction.id, connectionSlot: item.connection_slot as Slot,
        accountId: account.id, description: transaction.description,
        amount: (transaction.direction === "debit" ? -1 : 1) * Number(transaction.amount_cents) / 100,
        date: transaction.transaction_date.slice(0, 10), category: transaction.category_name || "Outros",
        account: account.name, accountType: type, institution: account.institution || item.connection_name || "Instituição financeira", logo: null, color: null,
      }];
    });
    const itemErrors = providerItems.filter(item => item.status === "error" || item.last_error).map(item => `${item.connection_name}: ${item.last_error || "Conexão com erro"}`);
    return { accounts: walletAccounts, transactions: walletTransactions, error: itemErrors.length ? itemErrors.join("; ") : null };
  });


export const getOpenFinanceCardStatement = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .inputValidator((v: unknown) => z.object({
    accountId: z.string().uuid(),
    month: z.string().regex(/^\d{4}-\d{2}$/),
  }).parse(v))
  .handler(async ({ data, context }) => {
    const db = context.supabase as unknown as Db;
    const workspaceId = await workspaceFor(db, context.userId, "finance.read");
    const { data: account, error: accountError } = await db.from("finance_accounts")
      .select("id,account_kind,name,institution,number_masked")
      .eq("workspace_id", workspaceId).eq("id", data.accountId).eq("account_kind", "credit_card").eq("is_active", true).maybeSingle();
    if (accountError || !account) throw new Error("Cartão não encontrado neste workspace.");

    const { data: card, error: cardError } = await db.from("finance_cards")
      .select("id,credit_limit_cents,closing_day,due_day,brand")
      .eq("workspace_id", workspaceId).eq("account_id", account.id).eq("is_active", true).maybeSingle();
    if (cardError || !card) throw new Error("Perfil do cartão não encontrado.");

    const [invoiceResult, installmentsResult, providerAccountResult, snapshotResult] = await Promise.all([
      db.from("finance_card_invoices").select("id,period,closing_on,due_on,total_cents,origin,status")
        .eq("workspace_id", workspaceId).eq("card_id", card.id).eq("period", data.month).neq("status", "cancelled").maybeSingle(),
      db.from("finance_card_installments").select("id,purchase_id,provider_transaction_id,installment_number,total_installments,amount_cents,due_on,status")
        .eq("workspace_id", workspaceId).eq("card_id", card.id).eq("period", data.month).order("due_on"),
      db.from("finance_provider_accounts").select("id").eq("workspace_id", workspaceId).eq("account_id", account.id).maybeSingle(),
      db.from("finance_account_snapshots").select("credit_limit_cents,available_cents,captured_at")
        .eq("workspace_id", workspaceId).eq("account_id", account.id).order("captured_at", { ascending: false }).limit(1).maybeSingle(),
    ]);
    for (const result of [invoiceResult, installmentsResult, providerAccountResult, snapshotResult]) {
      if (result.error) throw new Error("Falha ao consultar histórico do cartão: " + result.error.message);
    }

    const installmentRows = installmentsResult.data ?? [];
    const purchaseIds = [...new Set(installmentRows.map(row => row.purchase_id).filter((id): id is string => !!id))];
    const purchasesResult = purchaseIds.length
      ? await db.from("finance_card_purchases").select("id,description,merchant_name,purchase_on").eq("workspace_id", workspaceId).in("id", purchaseIds)
      : { data: [], error: null };
    if (purchasesResult.error) throw new Error("Falha ao consultar compras do cartão.");

    let transactions = installmentRows.map(row => {
      const purchase = (purchasesResult.data ?? []).find(item => item.id === row.purchase_id);
      const label = purchase?.merchant_name || purchase?.description || "Compra no cartão";
      const description = Number(row.total_installments) > 1
        ? label + " (" + row.installment_number + "/" + row.total_installments + ")"
        : label;
      return { id: row.id, date: purchase?.purchase_on ?? row.due_on, description, amount: Number(row.amount_cents) / 100 };
    });

    if (!transactions.length && providerAccountResult.data?.id) {
      const [year, month] = data.month.split("-").map(Number);
      const next = new Date(Date.UTC(year, month, 1));
      const nextMonth = String(next.getUTCFullYear()) + "-" + String(next.getUTCMonth() + 1).padStart(2, "0");
      const { data: providerTransactions, error: transactionError } = await db.from("finance_provider_transactions")
        .select("id,amount_cents,direction,description,transaction_date")
        .eq("workspace_id", workspaceId).eq("provider_account_id", providerAccountResult.data.id)
        .gte("transaction_date", data.month + "-01T00:00:00-03:00")
        .lt("transaction_date", nextMonth + "-01T00:00:00-03:00")
        .order("transaction_date", { ascending: true });
      if (transactionError) throw new Error("Falha ao consultar movimentações do cartão.");
      transactions = (providerTransactions ?? []).map(row => ({
        id: row.id,
        date: row.transaction_date.slice(0, 10),
        description: row.description,
        amount: (row.direction === "debit" ? 1 : -1) * Number(row.amount_cents) / 100,
      }));
    }

    const invoice = invoiceResult.data;
    const snapshot = snapshotResult.data;
    const totalCents = snapshot?.credit_limit_cents ?? card.credit_limit_cents;
    const availableCents = snapshot?.available_cents ?? null;
    const usedCents = totalCents != null && availableCents != null ? Math.max(0, Number(totalCents) - Number(availableCents)) : null;
    const limits = totalCents != null || availableCents != null
      ? { total: totalCents == null ? null : Number(totalCents) / 100, available: availableCents == null ? null : Number(availableCents) / 100, used: usedCents == null ? null : usedCents / 100 }
      : null;

    return {
      source: invoice ? "saved" as const : "Open Finance" as const,
      historyAvailable: true,
      limits,
      invoice: invoice ? { amount: Number(invoice.total_cents) / 100, closingDate: invoice.closing_on, dueDate: invoice.due_on } : null,
      transactions,
    };
  });
