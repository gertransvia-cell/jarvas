import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { getActiveWorkspaceId } from "@/lib/workspace-context";
import type { PersonalRecord } from "./agenda-personal";

const date = z.string().regex(/^\d{4}-\d{2}-\d{2}$/).refine(v => Number.isFinite(Date.parse(v)) && new Date(v).toISOString().slice(0, 10) === v);
const timeField = z.string().regex(/^(|([01]\d|2[0-3]):[0-5]\d)$/);
const workDetailsSchema = z.object({
  end_time: timeField.optional(),
  break_start: timeField.optional(),
  break_end: timeField.optional(),
  schedule_name: z.string().trim().max(100).optional(),
  selected_dates: z.array(date).max(3660).optional(),
}).optional();
const recordSchema = z.object({
  id: z.string().uuid().optional(),
  contact_id: z.string().uuid().nullable().optional(),
  kind: z.enum(["birthday", "work", "appointment", "event", "tasks", "shopping"]),
  title: z.string().trim().min(1).max(200),
  start_date: date,
  time: timeField,
  description: z.string().max(2000),
  recurrence: z.enum(["none", "daily", "weekly", "monthly", "yearly", "12x36", "custom"]),
  favorite: z.boolean(),
  reminder: z.boolean(),
  work_details: workDetailsSchema,
  items: z.array(z.object({
    key: z.string().uuid(),
    description: z.string().trim().min(1).max(300),
    quantity: z.number().positive().max(100000),
    cents: z.number().int().min(0).max(999999999999),
    store_name: z.string().trim().max(100).optional(),
  })).max(100),
});

export const getPersonalAgenda = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    const workspaceId = await getActiveWorkspaceId(context.supabase, context.userId);
    const [records, checks, contacts] = await Promise.all([
      context.supabase.from("agenda_records").select("*").eq("workspace_id", workspaceId)
        .eq("created_by", context.userId).is("archived_at", null).order("start_date").order("created_at"),
      context.supabase.from("agenda_checks").select("*").eq("workspace_id", workspaceId).eq("created_by", context.userId),
      context.supabase.from("contacts").select("id,name,birthday,birthday_reminder,birthday_favorite").eq("workspace_id", workspaceId)
        .is("archived_at", null).not("birthday", "is", null).order("name"),
    ]);
    for (const result of [records, checks, contacts]) {
      if (result.error) throw new Error("Não foi possível carregar a agenda pessoal.");
    }
    const birthdayRecords: PersonalRecord[] = (contacts.data ?? []).filter(c => c.birthday).map(c => ({
      id: c.id,
      contact_id: c.id,
      kind: "birthday",
      title: c.name,
      start_date: c.birthday,
      time: "",
      description: "",
      recurrence: "yearly",
      favorite: c.birthday_favorite,
      reminder: c.birthday_reminder,
      items: [],
    }));
    return {
      records: (records.data ?? []).map(r => ({
        ...r,
        items: r.items as PersonalRecord["items"],
        work_details: (r.work_details ?? {}) as PersonalRecord["work_details"],
        kind: r.kind as PersonalRecord["kind"],
      })),
      birthdays: birthdayRecords,
      checks: checks.data ?? [],
    };
  });

export const savePersonalAgenda = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((value: unknown) => recordSchema.parse(value))
  .handler(async ({ data, context }) => {
    const workspaceId = await getActiveWorkspaceId(context.supabase, context.userId);
    const { id, ...input } = data;
    const fields = { ...input };
    if (fields.kind === "birthday") fields.recurrence = "yearly";
    if (fields.kind === "work") {
      if (!["12x36", "custom"].includes(fields.recurrence)) throw new Error("Escala de trabalho inválida.");
      if (!fields.time || !fields.work_details?.end_time) throw new Error("Informe entrada e saída do trabalho.");
      const { break_start, break_end, selected_dates } = fields.work_details;
      if (Boolean(break_start) !== Boolean(break_end)) throw new Error("Informe início e fim do intervalo.");
      if (fields.recurrence === "custom" && !selected_dates?.length) throw new Error("Selecione os dias de trabalho.");
      if (fields.recurrence === "custom" && selected_dates?.some(day => day < fields.start_date)) throw new Error("Há datas anteriores ao primeiro dia.");
    }
    const result = id
      ? await context.supabase.from("agenda_records").update(fields).eq("id", id)
          .eq("workspace_id", workspaceId).eq("created_by", context.userId).select("id").single()
      : await context.supabase.from("agenda_records").insert({
          ...fields, workspace_id: workspaceId, created_by: context.userId,
        }).select("id").single();
    if (result.error || !result.data) throw new Error("Não foi possível salvar o registro.");
    return result.data;
  });

export const deletePersonalAgenda = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((value: unknown) => z.object({ id: z.string().uuid() }).parse(value))
  .handler(async ({ data, context }) => {
    const workspaceId = await getActiveWorkspaceId(context.supabase, context.userId);
    const { error } = await context.supabase.from("agenda_records").delete().eq("id", data.id)
      .eq("workspace_id", workspaceId).eq("created_by", context.userId);
    if (error) throw new Error("Não foi possível excluir.");
    return { ok: true };
  });

export const checkAgendaItem = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((value: unknown) => z.object({
    record_id: z.string().uuid(), occurrence_date: date, item_key: z.string().uuid(), done: z.boolean(),
  }).parse(value))
  .handler(async ({ data, context }) => {
    const workspaceId = await getActiveWorkspaceId(context.supabase, context.userId);
    const { error } = await context.supabase.from("agenda_checks").upsert({
      ...data, workspace_id: workspaceId, created_by: context.userId, updated_at: new Date().toISOString(),
    }, { onConflict: "record_id,occurrence_date,item_key" });
    if (error) throw new Error("Não foi possível confirmar o item.");
    return { ok: true };
  });

export const getAgendaFinanceItems = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((value: unknown) => z.object({
    period: z.string().regex(/^\d{4}-(0[1-9]|1[0-2])$/),
    workspace_id: z.string().uuid(),
  }).parse(value))
  .handler(async ({ data, context }) => {
    const { data: membership, error: membershipError } = await context.supabase.from("workspace_members")
      .select("workspace_id").eq("workspace_id", data.workspace_id).eq("user_id", context.userId)
      .eq("status", "active").maybeSingle();
    if (membershipError || !membership) throw new Error("Workspace não autorizado para consultar a Agenda contratual.");
    const workspaceId = data.workspace_id;
    const [year, month] = data.period.split("-").map(Number);
    const start = `${data.period}-01`;
    const next = month === 12 ? `${year + 1}-01-01` : `${year}-${String(month + 1).padStart(2, "0")}-01`;
    const startTs = start + "T00:00:00-03:00";
    const nextTs = next + "T00:00:00-03:00";
    const [receivables, obligations, receipts, payments] = await Promise.all([
      context.supabase.from("finance_receivable_balances").select("id,title,due_on,expected_cents,received_cents,open_cents,balance_status")
        .eq("workspace_id", workspaceId).gte("due_on", start).lt("due_on", next),
      context.supabase.from("finance_obligation_balances").select("id,title,due_on,expected_cents,paid_cents,open_cents,balance_status")
        .eq("workspace_id", workspaceId).gte("due_on", start).lt("due_on", next),
      context.supabase.from("finance_receipt_events").select("id,receivable_id,amount_cents,received_at")
        .eq("workspace_id", workspaceId).gte("received_at", startTs).lt("received_at", nextTs),
      context.supabase.from("finance_payment_events").select("id,obligation_id,amount_cents,paid_at")
        .eq("workspace_id", workspaceId).gte("paid_at", startTs).lt("paid_at", nextTs),
    ]);
    for (const result of [receivables, obligations, receipts, payments]) {
      if (result.error) throw new Error("Não foi possível consultar os compromissos financeiros da agenda.");
    }
    const receiptIds = [...new Set((receipts.data ?? []).map(event => event.receivable_id))];
    const paymentIds = [...new Set((payments.data ?? []).map(event => event.obligation_id))];
    const knownReceivableIds = new Set((receivables.data ?? []).map(row => row.id));
    const knownObligationIds = new Set((obligations.data ?? []).map(row => row.id));
    const [olderReceivables, olderObligations] = await Promise.all([
      receiptIds.some(id => !knownReceivableIds.has(id))
        ? context.supabase.from("finance_receivables").select("id,title").eq("workspace_id", workspaceId).in("id", receiptIds)
        : Promise.resolve({ data: [] as Array<{ id: string; title: string }>, error: null }),
      paymentIds.some(id => !knownObligationIds.has(id))
        ? context.supabase.from("finance_obligations").select("id,title").eq("workspace_id", workspaceId).in("id", paymentIds)
        : Promise.resolve({ data: [] as Array<{ id: string; title: string }>, error: null }),
    ]);
    if (olderReceivables.error || olderObligations.error) throw new Error("Não foi possível identificar os lançamentos financeiros da agenda.");
    const receivableById = new Map<string, { id: string; title: string }>();
    const obligationById = new Map<string, { id: string; title: string }>();
    for (const row of receivables.data ?? []) receivableById.set(row.id, row);
    for (const row of olderReceivables.data ?? []) receivableById.set(row.id, row);
    for (const row of obligations.data ?? []) obligationById.set(row.id, row);
    for (const row of olderObligations.data ?? []) obligationById.set(row.id, row);
    const localDate = (value: string) => new Date(new Date(value).getTime() - 3 * 60 * 60 * 1000).toISOString().slice(0, 10);
    const items: Array<{id:string;date:string;title:string;kind:"vencimento"|"pagamento"|"recebimento";detail?:string;done:boolean}> = [];
    for (const row of receivables.data ?? []) {
      if (Number(row.open_cents ?? 0) > 0) items.push({
        id: "receivable-due:" + row.id, date: row.due_on, title: row.title, kind: "recebimento",
        detail: "A receber · " + (Number(row.open_cents) / 100).toLocaleString("pt-BR", { style: "currency", currency: "BRL" }), done: false,
      });
    }
    for (const event of receipts.data ?? []) {
      const row = receivableById.get(event.receivable_id);
      if (row) items.push({
        id: "receipt:" + event.id, date: localDate(event.received_at), title: row.title, kind: "recebimento",
        detail: "Recebido · " + (Number(event.amount_cents) / 100).toLocaleString("pt-BR", { style: "currency", currency: "BRL" }), done: true,
      });
    }
    for (const row of obligations.data ?? []) {
      if (Number(row.open_cents ?? 0) > 0) items.push({
        id: "obligation-due:" + row.id, date: row.due_on, title: row.title, kind: "vencimento",
        detail: "Em aberto · " + (Number(row.open_cents) / 100).toLocaleString("pt-BR", { style: "currency", currency: "BRL" }), done: false,
      });
    }
    for (const event of payments.data ?? []) {
      const row = obligationById.get(event.obligation_id);
      if (row) items.push({
        id: "payment:" + event.id, date: localDate(event.paid_at), title: row.title, kind: "pagamento",
        detail: "Pago · " + (Number(event.amount_cents) / 100).toLocaleString("pt-BR", { style: "currency", currency: "BRL" }), done: true,
      });
    }
    return items;
  });


/** Contratos são uma fonte externa da Agenda: esta consulta é somente leitura e não cria cópias em agenda_records. */
export const getAgendaContractItems = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((value: unknown) => z.object({ period: z.string().regex(/^\d{4}-(0[1-9]|1[0-2])$/) }).parse(value))
  .handler(async ({ data, context }) => {
    const workspaceId = await getActiveWorkspaceId(context.supabase, context.userId);
    const [year, month] = data.period.split("-").map(Number);
    const monthStart = new Date(Date.UTC(year, month - 1, 1));
    const monthEnd = new Date(Date.UTC(year, month, 0));
    const toDate = (d: Date) => d.toISOString().slice(0, 10);
    const result: Array<{id:string;date:string;title:string;kind:"vencimento";detail?:string;done:boolean}> = [];
    const queryEnd = new Date(monthEnd);
    queryEnd.setUTCDate(queryEnd.getUTCDate() + 3650);
    const { data: contractRows, error: contractsError } = await context.supabase.from("contracts")
      .select("id,code,title,ends_on,notice_days,auto_renew,status")
      .eq("workspace_id", workspaceId).not("ends_on", "is", null)
      .gte("ends_on", toDate(monthStart)).lte("ends_on", toDate(queryEnd));
    if (contractsError) throw new Error("Não foi possível consultar os vencimentos contratuais da Agenda.");
    for (const contract of contractRows ?? []) {
      if (["archived","terminated","expired","fulfilled"].includes(contract.status)) continue;
      const endDate = new Date(contract.ends_on + "T12:00:00.000Z");
      if (contract.ends_on >= toDate(monthStart) && contract.ends_on <= toDate(monthEnd)) result.push({
        id: "contract-end:" + contract.id, date: contract.ends_on, title: "Fim de vigência: " + contract.title,
        kind: "vencimento", detail: contract.code + " · Término da vigência contratual", done: false,
      });
      const noticeDays = Number(contract.notice_days ?? 30);
      if (noticeDays > 0) {
        const noticeDate = new Date(endDate);
        noticeDate.setUTCDate(noticeDate.getUTCDate() - noticeDays);
        const noticeDay = toDate(noticeDate);
        if (noticeDay >= toDate(monthStart) && noticeDay <= toDate(monthEnd)) result.push({
          id: "contract-notice:" + contract.id, date: noticeDay, title: "Aviso contratual: " + contract.title,
          kind: "vencimento", detail: contract.code + " · " + noticeDays + " dias de aviso prévio" + (contract.auto_renew ? " · renovação automática configurada" : ""),
          done: false,
        });
      }
    }
    const { data: rows, error } = await context.supabase.from("contract_obligations")
      .select("id,title,description,due_on,status,reminder_days,contracts!inner(id,code,title,status)")
      .eq("workspace_id", workspaceId).gte("due_on", toDate(monthStart)).lte("due_on", toDate(queryEnd));
    if (error) throw new Error("Não foi possível consultar as obrigações contratuais da Agenda.");
    for (const row of rows ?? []) {
      const contract = row.contracts as unknown as {id:string;code:string;title:string;status:string};
      const due = new Date(row.due_on + "T12:00:00.000Z");
      const dueInMonth = row.due_on >= toDate(monthStart) && row.due_on <= toDate(monthEnd);
      if (dueInMonth && contract.status !== "archived") result.push({
        id: "contract-obligation:" + row.id, date: row.due_on, title: row.title, kind: "vencimento",
        detail: contract.code + " · " + contract.title + (row.description ? " · " + row.description : ""),
        done: row.status === "completed" || row.status === "waived",
      });
      if (row.status !== "completed" && row.status !== "waived" && contract.status !== "archived") {
        for (const offset of (row.reminder_days ?? []) as number[]) {
          if (!Number.isInteger(offset) || offset <= 0 || offset > 3650) continue;
          const reminder = new Date(due);
          reminder.setUTCDate(reminder.getUTCDate() - offset);
          const reminderDate = toDate(reminder);
          if (reminderDate >= toDate(monthStart) && reminderDate <= toDate(monthEnd)) result.push({
            id: "contract-reminder:" + row.id + ":" + reminderDate, date: reminderDate, title: "Lembrete: " + row.title,
            kind: "vencimento", detail: contract.code + " · " + contract.title + " · vence em " + offset + " dia(s)", done: false,
          });
        }
      }
    }
    return result;
  });
