/* eslint-disable @typescript-eslint/no-explicit-any -- Supabase generated Database types will be regenerated after schema integration. */
import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";

const uuid=z.string().uuid();
const date=z.string().regex(/^\\d{4}-\\d{2}-\\d{2}$/).nullable();
async function workspaceContext(context:{supabase:unknown;userId:string}) {
  const db=context.supabase as any;
  const {data,error}=await db.from("workspace_members").select("workspace_id").eq("user_id",context.userId).eq("status","active").limit(2);
  if(error) throw new Error(error.message);
  if(!data?.length) throw new Error("Nenhum workspace ativo encontrado.");
  if(data.length!==1) throw new Error("Selecione um workspace: este usuário possui múltiplos workspaces ativos.");
  return {db,workspaceId:data[0].workspace_id as string,userId:context.userId};
}
export const getContracts=createServerFn({method:"POST"}).middleware([requireSupabaseAuth])
  .inputValidator((v:unknown)=>z.object({status:z.string().optional(),search:z.string().max(120).optional()}).parse(v))
  .handler(async({data,context})=>{
    const {db,workspaceId}=await workspaceContext(context);
    let query=db.from("contracts").select("*,contract_parties(id,party_role,display_name),contract_obligations(id,title,due_on,status)").eq("workspace_id",workspaceId).order("created_at",{ascending:false});
    if(data.status && data.status!=="all") query=query.eq("status",data.status);
    if(data.search?.trim()) { const term=data.search.trim().replace(/[%,()]/g,""); query=query.or(`code.ilike.%${term}%,title.ilike.%${term}%`); }
    const {data:rows,error}=await query;
    if(error) throw new Error(error.message);
    return rows??[];
  });
const contractSchema=z.object({
  code:z.string().trim().min(1).max(40),title:z.string().trim().min(1).max(200),
  contract_type:z.enum(["service","supply","lease","employment","partnership","sale","loan","confidentiality","other"]),
  status:z.enum(["draft","review","pending_signature","active","suspended","fulfilled","terminated","expired","archived"]),
  object_description:z.string().max(10000).default(""),summary:z.string().max(5000).default(""),
  total_value_cents:z.number().int().nonnegative().max(9_999_999_999_999).nullable(),
  signed_on:date,starts_on:date,ends_on:date,auto_renew:z.boolean(),renewal_period_months:z.number().int().min(1).max(120).nullable(),
  notice_days:z.number().int().min(0).max(3650),terminated_on:date,termination_reason:z.string().max(3000).default("")
}).superRefine((v,ctx)=>{
  if(v.starts_on&&v.ends_on&&v.ends_on<v.starts_on) ctx.addIssue({code:"custom",path:["ends_on"],message:"A data final não pode anteceder o início."});
  if(v.status==="active"&&!v.signed_on) ctx.addIssue({code:"custom",path:["signed_on"],message:"Contrato ativo exige data de assinatura."});
  if(v.status==="terminated"&&(!v.terminated_on||!v.termination_reason.trim())) ctx.addIssue({code:"custom",path:["terminated_on"],message:"Rescisão exige data e motivo."});
  if(v.auto_renew&&!v.renewal_period_months) ctx.addIssue({code:"custom",path:["renewal_period_months"],message:"Informe o período de renovação."});
});
export const saveContract=createServerFn({method:"POST"}).middleware([requireSupabaseAuth])
  .inputValidator((v:unknown)=>contractSchema.parse(v))
  .handler(async({data,context})=>{
    const {db,workspaceId,userId}=await workspaceContext(context);
    const payload={...data,workspace_id:workspaceId,created_by:userId,updated_by:userId,responsible_user_id:userId};
    const {data:contract,error}=await db.from("contracts").insert(payload).select("*").single();
    if(error) throw new Error(error.message);
    const event=await db.from("contract_events").insert({workspace_id:workspaceId,contract_id:contract.id,event_type:"created",summary:"Contrato cadastrado",created_by:userId});
    if(event.error) throw new Error(event.error.message);
    return contract;
  });
