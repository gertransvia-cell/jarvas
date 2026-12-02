/* eslint-disable @typescript-eslint/no-explicit-any -- Supabase generated Database types will be regenerated after the module's integration schema is finalized. */
import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { calculateVehicleCostPerKm, resolveExtraIncomeWorkspaceId } from "@/lib/finance/extra-income";

const date = z.string().regex(/^\d{4}-\d{2}-\d{2}$/);
const cents = z.number().int().nonnegative().max(9_999_999_999_999);
const uuid = z.string().uuid();

async function workspaceContext(context: { supabase: unknown; userId: string }, requestedWorkspaceId?: string) {
  const db = context.supabase as any;
  // Fail closed until the UI passes an explicitly selected workspace.
  // Never silently write into an arbitrary membership when the user belongs to more than one.
  const { data, error } = await db.from("workspace_members")
    .select("workspace_id").eq("user_id", context.userId).eq("status", "active")
    .order("created_at", { ascending: true }).limit(2);
  if (error) throw new Error(error.message);
  const memberships = (data ?? []) as Array<{ workspace_id: string }>;
  const workspaceId = resolveExtraIncomeWorkspaceId(memberships.map(member => member.workspace_id), requestedWorkspaceId);
  return { db, workspaceId, userId: context.userId };
}
export const getExtraIncomeWorkspaces = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    const db = context.supabase as any;
    const { data, error } = await db.from("workspace_members").select("workspace_id")
      .eq("user_id", context.userId).eq("status", "active");
    if (error) throw new Error(error.message);
    const ids = [...new Set((data ?? []).map((member: { workspace_id: string }) => member.workspace_id))];
    if (!ids.length) return [];
    const { data: workspaces, error: workspaceError } = await db.from("workspaces")
      .select("id,name").in("id", ids).order("name");
    if (workspaceError) throw new Error(workspaceError.message);
    return workspaces ?? [];
  });

const vehicleSchema = z.object({ workspace_id: uuid,
  id: uuid.optional(), name: z.string().trim().min(1).max(100),
  vehicle_type: z.enum(["car","motorcycle","van","truck","bicycle","other"]).default("car"),
  brand: z.string().max(80).default(""), model: z.string().max(80).default(""),
  model_year: z.number().int().min(1900).max(2200).nullable().optional(),
  plate: z.string().max(12).default(""),
  acquisition_value_cents: cents.default(0), residual_value_cents: cents.default(0),
  projected_lifetime_km: z.number().positive().max(2_000_000),
  annual_estimated_km: z.number().positive().max(1_000_000),
  fuel_consumption_km_per_unit: z.number().positive().nullable().optional(),
  fuel_unit_price_cents: cents.nullable().optional(), notes: z.string().max(2000).default(""),
  is_active: z.boolean().default(true),
});
const platformSchema = z.object({ workspace_id: uuid, id: uuid.optional(), name: z.string().trim().min(1).max(80), is_active: z.boolean().default(true) });
const shiftSchema = z.object({ workspace_id: uuid, id: uuid.optional(),
  id: uuid.optional(), title: z.string().trim().min(1).max(120), service_date: date,
  vehicle_id: uuid.nullable().optional(), platform_id: uuid.nullable().optional(),
  status: z.enum(["planned","in_progress","completed","cancelled"]),
  started_at: z.string().datetime().nullable().optional(), ended_at: z.string().datetime().nullable().optional(),
  odometer_start_km: z.number().nonnegative().nullable().optional(),
  odometer_end_km: z.number().nonnegative().nullable().optional(),
  total_km: z.number().nonnegative(), paid_km: z.number().nonnegative(),
  packages_count: z.number().int().nonnegative(), stops_count: z.number().int().nonnegative(),
  hours_worked: z.number().nonnegative(), notes: z.string().max(4000).default(""),
});
const expenseSchema = z.object({ workspace_id: uuid,
  shift_id: uuid.nullable().optional(), vehicle_id: uuid.nullable().optional(),
  expense_date: date, category: z.enum(["fuel","toll","meal","parking","washing","maintenance","supplies","other"]),
  description: z.string().max(300).default(""), amount_cents: cents.min(1),
  payment_method: z.enum(["cash","debit","credit","pix","transfer","unknown"]).default("unknown"),
  notes: z.string().max(2000).default(""),
});

export const getExtraIncomeData = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((v: unknown) => z.object({ workspace_id: uuid, from: date, to: date }).refine(v => v.from <= v.to, "Período inválido").parse(v))
  .handler(async ({ data, context }) => {
    const { db, workspaceId } = await workspaceContext(context, data.workspace_id);
    const [vehicles, platforms, shifts, totals, expenses, earnings, payments, costItems] = await Promise.all([
      db.from("extra_income_vehicles").select("*").eq("workspace_id", workspaceId).eq("is_active", true).order("name"),
      db.from("extra_income_platforms").select("*").eq("workspace_id", workspaceId).eq("is_active", true).order("name"),
      db.from("extra_income_shifts").select("*").eq("workspace_id", workspaceId).gte("service_date", data.from).lte("service_date", data.to).order("service_date", { ascending: false }),
      db.from("extra_income_shift_totals").select("*").eq("workspace_id", workspaceId).gte("service_date", data.from).lte("service_date", data.to).order("service_date", { ascending: false }),
      db.from("extra_income_expenses").select("*").eq("workspace_id", workspaceId).gte("expense_date", data.from).lte("expense_date", data.to).order("expense_date", { ascending: false }),
      db.from("extra_income_earnings").select("*").eq("workspace_id", workspaceId).gte("occurred_on", data.from).lte("occurred_on", data.to).order("occurred_on", { ascending: false }),
      db.from("extra_income_earning_payments").select("*").eq("workspace_id", workspaceId).order("paid_at", { ascending: false }),
      db.from("extra_income_vehicle_cost_items").select("*").eq("workspace_id", workspaceId).eq("is_active", true).order("name"),
    ]);
    for (const result of [vehicles, platforms, shifts, totals, expenses, earnings, payments, costItems]) if (result.error) throw new Error(result.error.message);
    if (!(platforms.data ?? []).length) {
      const defaults = ["Mercado Livre","Amazon","Shopee","Uber","99","Particular","Outro"];
      const seeded = await db.from("extra_income_platforms").upsert(
        defaults.map(name => ({ workspace_id: workspaceId, created_by: context.userId, name })),
        { onConflict: "workspace_id,name", ignoreDuplicates: true },
      );
      if (seeded.error) throw new Error(seeded.error.message);
      const refreshed = await db.from("extra_income_platforms").select("*").eq("workspace_id", workspaceId).eq("is_active", true).order("name");
      if (refreshed.error) throw new Error(refreshed.error.message);
      return { workspaceId, vehicles: vehicles.data ?? [], platforms: refreshed.data ?? [], shifts: shifts.data ?? [], totals: totals.data ?? [], expenses: expenses.data ?? [], earnings: earnings.data ?? [], payments: payments.data ?? [], costItems: costItems.data ?? [] };
    }
    return { workspaceId, vehicles: vehicles.data ?? [], platforms: platforms.data ?? [], shifts: shifts.data ?? [], totals: totals.data ?? [], expenses: expenses.data ?? [], earnings: earnings.data ?? [], payments: payments.data ?? [], costItems: costItems.data ?? [] };
  });

export const saveExtraIncomeVehicle = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((v: unknown) => vehicleSchema.parse(v))
  .handler(async ({ data, context }) => {
    const { db, workspaceId, userId } = await workspaceContext(context, data.workspace_id);
    const { id, ...values } = data;
    if (values.residual_value_cents > values.acquisition_value_cents) throw new Error("Valor residual não pode superar o valor de aquisição.");
    const payload = { ...values, workspace_id: workspaceId, updated_by: userId };
    const result = id
      ? await db.from("extra_income_vehicles").update(payload).eq("workspace_id", workspaceId).eq("id", id).select("*").single()
      : await db.from("extra_income_vehicles").insert({ ...payload, created_by: userId }).select("*").single();
    if (result.error) throw new Error(result.error.message);
    return result.data;
  });

export const saveExtraIncomeShift = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((v: unknown) => shiftSchema.parse(v))
  .handler(async ({ data, context }) => {
    const { db, workspaceId, userId } = await workspaceContext(context, data.workspace_id);
    if (data.paid_km > data.total_km) throw new Error("KM remunerados não podem superar o KM total.");
    if (data.odometer_start_km != null && data.odometer_end_km != null && data.odometer_end_km < data.odometer_start_km) throw new Error("Hodômetro final menor que o inicial.");
    let existingShift: { vehicle_id: string | null; vehicle_cost_per_km_snapshot_cents: number } | null = null;
    if (data.id) {
      const { data: existing, error } = await db.from("extra_income_shifts")
        .select("vehicle_id,vehicle_cost_per_km_snapshot_cents").eq("workspace_id", workspaceId).eq("id", data.id).single();
      if (error) throw new Error(error.message);
      existingShift = existing;
    }
    let costSnapshot = existingShift?.vehicle_id === (data.vehicle_id ?? null)
      ? Number(existingShift.vehicle_cost_per_km_snapshot_cents)
      : 0;
    if (data.vehicle_id && existingShift?.vehicle_id !== data.vehicle_id) {
      const { data: vehicle, error } = await db.from("extra_income_vehicles").select("annual_estimated_km,projected_lifetime_km,acquisition_value_cents,residual_value_cents,fuel_consumption_km_per_unit,fuel_unit_price_cents").eq("workspace_id", workspaceId).eq("id", data.vehicle_id).single();
      if (error) throw new Error(error.message);
      const { data: items, error: itemError } = await db.from("extra_income_vehicle_cost_items").select("*").eq("workspace_id", workspaceId).eq("vehicle_id", data.vehicle_id).eq("is_active", true);
      if (itemError) throw new Error(itemError.message);
      costSnapshot = calculateVehicleCostPerKm({
        annual_estimated_km: Number(vehicle.annual_estimated_km),
        projected_lifetime_km: Number(vehicle.projected_lifetime_km),
        acquisition_value_cents: Number(vehicle.acquisition_value_cents),
        residual_value_cents: Number(vehicle.residual_value_cents),
        fuel_consumption_km_per_unit: vehicle.fuel_consumption_km_per_unit == null ? null : Number(vehicle.fuel_consumption_km_per_unit),
        fuel_unit_price_cents: vehicle.fuel_unit_price_cents == null ? null : Number(vehicle.fuel_unit_price_cents),
        cost_items: (items ?? []).map((item: any) => ({
          cost_type: item.cost_type,
          amount_cents: Number(item.amount_cents),
          interval_km: item.interval_km == null ? null : Number(item.interval_km),
          annual_amount_cents: item.annual_amount_cents == null ? null : Number(item.annual_amount_cents),
        })),
      });
    }
    const { id, ...values } = data;
    const payload = { ...values, workspace_id: workspaceId, vehicle_cost_per_km_snapshot_cents: costSnapshot, updated_by: userId };
    const result = id
      ? await db.from("extra_income_shifts").update(payload).eq("workspace_id", workspaceId).eq("id", id).select("*").single()
      : await db.from("extra_income_shifts").insert({ ...payload, created_by: userId }).select("*").single();
    if (result.error) throw new Error(result.error.message);
    return result.data;
  });

export const createExtraIncomeEarning = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((v: unknown) => z.object({ workspace_id: uuid, shift_id: uuid, earning_type: z.enum(["base","bonus","tip","adjustment","platform_discount","other"]), description: z.string().max(300).default(""), amount_cents: cents.min(1), occurred_on: date }).parse(v))
  .handler(async ({ data, context }) => {
    const { db, workspaceId, userId } = await workspaceContext(context, data.workspace_id);
    const result = await db.from("extra_income_earnings").insert({ ...data, workspace_id: workspaceId, created_by: userId }).select("*").single();
    if (result.error) throw new Error(result.error.message);
    return result.data;
  });

export const recordExtraIncomePayment = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((v: unknown) => z.object({ workspace_id: uuid, earning_id: uuid, amount_cents: cents.min(1), paid_at: z.string().datetime(), payment_reference: z.string().max(200).default(""), idempotency_key: uuid }).parse(v))
  .handler(async ({ data, context }) => {
    const { db, workspaceId, userId } = await workspaceContext(context, data.workspace_id);
    const { data: result, error } = await db.rpc("record_extra_income_payment", {
      p_workspace_id: workspaceId,
      p_earning_id: data.earning_id,
      p_amount_cents: data.amount_cents,
      p_paid_at: data.paid_at,
      p_payment_reference: data.payment_reference,
      p_idempotency_key: data.idempotency_key,
    });
    if (error) throw new Error(error.message);
    return Array.isArray(result) ? result[0] : result;
  });

export const createExtraIncomeExpense = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((v: unknown) => expenseSchema.parse(v))
  .handler(async ({ data, context }) => {
    const { db, workspaceId, userId } = await workspaceContext(context, data.workspace_id);
    const result = await db.from("extra_income_expenses").insert({ ...data, workspace_id: workspaceId, created_by: userId }).select("*").single();
    if (result.error) throw new Error(result.error.message);
    return result.data;
  });


export const saveExtraIncomeVehicleCostItem = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((v: unknown) => z.object({
    workspace_id: uuid, vehicle_id: uuid, name: z.string().trim().min(1).max(100),
    id: uuid.optional(), is_active: z.boolean().default(true),
    cost_type: z.enum(["variable_per_km","fixed_annual","replacement_per_interval","financing","opportunity"]),
    amount_cents: cents, interval_km: z.number().positive().nullable().optional(),
    annual_amount_cents: cents.nullable().optional(), notes: z.string().max(1000).default(""),
  }).superRefine((v, ctx) => {
    if (v.cost_type === "replacement_per_interval" && !v.interval_km) ctx.addIssue({ code: "custom", path: ["interval_km"], message: "Informe o intervalo de reposição." });
    if (["fixed_annual","financing","opportunity"].includes(v.cost_type) && v.annual_amount_cents == null) ctx.addIssue({ code: "custom", path: ["annual_amount_cents"], message: "Informe o valor anual." });
  }).parse(v))
  .handler(async ({ data, context }) => {
    const { db, workspaceId, userId } = await workspaceContext(context, data.workspace_id);
    const { id, ...values } = data;
    const result = id
      ? await db.from("extra_income_vehicle_cost_items").update({ ...values, workspace_id: workspaceId, updated_by: userId })
          .eq("workspace_id", workspaceId).eq("id", id).select("*").single()
      : await db.from("extra_income_vehicle_cost_items").insert({ ...values, workspace_id: workspaceId, created_by: userId })
          .select("*").single();
    if (result.error) throw new Error(result.error.message);
    return result.data;
  });


export const saveExtraIncomePlatform = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((v: unknown) => platformSchema.parse(v))
  .handler(async ({ data, context }) => {
    const { db, workspaceId, userId } = await workspaceContext(context, data.workspace_id);
    const { id, ...values } = data;
    const result = id
      ? await db.from("extra_income_platforms").update(values).eq("workspace_id", workspaceId).eq("id", id).select("*").single()
      : await db.from("extra_income_platforms").insert({ ...values, workspace_id: workspaceId, created_by: userId }).select("*").single();
    if (result.error) throw new Error(result.error.message);
    return result.data;
  });
