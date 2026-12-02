/* eslint-disable @typescript-eslint/no-explicit-any -- Supabase generated Database types will be regenerated after schema integration. */
import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { resolveContractWorkspaceId } from "@/lib/contracts/domain";

const uuid=z.string().uuid();
const date=z.string().regex(/^\d{4}-\d{2}-\d{2}$/).refine(v=>Number.isFinite(Date.parse(v))&&new Date(v+"T00:00:00.000Z").toISOString().slice(0,10)===v).nullable();
async function workspaceContext(context:{supabase:unknown;userId:string},requestedWorkspaceId?:string) {
  const db=context.supabase as any;
  const {data,error}=await db.from("workspace_members").select("workspace_id").eq("user_id",context.userId).eq("status","active");
  if(error) throw new Error(error.message);
  const memberships=(data??[]) as Array<{workspace_id:string}>;
  const workspaceId=resolveContractWorkspaceId(memberships.map(m=>m.workspace_id),requestedWorkspaceId);
  return {db,workspaceId,userId:context.userId};
}
export const getContractWorkspaces=createServerFn({method:"POST"}).middleware([requireSupabaseAuth])
  .handler(async({context})=>{
    const db=context.supabase as any;
    const {data:memberships,error}=await db.from("workspace_members").select("workspace_id").eq("user_id",context.userId).eq("status","active");
    if(error) throw new Error(error.message);
    const ids=[...new Set((memberships??[]).map((m:{workspace_id:string})=>m.workspace_id))];
    if(!ids.length) return [];
    const {data:workspaces,error:workspaceError}=await db.from("workspaces").select("id,name").in("id",ids).order("name");
    if(workspaceError) throw new Error(workspaceError.message);
    return workspaces??[];
  });
export const getContracts=createServerFn({method:"POST"}).middleware([requireSupabaseAuth])
  .inputValidator((v:unknown)=>z.object({workspace_id:uuid,status:z.string().optional(),search:z.string().max(120).optional()}).parse(v))
  .handler(async({data,context})=>{
    const {db,workspaceId}=await workspaceContext(context,data.workspace_id);
    let query=db.from("contracts").select("*,contract_parties(id,party_role,display_name),contract_obligations(id,title,due_on,status),contract_documents(id,original_name,document_type,created_at),contract_amendments(id,amendment_number,title,effective_on),contract_events(id,event_type,event_on,summary)").eq("workspace_id",workspaceId).order("created_at",{ascending:false});
    if(data.status && data.status!=="all") query=query.eq("status",data.status);
    if(data.search?.trim()) { const term=data.search.trim().replace(/[%,()]/g,""); query=query.or(`code.ilike.%${term}%,title.ilike.%${term}%`); }
    const {data:rows,error}=await query;
    if(error) throw new Error(error.message);
    return rows??[];
  });
const contractFields=z.object({
  code:z.string().trim().min(1).max(40),title:z.string().trim().min(1).max(200),
  contract_type:z.enum(["service","supply","lease","employment","partnership","sale","loan","confidentiality","other"]),
  status:z.enum(["draft","review","pending_signature","active","suspended","fulfilled","terminated","expired","archived"]),
  object_description:z.string().max(10000).default(""),summary:z.string().max(5000).default(""),
  total_value_cents:z.number().int().nonnegative().max(9_999_999_999_999).nullable(),
  signed_on:date,starts_on:date,ends_on:date,auto_renew:z.boolean(),renewal_period_months:z.number().int().min(1).max(120).nullable(),
  notice_days:z.number().int().min(0).max(3650),terminated_on:date,termination_reason:z.string().max(3000).default("")
});
const validateContractFields=(v:{starts_on:string|null;ends_on:string|null;status:string;signed_on:string|null;terminated_on:string|null;termination_reason:string;auto_renew:boolean;renewal_period_months:number|null},ctx:z.RefinementCtx)=>{
  if(v.starts_on&&v.ends_on&&v.ends_on<v.starts_on) ctx.addIssue({code:"custom",path:["ends_on"],message:"A data final não pode anteceder o início."});
  if(v.status==="active"&&!v.signed_on) ctx.addIssue({code:"custom",path:["signed_on"],message:"Contrato ativo exige data de assinatura."});
  if(v.status==="terminated"&&(!v.terminated_on||!v.termination_reason.trim())) ctx.addIssue({code:"custom",path:["terminated_on"],message:"Rescisão exige data e motivo."});
  if(v.auto_renew&&!v.renewal_period_months) ctx.addIssue({code:"custom",path:["renewal_period_months"],message:"Informe o período de renovação."});
};
const contractSchema=z.object({workspace_id:uuid}).merge(contractFields.extend({status:z.enum(["draft","review","pending_signature","active"])})).superRefine(validateContractFields);
const contractUpdateSchema=z.object({workspace_id:uuid,id:uuid}).merge(contractFields).superRefine(validateContractFields);
export const saveContract=createServerFn({method:"POST"}).middleware([requireSupabaseAuth])
  .inputValidator((v:unknown)=>contractSchema.parse(v))
  .handler(async({data,context})=>{
    const {db,workspaceId,userId}=await workspaceContext(context,data.workspace_id);
    const payload={...data,workspace_id:workspaceId,created_by:userId,updated_by:userId,responsible_user_id:userId};
    const {data:contract,error}=await db.from("contracts").insert(payload).select("*").single();
    if(error) throw new Error(error.message);
    return contract;
  });


const partySchema=z.object({workspace_id:uuid,contract_id:uuid,
  contact_id:uuid.nullable().optional(),
  party_role:z.enum(["contracting_party","contracted_party","witness","guarantor","intervenor","other"]),
  display_name:z.string().trim().min(1).max(200).optional(),
  legal_name:z.string().max(200).optional(),
  tax_id:z.string().max(40).optional(),
  email:z.string().max(254).optional(),
  phone:z.string().max(40).optional(),
  notes:z.string().max(2000).optional(),
});
export const addContractParty=createServerFn({method:"POST"}).middleware([requireSupabaseAuth])
  .inputValidator((v:unknown)=>partySchema.parse(v))
  .handler(async({data,context})=>{
    const {db,workspaceId,userId}=await workspaceContext(context,data.workspace_id);
    const {data:contract,error:contractError}=await db.from("contracts").select("id").eq("workspace_id",workspaceId).eq("id",data.contract_id).single();
    if(contractError||!contract) throw new Error("Contrato não encontrado neste workspace.");
    let snapshot={display_name:data.display_name??"",legal_name:data.legal_name??"",tax_id:data.tax_id??"",email:data.email??"",phone:data.phone??"",address_snapshot:{}};
    if(data.contact_id){
      const {data:contact,error}=await db.from("contacts").select("id,name,company_name,legal_name,tax_id,email,phone").eq("workspace_id",workspaceId).eq("id",data.contact_id).is("archived_at",null).single();
      if(error||!contact) throw new Error("Contato não encontrado neste workspace.");
      snapshot={display_name:contact.company_name||contact.name,legal_name:contact.legal_name||"",tax_id:contact.tax_id||"",email:contact.email||"",phone:contact.phone||"",address_snapshot:{}};
    }
    if(!snapshot.display_name.trim()) throw new Error("Informe o nome da parte ou selecione um contato.");
    const {data:party,error}=await db.from("contract_parties").insert({
      workspace_id:workspaceId,contract_id:data.contract_id,contact_id:data.contact_id??null,party_role:data.party_role,
      ...snapshot,notes:data.notes??"",created_by:userId,
    }).select("*").single();
    if(error) throw new Error(error.message);
    return party;
  });

const obligationSchema=z.object({workspace_id:uuid,contract_id:uuid,title:z.string().trim().min(1).max(200),description:z.string().max(5000).default(""),
  due_on:z.string().regex(/^\d{4}-\d{2}-\d{2}$/).refine(v=>Number.isFinite(Date.parse(v))&&new Date(v+"T00:00:00.000Z").toISOString().slice(0,10)===v),status:z.enum(["pending","in_progress","completed","waived"]).default("pending"),
  responsible_user_id:uuid.nullable().optional(),reminder_days:z.array(z.number().int().min(1).max(3650)).max(20).default([30,15,7,3,1]),
});
export const saveContractObligation=createServerFn({method:"POST"}).middleware([requireSupabaseAuth])
  .inputValidator((v:unknown)=>obligationSchema.parse(v))
  .handler(async({data,context})=>{
    const {db,workspaceId,userId}=await workspaceContext(context,data.workspace_id);
    const {data:contract,error:contractError}=await db.from("contracts").select("id").eq("workspace_id",workspaceId).eq("id",data.contract_id).single();
    if(contractError||!contract) throw new Error("Contrato não encontrado neste workspace.");
    const completed=data.status==="completed";
    const responsibleUserId=data.responsible_user_id??userId;
    const {data:member,error:memberError}=await db.from("workspace_members").select("id")
      .eq("workspace_id",workspaceId).eq("user_id",responsibleUserId).eq("status","active").maybeSingle();
    if(memberError||!member)throw new Error("O responsável precisa ser membro ativo deste workspace.");
    const {data:obligation,error}=await db.from("contract_obligations").insert({
      ...data,workspace_id:workspaceId,created_by:userId,updated_by:userId,
      responsible_user_id:responsibleUserId,
      completed_at:completed?new Date().toISOString():null,completed_by:completed?userId:null,
    }).select("*").single();
    if(error) throw new Error(error.message);
    return obligation;
  });


const amendmentSchema=z.object({workspace_id:uuid,contract_id:uuid,title:z.string().trim().min(1).max(200),description:z.string().trim().min(1).max(10000),
  effective_on:z.string().regex(/^\d{4}-\d{2}-\d{2}$/).refine(v=>Number.isFinite(Date.parse(v))&&new Date(v+"T00:00:00.000Z").toISOString().slice(0,10)===v),value_delta_cents:z.number().int().nullable().optional(),
  terms_snapshot:z.record(z.string(),z.unknown()).default({}),
});
export const addContractAmendment=createServerFn({method:"POST"}).middleware([requireSupabaseAuth])
  .inputValidator((v:unknown)=>amendmentSchema.parse(v))
  .handler(async({data,context})=>{
    const {db,workspaceId}=await workspaceContext(context,data.workspace_id);
    const {data:result,error}=await db.rpc("add_contract_amendment",{
      p_workspace_id:workspaceId,p_contract_id:data.contract_id,p_title:data.title,p_description:data.description,
      p_effective_on:data.effective_on,p_value_delta_cents:data.value_delta_cents??null,p_terms_snapshot:data.terms_snapshot,
    });
    if(error) throw new Error(error.message);
    return result?.[0]??null;
  });

const documentMime=z.enum(["application/pdf","image/jpeg","image/png","image/webp"]);
export const createContractDocumentUpload=createServerFn({method:"POST"}).middleware([requireSupabaseAuth])
  .inputValidator((v:unknown)=>z.object({
    workspace_id:uuid,contract_id:uuid,amendment_id:uuid.nullable().optional(),original_name:z.string().trim().min(1).max(180),mime_type:documentMime,
    size_bytes:z.number().int().min(1).max(20*1024*1024),document_type:z.enum(["draft","signed_contract","amendment","identity","evidence","termination","other"]),
  }).parse(v))
  .handler(async({data,context})=>{
    const {db,workspaceId,userId}=await workspaceContext(context,data.workspace_id);
    const {data:contract,error:contractError}=await db.from("contracts").select("id").eq("workspace_id",workspaceId).eq("id",data.contract_id).single();
    if(contractError||!contract) throw new Error("Contrato não encontrado neste workspace.");
    if(data.amendment_id){const {data:amendment,error}=await db.from("contract_amendments").select("id").eq("workspace_id",workspaceId).eq("contract_id",data.contract_id).eq("id",data.amendment_id).single();if(error||!amendment)throw new Error("Aditivo não encontrado neste contrato.");}
    const safeName=data.original_name.normalize("NFKD").replace(/[^a-zA-Z0-9._-]/g,"_").slice(-120)||"document";
    const path=workspaceId+"/"+userId+"/"+data.contract_id+"/"+crypto.randomUUID()+"-"+safeName;
    const {data:upload,error}=await db.storage.from("contract-documents").createSignedUploadUrl(path,{upsert:false});
    if(error||!upload) throw new Error(error?.message??"Não foi possível preparar o envio.");
    return {path,token:upload.token,signedUrl:upload.signedUrl,original_name:data.original_name,mime_type:data.mime_type,size_bytes:data.size_bytes,document_type:data.document_type,amendment_id:data.amendment_id??null};
  });

export const registerContractDocument=createServerFn({method:"POST"}).middleware([requireSupabaseAuth])
  .inputValidator((v:unknown)=>z.object({
    workspace_id:uuid,contract_id:uuid,amendment_id:uuid.nullable().optional(),storage_path:z.string().min(1).max(500),original_name:z.string().min(1).max(180),
    mime_type:documentMime,size_bytes:z.number().int().min(1).max(20*1024*1024),
    document_type:z.enum(["draft","signed_contract","amendment","identity","evidence","termination","other"]),
  }).parse(v))
  .handler(async({data,context})=>{
    const {db,workspaceId,userId}=await workspaceContext(context,data.workspace_id);
    const prefix=workspaceId+"/"+userId+"/"+data.contract_id+"/";
    if(!data.storage_path.startsWith(prefix)) throw new Error("Caminho de documento inválido.");
    const {data:contract,error:contractError}=await db.from("contracts").select("id").eq("workspace_id",workspaceId).eq("id",data.contract_id).single();
    if(contractError||!contract) throw new Error("Contrato não encontrado neste workspace.");
    if(data.amendment_id){const {data:amendment,error}=await db.from("contract_amendments").select("id").eq("workspace_id",workspaceId).eq("contract_id",data.contract_id).eq("id",data.amendment_id).single();if(error||!amendment)throw new Error("Aditivo não encontrado neste contrato.");}
    const folder=prefix.slice(0,-1), filename=data.storage_path.slice(prefix.length);
    const {data:objects,error:storageError}=await db.storage.from("contract-documents").list(folder,{search:filename,limit:10});
    const stored=objects?.find((item:{name:string})=>item.name===filename) as {name:string;metadata?:Record<string,unknown>}|undefined;
    if(storageError||!stored) throw new Error("O arquivo não foi localizado no Storage.");
    const actualSize=Number(stored.metadata?.size);
    const actualMime=String(stored.metadata?.mimetype??"");
    if(!Number.isFinite(actualSize)||actualSize!==data.size_bytes||actualMime!==data.mime_type) {
      throw new Error("Os metadados verificados no Storage não correspondem ao envio informado.");
    }
    const {data:document,error}=await db.from("contract_documents").insert({
      workspace_id:workspaceId,contract_id:data.contract_id,amendment_id:data.amendment_id??null,storage_path:data.storage_path,
      original_name:data.original_name,mime_type:data.mime_type,size_bytes:data.size_bytes,
      document_type:data.document_type,created_by:userId,
    }).select("*").single();
    if(error) throw new Error(error.message);
    return document;
  });

export const getContractDocumentUrl=createServerFn({method:"POST"}).middleware([requireSupabaseAuth])
  .inputValidator((v:unknown)=>z.object({workspace_id:uuid,document_id:uuid}).parse(v))
  .handler(async({data,context})=>{
    const {db,workspaceId}=await workspaceContext(context,data.workspace_id);
    const {data:document,error}=await db.from("contract_documents").select("storage_path").eq("workspace_id",workspaceId).eq("id",data.document_id).single();
    if(error||!document) throw new Error("Documento não encontrado neste workspace.");
    const {data:signed,error:signedError}=await db.storage.from("contract-documents").createSignedUrl(document.storage_path,60);
    if(signedError||!signed) throw new Error("Não foi possível gerar o link temporário.");
    return {url:signed.signedUrl,expires_in:60};
  });


export const updateContractObligation=createServerFn({method:"POST"}).middleware([requireSupabaseAuth])
  .inputValidator((v:unknown)=>z.object({workspace_id:uuid,id:uuid,status:z.enum(["pending","in_progress","completed","waived"])}).parse(v))
  .handler(async({data,context})=>{
    const {db,workspaceId,userId}=await workspaceContext(context,data.workspace_id);
    const {data:current,error:readError}=await db.from("contract_obligations").select("id,contract_id,title,status").eq("workspace_id",workspaceId).eq("id",data.id).single();
    if(readError||!current) throw new Error("Obrigação não encontrada neste workspace.");
    const completed=data.status==="completed";
    const {data:updated,error}=await db.from("contract_obligations").update({
      status:data.status,completed_at:completed?new Date().toISOString():null,completed_by:completed?userId:null,updated_by:userId,
    }).eq("workspace_id",workspaceId).eq("id",data.id).select("*").single();
    if(error) throw new Error(error.message);
    return updated;
  });


export const getContractContacts=createServerFn({method:"POST"}).middleware([requireSupabaseAuth])
  .inputValidator((v:unknown)=>z.object({workspace_id:uuid}).parse(v))
  .handler(async({data,context})=>{
    const {db,workspaceId}=await workspaceContext(context,data.workspace_id);
    const {data:contacts,error}=await db.from("contacts").select("id,name,company_name,legal_name,tax_id,email,phone")
      .eq("workspace_id",workspaceId).is("archived_at",null).order("name");
    if(error) throw new Error("Não foi possível carregar o Cadastro Central.");
    return contacts??[];
  });


export const updateContractStatus=createServerFn({method:"POST"}).middleware([requireSupabaseAuth])
  .inputValidator((v:unknown)=>z.object({
    workspace_id:uuid,id:uuid,status:z.enum(["draft","review","pending_signature","active","suspended","fulfilled","terminated","expired","archived"]),
    terminated_on:z.string().regex(/^\d{4}-\d{2}-\d{2}$/).refine(v=>Number.isFinite(Date.parse(v))&&new Date(v+"T00:00:00.000Z").toISOString().slice(0,10)===v).nullable().optional(),
    termination_reason:z.string().max(3000).optional(),
  }).superRefine((v,ctx)=>{
    if(v.status==="terminated"&&(!v.terminated_on||!v.termination_reason?.trim()))ctx.addIssue({code:"custom",path:["termination_reason"],message:"Rescisão exige data e motivo."});
  }).parse(v))
  .handler(async({data,context})=>{
    const {db,workspaceId,userId}=await workspaceContext(context,data.workspace_id);
    const {data:current,error:readError}=await db.from("contracts").select("id,signed_on").eq("workspace_id",workspaceId).eq("id",data.id).single();
    if(readError||!current)throw new Error("Contrato não encontrado neste workspace.");
    if(data.status==="active"&&!current.signed_on)throw new Error("Contrato ativo exige data de assinatura.");
    const {data:updated,error}=await db.from("contracts").update({
      status:data.status,terminated_on:data.status==="terminated"?data.terminated_on:null,
      termination_reason:data.status==="terminated"?data.termination_reason??"": "",
      archived_at:data.status==="archived"?new Date().toISOString():null,updated_by:userId,
    }).eq("workspace_id",workspaceId).eq("id",data.id).select("*").single();
    if(error)throw new Error(error.message);
    return updated;
  });


export const updateContract=createServerFn({method:"POST"}).middleware([requireSupabaseAuth])
  .inputValidator((v:unknown)=>contractUpdateSchema.parse(v))
  .handler(async({data,context})=>{
    const {db,workspaceId,userId}=await workspaceContext(context,data.workspace_id);
    const {id,...fields}=data;
    const {data:current,error:readError}=await db.from("contracts").select("id").eq("workspace_id",workspaceId).eq("id",id).single();
    if(readError||!current) throw new Error("Contrato não encontrado neste workspace.");
    const {data:updated,error}=await db.from("contracts").update({
      ...fields,updated_by:userId,
      archived_at:fields.status==="archived"?new Date().toISOString():null,
      terminated_on:fields.status==="terminated"?fields.terminated_on:null,
      termination_reason:fields.status==="terminated"?fields.termination_reason:"",
    }).eq("workspace_id",workspaceId).eq("id",id).select("*").single();
    if(error) throw new Error(error.message);
    return updated;
  });
