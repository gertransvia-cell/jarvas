import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { calculateShiftProfit, calculateVehicleCost, type VehicleCostInput } from "./extra-income";

const date = z.string().regex(/^\d{4}-\d{2}-\d{2}$/);
const cents = z.number().int().min(0).max(999999999999);
const vehicleSchema = z.object({
  vehicle_name: z.string().trim().max(120).default(""),
  annual_estimated_km: z.number().positive().max(1000000),
  fuel_price_cents: cents, fuel_consumption_kml: z.number().positive(),
  oil_change_interval_km: z.number().positive(), oil_change_cost_cents: cents,
  tire_change_interval_km: z.number().positive(), tire_change_cost_cents: cents,
  annual_ipva_cents: cents, annual_licensing_dpvat_cents: cents, annual_insurance_cents: cents,
  annual_maintenance_cents: cents, annual_wash_cents: cents, annual_extra_cents: cents,
  purchase_value_cents: cents, fipe_or_residual_cents: cents, depreciation_years: z.number().positive(),
});
const shiftSchema = z.object({
  id: z.string().uuid().optional(), date, platform: z.enum(["Mercado Livre","Amazon","Shopee","Uber","99 Pop","Particular","Outro"]),
  shift_type: z.enum(["Manhã","Tarde","Noite","Diária"]).nullable().optional(),
  packages_count: z.number().int().min(0), stops_count: z.number().int().min(0),
  km_driven: z.number().min(0), hours_worked: z.number().min(0),
  gross_cents: cents, direct_expenses_cents: cents,
  status: z.enum(["agendada","em_rota","concluida","paga"]), payment_date: date.nullable().optional(),
  notes: z.string().max(4000).default(""),
});
const expenseSchema = z.object({
  shift_id: z.string().uuid().nullable().optional(), date, category: z.enum(["Combustível","Alimentação","Pedágio","Lavagem","Manutenção","Outros"]),
  description: z.string().max(300).default(""), amount_cents: cents.min(1),
  payment_method: z.enum(["Dinheiro","Débito","Crédito","Pix"]),
});

export const getExtraIncomeData = createServerFn({ method: "POST" }).middleware([requireSupabaseAuth])
  .inputValidator((v: unknown) => z.object({ from: date, to: date }).parse(v))
  .handler(async ({ data, context }) => {
    const db = context.supabase as any;
    const [vehicles, shifts, expenses] = await Promise.all([
      db.from("extra_income_vehicle_costs").select("*").order("created_at", { ascending: false }),
      db.from("extra_income_shifts").select("*").gte("date", data.from).lte("date", data.to).order("date", { ascending: false }),
      db.from("extra_income_expenses").select("*").gte("date", data.from).lte("date", data.to).order("date", { ascending: false }),
    ]);
    for (const result of [vehicles, shifts, expenses]) if (result.error) throw new Error(result.error.message);
    return { vehicles: vehicles.data ?? [], shifts: shifts.data ?? [], expenses: expenses.data ?? [] };
  });

export const saveExtraIncomeVehicle = createServerFn({ method: "POST" }).middleware([requireSupabaseAuth])
  .inputValidator((v: unknown) => vehicleSchema.extend({ id: z.string().uuid().optional() }).parse(v))
  .handler(async ({ data, context }) => {
    const db = context.supabase as any;
    const { id, ...values } = data;
    const cost = calculateVehicleCost(values as VehicleCostInput);
    const payload = { ...values, user_id: context.userId, calculated_cost_per_km_cents: cost.total_cents_per_km };
    const result = id
      ? await db.from("extra_income_vehicle_costs").update(payload).eq("id", id).select("*").single()
      : await db.from("extra_income_vehicle_costs").insert(payload).select("*").single();
    if (result.error) throw new Error(result.error.message);
    return result.data;
  });

export const saveExtraIncomeShift = createServerFn({ method: "POST" }).middleware([requireSupabaseAuth])
  .inputValidator((v: unknown) => shiftSchema.parse(v))
  .handler(async ({ data, context }) => {
    const db = context.supabase as any;
    const { data: vehicle, error: vehicleError } = await db.from("extra_income_vehicle_costs")
      .select("calculated_cost_per_km_cents").order("created_at", { ascending: false }).limit(1).maybeSingle();
    if (vehicleError) throw new Error(vehicleError.message);
    const cost = calculateShiftProfit(data.gross_cents, data.direct_expenses_cents, data.km_driven, vehicle?.calculated_cost_per_km_cents ?? 0, data.hours_worked);
    const { id, ...values } = data;
    const payload = { ...values, user_id: context.userId, ...cost };
    const result = id
      ? await db.from("extra_income_shifts").update(payload).eq("id", id).select("*").single()
      : await db.from("extra_income_shifts").insert(payload).select("*").single();
    if (result.error) throw new Error(result.error.message);
    return result.data;
  });

export const markExtraIncomeShiftPaid = createServerFn({ method: "POST" }).middleware([requireSupabaseAuth])
  .inputValidator((v: unknown) => z.object({ id: z.string().uuid(), payment_date: date }).parse(v))
  .handler(async ({ data, context }) => {
    const db = context.supabase as any;
    const { data: shift, error } = await db.from("extra_income_shifts").select("*").eq("id", data.id).single();
    if (error || !shift) throw new Error(error?.message ?? "Rota não encontrada.");
    const receivedCents = Number(shift.gross_cents);
    let revenueId = shift.revenue_entry_id as string | null;
    if (revenueId) {
      const { error: updateError } = await db.from("revenue_entries").update({
        title: `Renda Extra — ${shift.platform} — ${shift.date}`, category: "Renda Extra",
        expected_cents: receivedCents, received_cents: receivedCents, due_date: shift.date,
        received_date: data.payment_date, note: `Rota Órion ${shift.id}`,
      }).eq("id", revenueId).eq("user_id", context.userId);
      if (updateError) throw new Error(updateError.message);
    } else {
      const { data: entry, error: insertError } = await db.from("revenue_entries").insert({
        user_id: context.userId, title: `Renda Extra — ${shift.platform} — ${shift.date}`,
        category: "Renda Extra", expected_cents: receivedCents, due_date: shift.date,
        received_cents: receivedCents, received_date: data.payment_date, note: `Rota Órion ${shift.id}`,
      }).select("id").single();
      if (insertError || !entry) throw new Error(insertError?.message ?? "Falha ao consolidar receita.");
      revenueId = entry.id;
    }
    const { error: updateShiftError } = await db.from("extra_income_shifts").update({
      status: "paga", payment_date: data.payment_date, revenue_entry_id: revenueId,
    }).eq("id", data.id).eq("user_id", context.userId);
    if (updateShiftError) throw new Error(updateShiftError.message);
    return { revenue_entry_id: revenueId };
  });

export const createExtraIncomeExpense = createServerFn({ method: "POST" }).middleware([requireSupabaseAuth])
  .inputValidator((v: unknown) => expenseSchema.parse(v))
  .handler(async ({ data, context }) => {
    const db = context.supabase as any;
    const { data: expense, error } = await db.from("extra_income_expenses")
      .insert({ ...data, user_id: context.userId }).select("*").single();
    if (error) throw new Error(error.message);
    return expense;
  });

export const uploadExtraIncomeReceipt = createServerFn({ method: "POST" }).middleware([requireSupabaseAuth])
  .inputValidator((v: unknown) => z.object({
    shift_id: z.string().uuid().nullable(), expense_id: z.string().uuid().nullable(),
    name: z.string().min(1).max(200), mime: z.enum(["application/pdf","image/png","image/jpeg","image/webp"]),
    base64: z.string().max(2_000_000),
  }).refine(v => Boolean(v.shift_id) !== Boolean(v.expense_id)).parse(v))
  .handler(async ({ data, context }) => {
    const db = context.supabase as any;
    const table = data.shift_id ? "extra_income_shifts" : "extra_income_expenses";
    const id = data.shift_id ?? data.expense_id;
    const { data: owner } = await db.from(table).select("id").eq("id", id).single();
    if (!owner) throw new Error("Registro não encontrado.");
    const bytes = Uint8Array.from(atob(data.base64), c => c.charCodeAt(0));
    const prefix = data.mime === "application/pdf" ? [37,80,68,70] : data.mime === "image/png" ? [137,80,78,71,13,10,26,10] : data.mime === "image/jpeg" ? [255,216,255] : [82,73,70,70];
    if (!bytes.length || bytes.length > 1_500_000 || !prefix.every((v,i) => bytes[i] === v) ||
      (data.mime === "image/webp" && String.fromCharCode(...bytes.slice(8,12)) !== "WEBP")) throw new Error("Comprovante inválido ou maior que 1,5 MB.");
    const path = `renda-extra/${context.userId}/${crypto.randomUUID()}-${data.name.replace(/[^\w.-]/g,"_")}`;
    const { error: uploadError } = await context.supabase.storage.from("comprovantes").upload(path, bytes, { contentType: data.mime, upsert: false });
    if (uploadError) throw new Error(uploadError.message);
    const { error: updateError } = await db.from(table).update({ receipt_storage_path: path }).eq("id", id);
    if (updateError) throw new Error(updateError.message);
    const { data: signed, error: signedError } = await context.supabase.storage.from("comprovantes").createSignedUrl(path, 3600);
    if (signedError) throw new Error(signedError.message);
    return { path, signedUrl: signed.signedUrl };
  });
