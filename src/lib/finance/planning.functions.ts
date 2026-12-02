import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { DEFAULT_PLANNING_CATEGORIES } from "./planning-engine";

type Ctx = { supabase: any; userId: string };
const period = z.string().regex(/^\d{4}-(0[1-9]|1[0-2])$/);
const uuid = z.string().uuid();
const cents = z.number().int().min(0).max(999999999999);
const range = z.object({ fromPeriod: period, toPeriod: period }).refine(v => v.toPeriod >= v.fromPeriod, "Período final anterior ao inicial.");

async function workspace(ctx: Ctx) {
  const { data, error } = await ctx.supabase.from("workspace_members").select("workspace_id")
    .eq("user_id", ctx.userId).eq("status", "active").order("created_at").limit(1);
  if (error || !data?.[0]?.workspace_id) throw new Error("Workspace ativo não encontrado.");
  return data[0].workspace_id as string;
}
function nextMonth(value: string) { const [year, month] = value.split("-").map(Number); return month === 12 ? String(year + 1) + "-01" : String(year) + "-" + String(month + 1).padStart(2, "0"); }
function check<T>(result: { data: T; error: { message: string } | null }, label: string): T {
  if (result.error) throw new Error(label + ": " + result.error.message);
  return result.data;
}

export const getPlanningWorkspace = createServerFn({ method: "POST" }).middleware([requireSupabaseAuth])
  .inputValidator((v: unknown) => range.parse(v))
  .handler(async ({ data, context }) => {
    const ctx = context as Ctx, workspaceId = await workspace(ctx), db = ctx.supabase;
    const [income, commitments, paidObligations, paidLoans, manualMovements, categories, subcategories, forecasts, benefits, benefitCategories, movements, creditUses, contracts, cardProjection, cards] = await Promise.all([
      db.from("finance_monthly_receivables").select("*").eq("workspace_id", workspaceId).gte("period", data.fromPeriod).lte("period", data.toPeriod).order("period"),
      db.from("finance_monthly_commitments").select("*").eq("workspace_id", workspaceId).gte("period", data.fromPeriod).lte("period", data.toPeriod).order("period"),
      db.from("finance_obligation_balances").select("id,due_on,paid_cents,balance_status").eq("workspace_id", workspaceId).gte("due_on", data.fromPeriod + "-01").lt("due_on", nextMonth(data.toPeriod) + "-01").gt("paid_cents", 0),
      db.from("finance_loan_installment_balances").select("id,due_on,direction,paid_principal_cents,paid_interest_cents,paid_fees_cents").eq("workspace_id", workspaceId).eq("direction", "borrowed").gte("due_on", data.fromPeriod + "-01").lt("due_on", nextMonth(data.toPeriod) + "-01"),
      db.from("finance_movements").select("id,movement_type,amount_cents,occurred_at,status,settled_at").eq("workspace_id", workspaceId).eq("source_module", "manual").in("movement_type", ["income","expense"]).gte("occurred_at", data.fromPeriod + "-01T03:00:00Z").lt("occurred_at", nextMonth(data.toPeriod) + "-01T03:00:00Z"),
      db.from("planning_categories").select("*").eq("workspace_id", workspaceId).is("archived_at", null).order("position").order("name"),
      db.from("planning_subcategories").select("*").eq("workspace_id", workspaceId).is("archived_at", null).order("position").order("name"),
      db.from("planning_forecasts").select("*").eq("workspace_id", workspaceId).gte("period", data.fromPeriod).lte("period", data.toPeriod).order("period").order("created_at"),
      db.from("planning_benefits").select("*").eq("workspace_id", workspaceId).order("name"),
      db.from("planning_benefit_categories").select("benefit_id,category_id").eq("workspace_id", workspaceId),
      db.from("planning_benefit_movements").select("*").eq("workspace_id", workspaceId).lte("period", data.toPeriod).order("period"),
      db.from("planning_credit_uses").select("*").eq("workspace_id", workspaceId).gte("period", data.fromPeriod).lte("period", data.toPeriod).order("period"),
      db.from("finance_sales_contracts").select("id,title,buyer_name,status").eq("workspace_id", workspaceId).order("created_at", { ascending: false }),
      db.from("finance_card_invoice_projection").select("*").eq("workspace_id", workspaceId).gte("period", data.fromPeriod).lte("period", data.toPeriod).order("period"),
      db.from("finance_cards").select("id,account_id,brand,credit_limit_cents,is_active").eq("workspace_id", workspaceId).eq("is_active", true),
    ]);
    for (const [r, label] of [[income,"receitas"],[commitments,"compromissos"],[paidObligations,"baixas de obrigações"],[paidLoans,"baixas de empréstimos"],[manualMovements,"lançamentos diretos"],[categories,"categorias"],[subcategories,"subcategorias"],[forecasts,"previsões"],[benefits,"benefícios"],[benefitCategories,"vínculos de benefícios"],[movements,"movimentos de benefícios"],[creditUses,"uso de crédito"],[contracts,"contratos"],[cardProjection,"projeção de cartões"],[cards,"cartões"]] as any[]) check(r,label);
    const localPeriod = (value: string) => new Date(new Date(value).getTime() - 3 * 60 * 60 * 1000).toISOString().slice(0,7);
    const incomeRows = [
      ...(income.data ?? []).map((r:any) => ({ sourceKey:"finance-receivable:"+r.period, period:r.period, expectedCents:Number(r.expected_cents??0), receivedCents:Number(r.received_cents??0), confidence:"confirmed" as const, incomeType:"variable" as const })),
      ...(manualMovements.data ?? []).filter((r:any)=>r.movement_type==="income").map((r:any)=>({sourceKey:"finance-manual-income:"+r.id,period:localPeriod(r.occurred_at),expectedCents:r.status==="planned"||r.status==="pending"?Number(r.amount_cents):0,receivedCents:r.status==="posted"||r.status==="settled"?Number(r.amount_cents):0,receivedPeriod:localPeriod(r.settled_at??r.occurred_at),confidence:"confirmed" as const,incomeType:"variable" as const})),
    ];
    const obligationRows = [
      ...(commitments.data ?? []).map((r:any) => ({ sourceKey:"finance-commitments:"+r.period, period:r.period, expectedCents:Number(r.total_commitments_cents??0), paidCents:null })),
      ...(paidObligations.data ?? []).map((r:any) => ({ sourceKey:"finance-obligation-paid:"+r.id, period:String(r.due_on).slice(0,7), expectedCents:0, paidCents:Number(r.paid_cents??0), paidPeriod:String(r.due_on).slice(0,7) })),
      ...(paidLoans.data ?? []).map((r:any) => ({ sourceKey:"finance-loan-paid:"+r.id, period:String(r.due_on).slice(0,7), expectedCents:0, paidCents:Number(r.paid_principal_cents??0)+Number(r.paid_interest_cents??0)+Number(r.paid_fees_cents??0), paidPeriod:String(r.due_on).slice(0,7) })),
      ...(manualMovements.data ?? []).filter((r:any)=>r.movement_type==="expense"&&(r.status==="planned"||r.status==="pending")).map((r:any)=>({sourceKey:"finance-manual-expense:"+r.id,period:localPeriod(r.occurred_at),expectedCents:Number(r.amount_cents),paidCents:null})),
      ...(manualMovements.data ?? []).filter((r:any)=>r.movement_type==="expense"&&(r.status==="posted"||r.status==="settled")).map((r:any)=>({sourceKey:"finance-manual-expense:"+r.id,period:localPeriod(r.occurred_at),expectedCents:0,paidCents:Number(r.amount_cents),paidPeriod:localPeriod(r.settled_at??r.occurred_at)})),
    ];
    const eligible = new Map<string,string[]>();
    for (const r of benefitCategories.data ?? []) eligible.set(r.benefit_id,[...(eligible.get(r.benefit_id)??[]),r.category_id]);
    const cardProfiles=(cards.data??[]).map((c:any)=>({account_id:c.account_id,display_name:c.brand??"Cartão",card_brand:c.brand}));
    const cardSnapshots=(cardProjection.data??[]).map((c:any)=>({account_id:(cards.data??[]).find((card:any)=>card.id===c.card_id)?.account_id,period:c.period,invoice_cents:Number(c.projected_cents??0),total_limit_cents:null,used_limit_cents:null,available_limit_cents:null,captured_at:c.period}));
    const cardLimits=(cards.data??[]).map((c:any)=>({account_id:c.account_id,limit_cents:Number(c.credit_limit_cents??0),used_cents:null}));
    return {
      range:{fromPeriod:data.fromPeriod,toPeriod:data.toPeriod}, incomes:incomeRows, obligations:obligationRows,
      categories:categories.data??[], subcategories:subcategories.data??[],
      forecasts:(forecasts.data??[]).map((r:any)=>({id:r.id,period:r.period,categoryId:r.category_id,subcategoryId:r.subcategory_id,plannedCents:Number(r.planned_cents),actualCents:r.actual_cents==null?null:Number(r.actual_cents),actualPeriod:r.actual_period,title:r.title,status:r.status,note:r.note})),
      benefits:(benefits.data??[]).map((r:any)=>({id:r.id,name:r.name,openingBalanceCents:Number(r.opening_balance_cents),eligibleCategoryIds:eligible.get(r.id)??[],validThrough:r.valid_through,benefitType:r.benefit_type,provider:r.provider,active:r.active})),
      benefitMovements:(movements.data??[]).map((r:any)=>({id:r.id,benefitId:r.benefit_id,period:r.period,actualPeriod:r.actual_period,kind:r.movement_type,plannedCents:Number(r.planned_cents),actualCents:r.actual_cents==null?null:Number(r.actual_cents),categoryId:r.category_id,note:r.note})),
      creditUses:(creditUses.data??[]).map((r:any)=>({id:r.id,period:r.period,amountCents:Number(r.amount_cents),source:r.source,purpose:r.purpose,note:r.note})),
      cardSnapshots, cardLimits, cardProfiles, annualCardLinks:[],
      contracts:(contracts.data??[]).map((r:any)=>({id:r.id,name:r.title,description:r.buyer_name,archivedAt:r.status==="cancelled"?new Date().toISOString():null})),
    };
  });

export const seedPlanningCategories = createServerFn({method:"POST"}).middleware([requireSupabaseAuth]).handler(async ({context})=>{
  const ctx=context as Ctx, workspaceId=await workspace(ctx), db=ctx.supabase;
  const existing=check(await db.from("planning_categories").select("id,name").eq("workspace_id",workspaceId).is("archived_at",null),"categorias");
  const byName=new Map((existing??[]).map((r:any)=>[r.name.toLocaleLowerCase("pt-BR"),r.id])); let created=0;
  for (const [position,item] of DEFAULT_PLANNING_CATEGORIES.entries()) {
    let categoryId=byName.get(item.name.toLocaleLowerCase("pt-BR")) as string|undefined;
    if(!categoryId){const row=check(await db.from("planning_categories").insert({workspace_id:workspaceId,created_by:ctx.userId,name:item.name,position}).select("id").single(),"criação de categoria");categoryId=row.id;created++;}
    const subs=check(await db.from("planning_subcategories").select("name").eq("workspace_id",workspaceId).eq("category_id",categoryId).is("archived_at",null),"subcategorias");
    const names=new Set((subs??[]).map((r:any)=>r.name.toLocaleLowerCase("pt-BR")));
    const missing=item.subcategories.filter(n=>!names.has(n.toLocaleLowerCase("pt-BR")));
    if(missing.length) check(await db.from("planning_subcategories").insert(missing.map((name,index)=>({workspace_id:workspaceId,created_by:ctx.userId,category_id:categoryId,name,position:index}))),"criação de subcategorias");
  }
  return {created};
});

export const savePlanningCategory=createServerFn({method:"POST"}).middleware([requireSupabaseAuth])
.inputValidator((v:unknown)=>z.object({id:uuid.optional(),name:z.string().trim().min(1).max(100),position:z.number().int().min(0).max(10000).default(0)}).parse(v))
.handler(async({data,context})=>{const c=context as Ctx,w=await workspace(c),q=data.id?c.supabase.from("planning_categories").update({name:data.name,position:data.position}).eq("workspace_id",w).eq("id",data.id):c.supabase.from("planning_categories").insert({workspace_id:w,created_by:c.userId,name:data.name,position:data.position});const r=check(await q.select("id").single(),"salvar categoria");return{id:r.id};});

export const savePlanningSubcategory=createServerFn({method:"POST"}).middleware([requireSupabaseAuth])
.inputValidator((v:unknown)=>z.object({id:uuid.optional(),categoryId:uuid,name:z.string().trim().min(1).max(100),position:z.number().int().min(0).max(10000).default(0)}).parse(v))
.handler(async({data,context})=>{const c=context as Ctx,w=await workspace(c);check(await c.supabase.from("planning_categories").select("id").eq("workspace_id",w).eq("id",data.categoryId).is("archived_at",null).single(),"categoria");const q=data.id?c.supabase.from("planning_subcategories").update({category_id:data.categoryId,name:data.name,position:data.position}).eq("workspace_id",w).eq("id",data.id):c.supabase.from("planning_subcategories").insert({workspace_id:w,created_by:c.userId,category_id:data.categoryId,name:data.name,position:data.position});const r=check(await q.select("id").single(),"salvar subcategoria");return{id:r.id};});

export const savePlanningForecast=createServerFn({method:"POST"}).middleware([requireSupabaseAuth])
.inputValidator((v:unknown)=>z.object({id:uuid.optional(),categoryId:uuid,subcategoryId:uuid.nullable().optional(),period,title:z.string().trim().min(1).max(160),plannedCents:cents,actualCents:cents.nullable().optional(),actualPeriod:period.nullable().optional(),status:z.enum(["estimated","confirmed","changed","cancelled","realized"]).default("estimated"),note:z.string().max(2000).default("")}).parse(v))
.handler(async({data,context})=>{const c=context as Ctx,w=await workspace(c);check(await c.supabase.from("planning_categories").select("id").eq("workspace_id",w).eq("id",data.categoryId).is("archived_at",null).single(),"categoria");if(data.subcategoryId)check(await c.supabase.from("planning_subcategories").select("id").eq("workspace_id",w).eq("id",data.subcategoryId).eq("category_id",data.categoryId).is("archived_at",null).single(),"subcategoria");const payload={workspace_id:w,created_by:c.userId,category_id:data.categoryId,subcategory_id:data.subcategoryId??null,period:data.period,title:data.title,planned_cents:data.plannedCents,actual_cents:data.actualCents??null,actual_period:data.actualPeriod??null,status:data.status,note:data.note,updated_at:new Date().toISOString()};const q=data.id?c.supabase.from("planning_forecasts").update(payload).eq("workspace_id",w).eq("id",data.id):c.supabase.from("planning_forecasts").insert(payload);const r=check(await q.select("id").single(),"salvar previsão");return{id:r.id};});

export const savePlanningForecastBatch=createServerFn({method:"POST"}).middleware([requireSupabaseAuth])
.inputValidator((v:unknown)=>z.object({categoryId:uuid,subcategoryId:uuid.nullable().optional(),title:z.string().trim().min(1).max(160),entries:z.array(z.object({period,plannedCents:cents})).min(1).max(12)}).parse(v))
.handler(async({data,context})=>{const c=context as Ctx,w=await workspace(c);if(new Set(data.entries.map(e=>e.period)).size!==data.entries.length)throw new Error("Competências repetidas.");check(await c.supabase.from("planning_categories").select("id").eq("workspace_id",w).eq("id",data.categoryId).is("archived_at",null).single(),"categoria");const rows=data.entries.map(e=>({workspace_id:w,created_by:c.userId,category_id:data.categoryId,subcategory_id:data.subcategoryId??null,period:e.period,title:data.title,planned_cents:e.plannedCents,status:"estimated",note:""}));const r=check(await c.supabase.from("planning_forecasts").insert(rows).select("id"),"distribuir previsão");return{created:r?.length??0};});

export const savePlanningBenefit=createServerFn({method:"POST"}).middleware([requireSupabaseAuth])
.inputValidator((v:unknown)=>z.object({id:uuid.optional(),name:z.string().trim().min(1).max(120),benefitType:z.enum(["food","gas","transport","social","health","other"]).default("other"),provider:z.string().max(160).default(""),openingBalanceCents:cents,validThrough:period.nullable().optional(),active:z.boolean().default(true),eligibleCategoryIds:z.array(uuid).max(100).default([])}).parse(v))
.handler(async({data,context})=>{const c=context as Ctx,w=await workspace(c);if(data.eligibleCategoryIds.length){const rows=check(await c.supabase.from("planning_categories").select("id").eq("workspace_id",w).in("id",data.eligibleCategoryIds),"categorias do benefício");if(rows.length!==new Set(data.eligibleCategoryIds).size)throw new Error("Categoria inválida.");}const payload={workspace_id:w,name:data.name,benefit_type:data.benefitType,provider:data.provider,opening_balance_cents:data.openingBalanceCents,valid_through:data.validThrough??null,active:data.active};const q=data.id?c.supabase.from("planning_benefits").update(payload).eq("workspace_id",w).eq("id",data.id):c.supabase.from("planning_benefits").insert({...payload,created_by:c.userId});const b=check(await q.select("id").single(),"salvar benefício");check(await c.supabase.from("planning_benefit_categories").delete().eq("workspace_id",w).eq("benefit_id",b.id),"atualizar categorias do benefício");if(data.eligibleCategoryIds.length)check(await c.supabase.from("planning_benefit_categories").insert(data.eligibleCategoryIds.map(category_id=>({workspace_id:w,benefit_id:b.id,category_id}))),"vincular categorias");return{id:b.id};});

export const savePlanningBenefitMovement=createServerFn({method:"POST"}).middleware([requireSupabaseAuth])
.inputValidator((v:unknown)=>z.object({id:uuid.optional(),benefitId:uuid,period,actualPeriod:period.nullable().optional(),kind:z.enum(["credit","use","expiry"]),categoryId:uuid.nullable().optional(),plannedCents:cents,actualCents:cents.nullable().optional(),note:z.string().max(2000).default("")}).parse(v))
.handler(async({data,context})=>{const c=context as Ctx,w=await workspace(c);check(await c.supabase.from("planning_benefits").select("id").eq("workspace_id",w).eq("id",data.benefitId).single(),"benefício");if(data.kind==="use"&&!data.categoryId)throw new Error("Informe a categoria atendida.");if(data.categoryId)check(await c.supabase.from("planning_categories").select("id").eq("workspace_id",w).eq("id",data.categoryId).single(),"categoria");const payload={workspace_id:w,created_by:c.userId,benefit_id:data.benefitId,period:data.period,actual_period:data.actualPeriod??null,movement_type:data.kind,category_id:data.categoryId??null,planned_cents:data.plannedCents,actual_cents:data.actualCents??null,note:data.note};const q=data.id?c.supabase.from("planning_benefit_movements").update(payload).eq("workspace_id",w).eq("id",data.id):c.supabase.from("planning_benefit_movements").insert(payload);const r=check(await q.select("id").single(),"salvar movimento");return{id:r.id};});

export const savePlanningCreditUse=createServerFn({method:"POST"}).middleware([requireSupabaseAuth])
.inputValidator((v:unknown)=>z.object({id:uuid.optional(),period,amountCents:z.number().int().positive().max(999999999999),source:z.enum(["credit-card","loan","overdraft","other"]),purpose:z.enum(["cover-month","planned-purchase","other"]),note:z.string().max(2000).default("")}).parse(v))
.handler(async({data,context})=>{const c=context as Ctx,w=await workspace(c),payload={workspace_id:w,created_by:c.userId,period:data.period,amount_cents:data.amountCents,source:data.source,purpose:data.purpose,note:data.note};const q=data.id?c.supabase.from("planning_credit_uses").update(payload).eq("workspace_id",w).eq("id",data.id):c.supabase.from("planning_credit_uses").insert(payload);const r=check(await q.select("id").single(),"registrar uso de crédito");return{id:r.id};});

export const archivePlanningCategory=createServerFn({method:"POST"}).middleware([requireSupabaseAuth])
.inputValidator((v:unknown)=>z.object({id:uuid}).parse(v))
.handler(async({data,context})=>{const c=context as Ctx,w=await workspace(c),stamp=new Date().toISOString();const r=check(await c.supabase.from("planning_categories").update({archived_at:stamp}).eq("workspace_id",w).eq("id",data.id).is("archived_at",null).select("id").single(),"arquivar categoria");check(await c.supabase.from("planning_subcategories").update({archived_at:stamp}).eq("workspace_id",w).eq("category_id",data.id).is("archived_at",null),"arquivar subcategorias");return{id:r.id};});

export const archivePlanningSubcategory=createServerFn({method:"POST"}).middleware([requireSupabaseAuth])
.inputValidator((v:unknown)=>z.object({id:uuid}).parse(v))
.handler(async({data,context})=>{const c=context as Ctx,w=await workspace(c);const r=check(await c.supabase.from("planning_subcategories").update({archived_at:new Date().toISOString()}).eq("workspace_id",w).eq("id",data.id).is("archived_at",null).select("id").single(),"arquivar subcategoria");return{id:r.id};});
