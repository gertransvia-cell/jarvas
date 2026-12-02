/* eslint-disable @typescript-eslint/no-explicit-any -- Finance provider tables are not yet present in generated Supabase types; all reads are scoped to a validated workspace membership. */
import { supabaseAdmin } from "@/integrations/supabase/client.server";

type AccountKind = "BANK" | "CREDIT";
type ResolvedFinanceAccount = {
  id: string;
  workspaceId: string;
  providerAccountId: string;
  type: AccountKind;
  name: string;
};

async function workspaceForUser(userId: string, permission: "finance.read" | "finance.write"): Promise<string> {
  const { data, error } = await (supabaseAdmin as any).from("workspace_members")
    .select("workspace_id").eq("user_id", userId).eq("status", "active").limit(2);
  if (error) throw new Error("Não foi possível validar o workspace da conta.");
  const memberships = (data ?? []) as Array<{ workspace_id: string }>;
  if (!memberships.length) throw new Error("Usuário sem workspace ativo.");
  if (memberships.length > 1) throw new Error("Selecione um workspace antes de usar a conta Open Finance.");
  const workspaceId = memberships[0].workspace_id;
  const { data: membership, error: membershipError } = await (supabaseAdmin as any).from("workspace_members")
    .select("role_id").eq("workspace_id", workspaceId).eq("user_id", userId).eq("status", "active").single();
  if (membershipError || !membership?.role_id) throw new Error("Membership ativo não encontrado.");
  const { data: permissions, error: permissionError } = await (supabaseAdmin as any).from("role_permissions")
    .select("permission_key").eq("role_id", membership.role_id).eq("permission_key", permission);
  if (permissionError || !permissions?.length) throw new Error("Sem permissão para consultar contas financeiras.");
  return workspaceId;
}

async function resolveFinanceAccount(userId: string, accountId: string, permission: "finance.read" | "finance.write"): Promise<ResolvedFinanceAccount> {
  const workspaceId = await workspaceForUser(userId, permission);
  const { data: account, error: accountError } = await (supabaseAdmin as any).from("finance_accounts")
    .select("id,account_kind,name,institution,number_masked,is_active,origin")
    .eq("workspace_id", workspaceId).eq("id", accountId).eq("is_active", true).eq("origin", "open_finance").maybeSingle();
  if (accountError || !account) throw new Error("Conta financeira não encontrada ou inativa neste workspace.");

  const { data: providerAccount, error: providerError } = await (supabaseAdmin as any).from("finance_provider_accounts")
    .select("id,provider_item_id").eq("workspace_id", workspaceId).eq("account_id", accountId).maybeSingle();
  if (providerError || !providerAccount) throw new Error("A conta não possui vínculo Open Finance válido.");

  const { data: providerItem, error: itemError } = await (supabaseAdmin as any).from("finance_provider_items")
    .select("status").eq("workspace_id", workspaceId).eq("id", providerAccount.provider_item_id).maybeSingle();
  if (itemError || providerItem?.status !== "active") throw new Error("A conexão Open Finance desta conta não está ativa.");

  return {
    id: account.id,
    workspaceId,
    providerAccountId: providerAccount.id,
    type: account.account_kind === "credit_card" ? "CREDIT" : "BANK",
    name: [account.name, account.institution, account.number_masked].filter(Boolean).join(" · ").slice(0, 300),
  };
}

export async function assertUserFinanceAccount(_supabase: unknown, userId: string, accountId: string): Promise<AccountKind> {
  return (await resolveFinanceAccount(userId, accountId, "finance.write")).type;
}

export async function assertUserCreditCard(_supabase: unknown, userId: string, accountId: string): Promise<void> {
  const type = (await resolveFinanceAccount(userId, accountId, "finance.read")).type;
  if (type !== "CREDIT") throw new Error("A conta selecionada não é um cartão de crédito Open Finance.");
}

export async function authorizedMovementAccount(userId: string, accountId: string): Promise<{ id: string; name: string; type: AccountKind }> {
  const account = await resolveFinanceAccount(userId, accountId, "finance.write");
  return { id: account.id, name: account.name, type: account.type };
}

export async function authorizedBankMovementEvidence(userId: string, accountId: string, transactionId: string, from: string) {
  const account = await resolveFinanceAccount(userId, accountId, "finance.write");
  if (account.type !== "BANK") throw new Error("Conciliação de conta bancária indisponível para este cartão.");
  const { data: transaction, error } = await (supabaseAdmin as any).from("finance_provider_transactions")
    .select("external_transaction_id,amount_cents,direction,provider_status,description,transaction_date")
    .eq("workspace_id", account.workspaceId).eq("provider_account_id", account.providerAccountId)
    .eq("external_transaction_id", transactionId).gte("transaction_date", from).maybeSingle();
  if (error || !transaction || transaction.provider_status !== "POSTED") {
    throw new Error("Movimentação bancária confirmada não encontrada no extrato sincronizado.");
  }
  return {
    transaction_id: transaction.external_transaction_id,
    account_id: accountId,
    operation_date: String(transaction.transaction_date).slice(0, 10),
    amount_cents: transaction.direction === "debit" ? -Math.abs(Number(transaction.amount_cents)) : Math.abs(Number(transaction.amount_cents)),
    description: String(transaction.description ?? "").slice(0, 500),
  };
}
