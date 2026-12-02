/* eslint-disable @typescript-eslint/no-explicit-any -- finance_account_profiles schema awaits migration/type regeneration; handlers validate the authenticated workspace and account before writes. */
import { projectCardInstallments, type InstallmentTx } from "./card-installment-forecast";
import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { getActiveWorkspaceId } from "@/lib/workspace-context";
import { CARD_PROFILES_MIGRATION_MESSAGE, isMissingCardProfileTable } from "./card-profile-status";

async function assertUserFinanceAccount(db: any, userId: string, accountId: string): Promise<"BANK" | "CREDIT"> {
  const workspaceId = await getActiveWorkspaceId(db, userId);
  const { data, error } = await db.from("finance_accounts").select("account_kind").eq("workspace_id", workspaceId).eq("id", accountId).maybeSingle();
  if (error || !data) throw new Error("Conta não pertence ao workspace ativo.");
  return data.account_kind === "credit_card" ? "CREDIT" : "BANK";
}
async function assertUserCreditCard(db: any, userId: string, accountId: string): Promise<void> {
  if (await assertUserFinanceAccount(db, userId, accountId) !== "CREDIT") throw new Error("A conta informada não é um cartão de crédito.");
}
async function fetchStoredCardInstallments(db: any, workspaceId: string, accountId: string): Promise<InstallmentTx[]> {
  const { data: providers, error: providerError } = await db.from("finance_provider_accounts").select("id")
    .eq("workspace_id", workspaceId).eq("account_id", accountId);
  if (providerError) throw new Error(providerError.message);
  const providerIds = (providers ?? []).map((item:any)=>item.id);
  if (!providerIds.length) return [];
  const { data, error } = await db.from("finance_provider_transactions")
    .select("id,description,amount_cents,direction,transaction_date,installment_number,total_installments,bill_forecast_period,metadata")
    .eq("workspace_id", workspaceId).in("provider_account_id", providerIds)
    .not("installment_number","is",null).not("total_installments","is",null);
  if (error) throw new Error(error.message);
  return (data ?? []).map((tx:any)=>({
    id:tx.id,description:tx.description,date:tx.transaction_date,amount:Number(tx.amount_cents)/100,
    type:tx.direction==="debit"?"DEBIT":"CREDIT",installmentNumber:tx.installment_number,totalInstallments:tx.total_installments,
    billForecastDate:tx.metadata?.billForecastDate ?? tx.bill_forecast_period, billPostDate:tx.metadata?.billPostDate ?? null,
  }));
}
const profileSchema = z.object({
  accountId: z.string().min(1).max(200),
  displayName: z.string().trim().max(100).nullable(),
  cardBrand: z.enum(["VISA", "MASTERCARD", "ELO", "AMEX", "HIPERCARD", "OTHER"]).nullable(),
  annualExpenseId: z.string().uuid().nullable(),
});

export const getFinanceAccountProfiles = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    const { data, error } = await (context.supabase as any).from("finance_account_profiles")
      .select("account_id,display_name,card_brand,annual_expense_id")
      .eq("user_id", context.userId);
    if (error) {
      // Apenas a consulta de perfis pode continuar de modo degradado.
      // Nunca apresentar um vínculo inexistente como confirmado.
      if (isMissingCardProfileTable(error)) return { profiles: [], available: false };
      throw new Error(error.message);
    }
    return { profiles: (data ?? []) as Array<{
      account_id: string; display_name: string | null;
      card_brand: string | null; annual_expense_id: string | null
    }>, available: true };
  });

export const saveFinanceAccountProfile = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input: unknown) => profileSchema.parse(input))
  .handler(async ({ data, context }) => {
    // Verificação de posse do cartão por meio da conexão bancária original.
    const accountType = await assertUserFinanceAccount(context.supabase, context.userId, data.accountId);
    if (accountType === "BANK" && (data.cardBrand || data.annualExpenseId)) throw new Error("Conta bancária não pode ter bandeira ou vínculo de fatura.");
    if (data.annualExpenseId) {
      const { data: annual, error } = await (context.supabase as any).from("annual_expenses")
        .select("id").eq("id", data.annualExpenseId).eq("user_id", context.userId).maybeSingle();
      if (error || !annual) throw new Error("Credor anual não pertence ao usuário.");
    }
    const { error } = await (context.supabase as any).from("finance_account_profiles").upsert({
      user_id: context.userId, account_id: data.accountId,
      display_name: data.displayName || null, card_brand: data.cardBrand,
      annual_expense_id: data.annualExpenseId,
      updated_at: new Date().toISOString(),
    }, { onConflict: "user_id,account_id" });
    if (error) {
      if (isMissingCardProfileTable(error)) throw new Error(CARD_PROFILES_MIGRATION_MESSAGE);
      throw new Error(error.message);
    }
    return { ok: true };
  });

export const recordClosedCardInvoice = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input: unknown) => z.object({
    accountId: z.string().min(1).max(200),
    period: z.string().regex(/^\d{4}-(0[1-9]|1[0-2])$/),
    closedAt: z.string().date(),
    dueDate: z.string().date(),
    amountCents: z.number().int().min(0).max(999999999999),
  }).parse(input))
  .handler(async ({ data, context }) => {
    await assertUserCreditCard(context.supabase, context.userId, data.accountId);
    const {verifyAndCacheAccount}=await import("./launcher-accounts.server");
    await verifyAndCacheAccount(context.userId,data.accountId);
    const { data: outcome, error } = await (context.supabase as any).rpc("apply_closed_card_invoice", {
      p_account_id: data.accountId, p_period: data.period,
      p_closed_at: data.closedAt, p_due_date: data.dueDate,
      p_amount_cents: data.amountCents, p_origin: "manual",
      p_provider_reference: null,
    });
    if (error) throw new Error(error.message);
    return { ok: true, status: outcome as string };
  });

/**
 * Sincroniza somente faturas que a instituição efetivamente reportou como fechadas.
 * Uma conta não vinculada, um pagamento já registrado ou exercício arquivado nunca é alterado.
 * O mês da competência corresponde ao vencimento.
 */
export const syncProviderClosedCardInvoices = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    const { supabase, userId } = context;
    const workspaceId = await getActiveWorkspaceId(supabase, userId);
    const { data: profiles, error: profilesError } = await (supabase as any).from("finance_account_profiles")
      .select("account_id,annual_expense_id").eq("user_id", userId).not("annual_expense_id", "is", null);
    if (profilesError) {
      if (isMissingCardProfileTable(profilesError)) throw new Error(CARD_PROFILES_MIGRATION_MESSAGE);
      throw new Error(profilesError.message);
    }
    const linked = (profiles ?? []) as Array<{account_id:string;annual_expense_id:string}>;
    const accountIds = linked.map(profile => profile.account_id);
    if (!accountIds.length) return { updated: 0, unchanged: 0, skipped: 0, errors: [] as string[], linkedCards: 0 };
    const [cardsResult] = await Promise.all([
      (supabase as any).from("finance_cards").select("id,account_id").eq("workspace_id", workspaceId).in("account_id", accountIds),
    ]);
    if (cardsResult.error) throw new Error(cardsResult.error.message);
    const cards = cardsResult.data ?? [];
    const cardById = new Map(cards.map((card:any) => [card.id, card.account_id]));
    const cardIds = cards.map((card:any) => card.id);
    if (!cardIds.length) return { updated: 0, unchanged: 0, skipped: 0, errors: [] as string[], linkedCards: linked.length };
    const today = new Date().toISOString().slice(0, 10);
    const earliest = new Date(Date.now() - 90 * 86400000).toISOString().slice(0, 10);
    const latest = new Date(Date.now() + 60 * 86400000).toISOString().slice(0, 10);
    const { data: invoices, error: invoiceError } = await (supabase as any).from("finance_card_invoices")
      .select("id,card_id,period,closing_on,due_on,total_cents,provider_bill_id,status")
      .eq("workspace_id", workspaceId).eq("origin", "open_finance").eq("status", "closed")
      .in("card_id", cardIds).gte("due_on", earliest).lte("due_on", latest);
    if (invoiceError) throw new Error(invoiceError.message);
    let updated = 0, unchanged = 0, skipped = 0;
    const errors: string[] = [];
    for (const invoice of invoices ?? []) {
      const accountId = cardById.get(invoice.card_id) as string | undefined;
      const profile = linked.find(item => item.account_id === accountId);
      if (!accountId || !profile || !invoice.closing_on || invoice.closing_on > today || !invoice.due_on || invoice.total_cents < 0) { skipped++; continue; }
      try {
        const { data: status, error } = await (supabase as any).rpc("apply_closed_card_invoice", {
          p_account_id: accountId, p_period: invoice.period, p_closed_at: invoice.closing_on,
          p_due_date: invoice.due_on, p_amount_cents: Number(invoice.total_cents),
          p_origin: "provider", p_provider_reference: invoice.provider_bill_id || invoice.id,
        });
        if (error) throw new Error(error.message);
        if (status === "updated") updated++; else if (status === "unchanged") unchanged++; else skipped++;
      } catch (error) { errors.push(error instanceof Error ? error.message : "Falha ao registrar fatura fechada."); }
    }
    return { updated, unchanged, skipped, errors, linkedCards: linked.length };
  });
/** Correspondências confirmadas (por ID técnico e competência) para abater dupla contagem. */
export const getConfirmedCardInvoiceLinks = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    const workspaceId = await getActiveWorkspaceId(context.supabase, context.userId);
    const db = context.supabase as any;
    const { data: profiles, error: profileError } = await db.from("finance_account_profiles")
      .select("account_id,annual_expense_id").eq("user_id", context.userId).not("annual_expense_id", "is", null);
    if (profileError) { if (isMissingCardProfileTable(profileError)) return []; throw new Error(profileError.message); }
    const linked = profiles ?? [];
    if (!linked.length) return [];
    const { data: cards, error: cardError } = await db.from("finance_cards").select("id,account_id")
      .eq("workspace_id", workspaceId).in("account_id", linked.map((item:any)=>item.account_id));
    if (cardError) throw new Error(cardError.message);
    const accountByCard = new Map((cards ?? []).map((card:any)=>[card.id,card.account_id]));
    const cardIds = (cards ?? []).map((card:any)=>card.id);
    if (!cardIds.length) return [];
    const today = new Date();
    const earliest = new Date(today.getTime() - 62*86400000).toISOString().slice(0,10);
    const latest = new Date(today.getTime() + 31*86400000).toISOString().slice(0,10);
    const { data, error } = await db.from("finance_card_invoices").select("card_id,period,total_cents,due_on")
      .eq("workspace_id", workspaceId).eq("origin","open_finance").eq("status","closed").in("card_id", cardIds).gte("due_on",earliest).lte("due_on",latest);
    if (error) throw new Error(error.message);
    const annualByAccount = new Map(linked.map((item:any)=>[item.account_id,item.annual_expense_id]));
    return (data ?? []).flatMap((invoice:any)=>{
      const accountId = accountByCard.get(invoice.card_id) as string | undefined;
      const annualExpenseId = accountId ? annualByAccount.get(accountId) as string | undefined : undefined;
      if (!accountId || !annualExpenseId || !/^[0-9]{4}-(0[1-9]|1[0-2])$/.test(invoice.period)) return [];
      return [{ card_id: accountId, liability_key: `annual:${annualExpenseId}:${Number(invoice.period.slice(5,7))}`, amount_cents: Number(invoice.total_cents) }];
    }) as Array<{card_id:string;liability_key:string;amount_cents:number}>;
  });
/**
 * Prévia não destrutiva: somente parcelas futuras informadas pelo Open Finance.
 * Não altera annual_expense_months, faturas fechadas ou pagamentos.
 */
export const previewFutureCardInstallments = createServerFn({method:"GET"})
  .middleware([requireSupabaseAuth])
  .inputValidator((input:unknown)=>z.object({
    year:z.number().int().min(2026).max(2100),
    throughYear:z.number().int().min(2026).max(2100).optional(),
  }).refine(v=>(v.throughYear??v.year)>=v.year,"Horizonte de projeção inválido.").parse(input))
  .handler(async({data,context})=>{
    const {supabase,userId}=context;
    const workspaceId=await getActiveWorkspaceId(supabase,userId);
    const {data:profiles,error}=await (supabase as any).from("finance_account_profiles")
      .select("account_id,annual_expense_id,display_name")
      .eq("user_id",userId).not("annual_expense_id","is",null);
    if(error)throw new Error(error.message);
    const ids=(profiles??[]).map((p:any)=>p.annual_expense_id);
    const {data:rows,error:rowsError}=await (supabase as any).from("annual_expenses")
      .select("id,creditor,expense_source,year,due_day,source_template_id")
      .eq("user_id",userId).in("id",ids.length?ids:["00000000-0000-0000-0000-000000000000"]);
    if(rowsError)throw new Error(rowsError.message);
    const byId=new Map((rows??[]).map((r:any)=>[r.id,r]));
    const forecasts:Array<{accountId:string;annualExpenseId:string;creditor:string;year:number;month:number;expected_cents:number;installments:number}>=[];
    const warnings:string[]=[];
    const linkedCards:Array<{accountId:string;annualExpenseId:string;templateId:string;creditor:string;dueDay:number|null}>=[];
    for(const profile of profiles??[]){
      const row:any=byId.get(profile.annual_expense_id);
      if(!row||row.expense_source!=="card")continue;
      linkedCards.push({accountId:profile.account_id,annualExpenseId:profile.annual_expense_id,templateId:row.source_template_id??row.id,creditor:row.creditor,dueDay:row.due_day??null});
      try{
        const txs=await fetchStoredCardInstallments(supabase as any,workspaceId,profile.account_id);
        const throughYear=data.throughYear??data.year;
        for(const item of projectCardInstallments(txs,data.year,throughYear).filter(x=>x.year>=data.year&&x.year<=throughYear))
          forecasts.push({accountId:profile.account_id,annualExpenseId:profile.annual_expense_id,creditor:row.creditor,year:item.year,month:item.month,
            expected_cents:item.expected_cents,installments:item.installments});
      }catch(e){warnings.push(`${row.creditor}: ${e instanceof Error?e.message:"falha ao consultar parcelas"}`);}
    }
    return {year:data.year,throughYear:data.throughYear??data.year,forecasts,linkedCards,warnings,
      note:"Previsão informativa de parcelas conhecidas, sujeita a revisão. Não substitui faturas fechadas nem lançamentos manuais."};
  });
