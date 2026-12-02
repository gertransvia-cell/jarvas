/* eslint-disable @typescript-eslint/no-explicit-any -- Supabase generated Database types will be regenerated after the module's integration schema is finalized. */
import { createFileRoute } from "@tanstack/react-router";
import { useServerFn } from "@tanstack/react-start";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useEffect, useMemo, useState } from "react";
import { toast } from "sonner";
import { CalendarDays, CarFront, CircleDollarSign, Clock3, Gauge, Plus, Route as RouteIcon, Wallet, Pencil, Archive } from "lucide-react";
import { AppShell, useRequireUser } from "@/components/AppShell";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { brlToCents, centsToBRL } from "@/lib/finance/extra-income";
import { createExtraIncomeEarning, createExtraIncomeExpense, getExtraIncomeData, getExtraIncomeWorkspaces, recordExtraIncomePayment, saveExtraIncomeShift, saveExtraIncomeVehicle, saveExtraIncomeVehicleCostItem, saveExtraIncomePlatform } from "@/lib/finance/extra-income.functions";

export const Route = createFileRoute("/renda-extra")({ ssr: false, component: ExtraIncomePage });
const today = () => new Date().toLocaleDateString("sv-SE", { timeZone: "America/Sao_Paulo" });
const monthStart = () => today().slice(0, 8) + "01";
const localDateTimeNow = () => {
  const now = new Date();
  return new Date(now.getTime() - now.getTimezoneOffset() * 60000).toISOString().slice(0, 16);
};
const toLocalDateTime = (value: string | null) => {
  if (!value) return "";
  const date = new Date(value);
  return new Date(date.getTime() - date.getTimezoneOffset() * 60000).toISOString().slice(0, 16);
};
const money = (value: string) => brlToCents(value || "0");

function ExtraIncomePage() {
  const user = useRequireUser();
  const queryClient = useQueryClient();
  const load = useServerFn(getExtraIncomeData);
  const listWorkspaces = useServerFn(getExtraIncomeWorkspaces);
  const saveShift = useServerFn(saveExtraIncomeShift);
  const saveVehicle = useServerFn(saveExtraIncomeVehicle);
  const saveCostItem = useServerFn(saveExtraIncomeVehicleCostItem);
  const savePlatform = useServerFn(saveExtraIncomePlatform);
  const saveEarning = useServerFn(createExtraIncomeEarning);
  const savePayment = useServerFn(recordExtraIncomePayment);
  const saveExpense = useServerFn(createExtraIncomeExpense);
  const [workspaceId, setWorkspaceId] = useState("");
  const [from, setFrom] = useState(monthStart());
  const [to, setTo] = useState(today());
  const [tab, setTab] = useState("overview");
  const [shiftId, setShiftId] = useState<string | null>(null);
  const [shift, setShift] = useState({ title: "Jornada de entregas", service_date: today(), platform_id: "", vehicle_id: "", status: "completed" as const, total_km: "0", paid_km: "0", hours_worked: "0", packages_count: "0", stops_count: "0", gross: "0,00", started_at: "", ended_at: "", notes: "" });
  const [vehicleId, setVehicleId] = useState<string | null>(null);
  const [costItemId, setCostItemId] = useState<string | null>(null);
  const [platformForm, setPlatformForm] = useState({ id: "", name: "" });
  const [vehicle, setVehicle] = useState({ name: "", vehicle_type: "car", brand: "", model: "", model_year: "", plate: "", acquisition: "0,00", residual: "0,00", lifetime: "150000", annual_km: "15000", fuel_consumption: "", fuel_price: "", notes: "" });
  const [costItem, setCostItem] = useState({ vehicle_id: "", name: "", cost_type: "fixed_annual", amount: "0,00", interval_km: "10000", annual_amount: "0,00", notes: "" });
  const [earning, setEarning] = useState({ shift_id: "", earning_type: "bonus", description: "", amount: "0,00", occurred_on: today() });
  const [payment, setPayment] = useState({ earning_id: "", amount: "0,00", paid_at: localDateTimeNow(), payment_reference: "", idempotency_key: crypto.randomUUID() });
  const [expense, setExpense] = useState({ expense_date: today(), category: "fuel", description: "", amount: "0,00", payment_method: "pix", shift_id: "", notes: "" });
  const workspacesQuery = useQuery({ queryKey: ["extra-income-workspaces"], queryFn: () => listWorkspaces(), enabled: !!user });
  const activeWorkspaceId = workspaceId || (workspacesQuery.data?.length === 1 ? workspacesQuery.data[0].id : "");
  useEffect(() => {
    if (workspacesQuery.data?.length === 1 && !workspaceId) setWorkspaceId(workspacesQuery.data[0].id);
  }, [workspacesQuery.data, workspaceId]);
  const query = useQuery({
    queryKey: ["extra-income-native", activeWorkspaceId, from, to],
    queryFn: () => load({ data: { workspace_id: activeWorkspaceId, from, to } }),
    enabled: !!user && !!activeWorkspaceId,
  });
  const data = query.data;
  const refresh = () => queryClient.invalidateQueries({ queryKey: ["extra-income-native"] });
  const useExtraMutation = (fn: any, success: string) => useMutation({
    mutationFn: (payload: any) => fn({ data: { ...payload, workspace_id: activeWorkspaceId } }),
    onSuccess: () => { toast.success(success); refresh(); },
    onError: (e: Error) => toast.error(e.message),
  });
  const shiftMutation = useExtraMutation(saveShift, "Jornada registrada.");
  const vehicleMutation = useExtraMutation(saveVehicle, "Veículo cadastrado.");
  const costItemMutation = useExtraMutation(saveCostItem, "Componente de custo salvo.");
  const platformMutation = useExtraMutation(savePlatform, "Plataforma salva.");
  const earningMutation = useExtraMutation(saveEarning, "Remuneração registrada.");
  const paymentMutation = useExtraMutation(savePayment, "Pagamento confirmado.");
  const expenseMutation = useExtraMutation(saveExpense, "Despesa registrada.");
  const totals = data?.totals ?? [];
  const summary = useMemo(() => totals.reduce((a: any, r: any) => ({
    gross: a.gross + Number(r.gross_cents ?? 0),
    expenses: a.expenses + Number(r.direct_expenses_cents ?? 0) + Number(r.vehicle_cost_cents ?? 0),
    net: a.net + Number(r.net_result_cents ?? 0),
    hours: a.hours + Number(r.hours_worked ?? 0),
    km: a.km + Number(r.total_km ?? 0),
    paid: a.paid + Number(r.paid_cents ?? 0),
  }), { gross: 0, expenses: 0, net: 0, hours: 0, km: 0, paid: 0 }), [totals]);
  function changeWorkspace(nextId: string) {
    setWorkspaceId(nextId);
    setTab("overview");
    setShiftId(null);
    setShift({ title: "Jornada de entregas", service_date: today(), platform_id: "", vehicle_id: "", status: "completed", total_km: "0", paid_km: "0", hours_worked: "0", packages_count: "0", stops_count: "0", gross: "0,00", started_at: "", ended_at: "", notes: "" });
    setVehicleId(null);
    setVehicle({ name: "", vehicle_type: "car", brand: "", model: "", model_year: "", plate: "", acquisition: "0,00", residual: "0,00", lifetime: "150000", annual_km: "15000", fuel_consumption: "", fuel_price: "", notes: "" });
    setCostItemId(null); setPlatformForm({ id: "", name: "" });
    setCostItem({ vehicle_id: "", name: "", cost_type: "fixed_annual", amount: "0,00", interval_km: "10000", annual_amount: "0,00", notes: "" });
    setEarning({ shift_id: "", earning_type: "bonus", description: "", amount: "0,00", occurred_on: today() });
    setPayment({ earning_id: "", amount: "0,00", paid_at: localDateTimeNow(), payment_reference: "", idempotency_key: crypto.randomUUID() });
    setExpense({ expense_date: today(), category: "fuel", description: "", amount: "0,00", payment_method: "pix", shift_id: "", notes: "" });
  }
  const shiftMap = new Map((data?.shifts ?? []).map((s: any) => [s.id, s]));
  const earningsWithShift = (data?.earnings ?? []).map((e: any) => ({ ...e, shift: shiftMap.get(e.shift_id) }));
  if (!user) return null;

  return <AppShell user={user} active="renda-extra">
    <div className="mx-auto max-w-7xl space-y-6 p-4 md:p-7">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div><p className="text-sm text-muted-foreground">Operação · rentabilidade</p><h1 className="text-3xl font-semibold tracking-tight">Renda Extra</h1><p className="mt-1 text-sm text-muted-foreground">Jornadas, remunerações, despesas e custo real por quilômetro.</p></div>
        <div className="flex flex-wrap gap-2">{(workspacesQuery.data?.length ?? 0) > 1 && <select aria-label="Workspace" value={activeWorkspaceId} onChange={e => changeWorkspace(e.target.value)} className="h-10 rounded-md border bg-background px-3 text-sm"><option value="">Selecione o workspace</option>{workspacesQuery.data?.map(w => <option key={w.id} value={w.id}>{w.name}</option>)}</select>}<Input aria-label="Data inicial" type="date" value={from} onChange={e => setFrom(e.target.value)} className="w-36"/><Input aria-label="Data final" type="date" value={to} onChange={e => setTo(e.target.value)} className="w-36"/></div>
      </div>
      {!activeWorkspaceId ? <Card><CardContent className="py-8 text-center text-sm text-muted-foreground">{workspacesQuery.isLoading ? "Carregando workspaces…" : workspacesQuery.isError ? (workspacesQuery.error as Error).message : "Selecione um workspace para abrir o módulo Renda Extra."}</CardContent></Card> : query.isLoading ? <p className="py-10 text-center text-muted-foreground">Carregando dados do workspace…</p> : query.isError ? <Card><CardContent className="py-8 text-sm text-destructive">{(query.error as Error).message}</CardContent></Card> : <>
        <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-5">
          {[[ "Faturamento bruto", summary.gross, CircleDollarSign ],[ "Custos operacionais", summary.expenses, Wallet ],[ "Resultado líquido", summary.net, Gauge ],[ "Lucro por hora", summary.hours ? summary.net / summary.hours : 0, Clock3 ],[ "Lucro por KM", summary.km ? summary.net / summary.km : 0, RouteIcon ]].map(([label, value, Icon]: any) =>
            <Card key={label}><CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2"><CardTitle className="text-sm font-medium text-muted-foreground">{label}</CardTitle><Icon className="size-4 text-muted-foreground"/></CardHeader><CardContent><div className="text-2xl font-semibold tabular-nums">{centsToBRL(value)}</div></CardContent></Card>)}
        </div>
        <Tabs value={tab} onValueChange={setTab}>
          <TabsList className="flex h-auto flex-wrap"><TabsTrigger value="overview">Visão geral</TabsTrigger><TabsTrigger value="shifts">Jornadas</TabsTrigger><TabsTrigger value="earnings">Remunerações</TabsTrigger><TabsTrigger value="expenses">Despesas</TabsTrigger><TabsTrigger value="vehicles">Veículos e custos</TabsTrigger></TabsList>
          <TabsContent value="overview" className="space-y-4">
            <div className="grid gap-4 md:grid-cols-3">
              <Card><CardHeader><CardTitle>Recebido efetivamente</CardTitle></CardHeader><CardContent><p className="text-2xl font-semibold">{centsToBRL(summary.paid)}</p><p className="text-xs text-muted-foreground">Somente eventos de pagamento confirmados.</p></CardContent></Card>
              <Card><CardHeader><CardTitle>Quilometragem</CardTitle></CardHeader><CardContent><p className="text-2xl font-semibold">{summary.km.toLocaleString("pt-BR")} km</p><p className="text-xs text-muted-foreground">Inclui deslocamentos não remunerados.</p></CardContent></Card>
              <Card><CardHeader><CardTitle>Horas trabalhadas</CardTitle></CardHeader><CardContent><p className="text-2xl font-semibold">{summary.hours.toLocaleString("pt-BR")} h</p><p className="text-xs text-muted-foreground">Base para comparar o retorno por hora.</p></CardContent></Card>
            </div>
            <Card><CardHeader><CardTitle>Resultado por jornada</CardTitle></CardHeader><CardContent><Table><TableHeader><TableRow><TableHead>Data</TableHead><TableHead>Status</TableHead><TableHead>KM</TableHead><TableHead>Bruto</TableHead><TableHead>Custos</TableHead><TableHead>Resultado</TableHead><TableHead>R$/hora</TableHead><TableHead>R$/km</TableHead></TableRow></TableHeader><TableBody>{totals.map((r: any) => <TableRow key={r.shift_id}><TableCell>{r.service_date}</TableCell><TableCell>{r.status}</TableCell><TableCell>{Number(r.total_km).toLocaleString("pt-BR")}</TableCell><TableCell>{centsToBRL(Number(r.gross_cents))}</TableCell><TableCell>{centsToBRL(Number(r.direct_expenses_cents) + Number(r.vehicle_cost_cents))}</TableCell><TableCell className="font-semibold">{centsToBRL(Number(r.net_result_cents))}</TableCell><TableCell>{r.net_per_hour_cents == null ? "—" : centsToBRL(Number(r.net_per_hour_cents))}</TableCell><TableCell>{r.net_per_km_cents == null ? "—" : centsToBRL(Number(r.net_per_km_cents))}</TableCell></TableRow>)}{!totals.length && <TableRow><TableCell colSpan={8} className="py-8 text-center text-muted-foreground">Nenhuma jornada no período selecionado.</TableCell></TableRow>}</TableBody></Table></CardContent></Card>
          </TabsContent>
          <TabsContent value="shifts" className="space-y-4">
            <Card><CardHeader><CardTitle className="flex items-center gap-2"><CalendarDays className="size-5"/>{shiftId?"Editar jornada":"Nova jornada"}</CardTitle></CardHeader><CardContent><form className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4" onSubmit={e => { e.preventDefault(); shiftMutation.mutate({ id: shiftId ?? undefined, title: shift.title, service_date: shift.service_date, platform_id: shift.platform_id || null, vehicle_id: shift.vehicle_id || null, status: shift.status, total_km: Number(shift.total_km), paid_km: Number(shift.paid_km), hours_worked: Number(shift.hours_worked), packages_count: Number(shift.packages_count), stops_count: Number(shift.stops_count), started_at: shift.started_at ? new Date(shift.started_at).toISOString() : null, ended_at: shift.ended_at ? new Date(shift.ended_at).toISOString() : null, notes: shift.notes }, { onSuccess: () => setShiftId(null) }); }}>
              <div><Label>Descrição</Label><Input value={shift.title} onChange={e=>setShift(v=>({...v,title:e.target.value}))}/></div>
              <div><Label>Data</Label><Input type="date" value={shift.service_date} onChange={e=>setShift(v=>({...v,service_date:e.target.value}))}/></div>
              <div><Label>Plataforma</Label><select className="h-10 w-full rounded-md border bg-background px-3" value={shift.platform_id} onChange={e=>setShift(v=>({...v,platform_id:e.target.value}))}><option value="">Selecione</option>{(data?.platforms??[]).map((p:any)=><option key={p.id} value={p.id}>{p.name}</option>)}</select></div>
              <div><Label>Veículo</Label><select className="h-10 w-full rounded-md border bg-background px-3" value={shift.vehicle_id} onChange={e=>setShift(v=>({...v,vehicle_id:e.target.value}))}><option value="">Sem veículo</option>{(data?.vehicles??[]).map((v:any)=><option key={v.id} value={v.id}>{v.name}</option>)}</select></div>
              <div><Label>KM total (hodômetro)</Label><Input type="number" min="0" step="0.01" value={shift.total_km} onChange={e=>setShift(v=>({...v,total_km:e.target.value}))}/></div>
              <div><Label>KM remunerados</Label><Input type="number" min="0" step="0.01" value={shift.paid_km} onChange={e=>setShift(v=>({...v,paid_km:e.target.value}))}/></div>
              <div><Label>Horas efetivas</Label><Input type="number" min="0" step="0.01" value={shift.hours_worked} onChange={e=>setShift(v=>({...v,hours_worked:e.target.value}))}/></div>
              <div><Label>Pacotes</Label><Input type="number" min="0" value={shift.packages_count} onChange={e=>setShift(v=>({...v,packages_count:e.target.value}))}/></div>
              <div><Label>Paradas</Label><Input type="number" min="0" value={shift.stops_count} onChange={e=>setShift(v=>({...v,stops_count:e.target.value}))}/></div>
              <div><Label>Início</Label><Input type="datetime-local" value={shift.started_at} onChange={e=>setShift(v=>({...v,started_at:e.target.value}))}/></div>
              <div><Label>Fim</Label><Input type="datetime-local" value={shift.ended_at} onChange={e=>setShift(v=>({...v,ended_at:e.target.value}))}/></div>
              <div><Label>Situação</Label><select className="h-10 w-full rounded-md border bg-background px-3" value={shift.status} onChange={e=>setShift(v=>({...v,status:e.target.value as any}))}><option value="planned">Planejada</option><option value="in_progress">Em andamento</option><option value="completed">Concluída</option><option value="cancelled">Cancelada</option></select></div>
              <div className="sm:col-span-2 lg:col-span-4"><Label>Observações</Label><Input value={shift.notes} onChange={e=>setShift(v=>({...v,notes:e.target.value}))}/></div>
              <div className="sm:col-span-2 lg:col-span-4"><Button type="submit" disabled={shiftMutation.isPending}><Plus className="mr-2 size-4"/>{shiftId?"Salvar alterações":"Salvar jornada"}</Button>{shiftId&&<Button type="button" variant="outline" onClick={()=>setShiftId(null)}>Cancelar edição</Button>}</div>
            </form></CardContent></Card>
            <Card><CardHeader><CardTitle>Jornadas recentes</CardTitle></CardHeader><CardContent><Table><TableHeader><TableRow><TableHead>Data</TableHead><TableHead>Descrição</TableHead><TableHead>Situação</TableHead><TableHead>KM</TableHead><TableHead>Horas</TableHead></TableRow></TableHeader><TableBody>{(data?.shifts??[]).map((s:any)=><TableRow key={s.id}><TableCell>{s.service_date}</TableCell><TableCell>{s.title}</TableCell><TableCell>{s.status}</TableCell><TableCell>{s.total_km}</TableCell><TableCell>{s.hours_worked}</TableCell><TableCell><Button size="sm" variant="outline" onClick={()=>{setShiftId(s.id);setShift({title:s.title,service_date:s.service_date,platform_id:s.platform_id??"",vehicle_id:s.vehicle_id??"",status:s.status as "planned"|"in_progress"|"completed"|"cancelled",total_km:String(s.total_km),paid_km:String(s.paid_km),hours_worked:String(s.hours_worked),packages_count:String(s.packages_count),stops_count:String(s.stops_count),gross:"0,00",started_at:s.started_at?toLocalDateTime(s.started_at):"",ended_at:s.ended_at?toLocalDateTime(s.ended_at):"",notes:s.notes??""});setTab("shifts");}}><Pencil className="size-3"/></Button></TableCell></TableRow>)}</TableBody></Table></CardContent></Card>
          </TabsContent>
          <TabsContent value="earnings" className="space-y-4">
            <Card><CardHeader><CardTitle>Adicionar remuneração à jornada</CardTitle></CardHeader><CardContent><form className="grid gap-3 sm:grid-cols-2 lg:grid-cols-5" onSubmit={e=>{e.preventDefault();earningMutation.mutate({shift_id:earning.shift_id,earning_type:earning.earning_type,description:earning.description,amount_cents:money(earning.amount),occurred_on:earning.occurred_on});}}>
              <div><Label>Jornada</Label><select className="h-10 w-full rounded-md border bg-background px-3" required value={earning.shift_id} onChange={e=>setEarning(v=>({...v,shift_id:e.target.value}))}><option value="">Selecione</option>{(data?.shifts??[]).map((s:any)=><option key={s.id} value={s.id}>{s.service_date} · {s.title}</option>)}</select></div>
              <div><Label>Tipo</Label><select className="h-10 w-full rounded-md border bg-background px-3" value={earning.earning_type} onChange={e=>setEarning(v=>({...v,earning_type:e.target.value}))}><option value="base">Valor base</option><option value="bonus">Adicional/bônus</option><option value="tip">Gorjeta</option><option value="adjustment">Ajuste</option><option value="platform_discount">Desconto da plataforma</option><option value="other">Outro</option></select></div>
              <div><Label>Valor (R$)</Label><Input value={earning.amount} onChange={e=>setEarning(v=>({...v,amount:e.target.value}))}/></div>
              <div><Label>Data</Label><Input type="date" value={earning.occurred_on} onChange={e=>setEarning(v=>({...v,occurred_on:e.target.value}))}/></div>
              <div><Label>Descrição</Label><Input value={earning.description} onChange={e=>setEarning(v=>({...v,description:e.target.value}))}/></div>
              <div className="sm:col-span-2 lg:col-span-5"><Button type="submit" disabled={earningMutation.isPending}>Adicionar remuneração</Button></div>
            </form></CardContent></Card>
            <Card><CardHeader><CardTitle>Confirmar recebimento</CardTitle></CardHeader><CardContent><form className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4" onSubmit={e=>{e.preventDefault();paymentMutation.mutate({earning_id:payment.earning_id,amount_cents:money(payment.amount),paid_at:new Date(payment.paid_at).toISOString(),payment_reference:payment.payment_reference,idempotency_key:payment.idempotency_key},{onSuccess:()=>setPayment(v=>({...v,idempotency_key:crypto.randomUUID()}))});}}>
              <div><Label>Remuneração</Label><select className="h-10 w-full rounded-md border bg-background px-3" required value={payment.earning_id} onChange={e=>setPayment(v=>({...v,earning_id:e.target.value}))}><option value="">Selecione</option>{earningsWithShift.filter((e:any)=>e.earning_type!=="platform_discount").map((e:any)=><option key={e.id} value={e.id}>{e.shift?.service_date ?? "—"} · {e.description || e.earning_type} · {centsToBRL(Number(e.amount_cents))}</option>)}</select></div>
              <div><Label>Valor recebido (R$)</Label><Input value={payment.amount} onChange={e=>setPayment(v=>({...v,amount:e.target.value}))}/></div>
              <div><Label>Data/hora do recebimento</Label><Input type="datetime-local" value={payment.paid_at} onChange={e=>setPayment(v=>({...v,paid_at:e.target.value}))}/></div>
              <div><Label>Referência</Label><Input value={payment.payment_reference} onChange={e=>setPayment(v=>({...v,payment_reference:e.target.value}))}/></div>
              <div className="sm:col-span-2 lg:col-span-4"><Button type="submit" disabled={paymentMutation.isPending}>Registrar pagamento</Button></div>
            </form></CardContent></Card>
            <Card><CardHeader><CardTitle>Eventos de recebimento</CardTitle></CardHeader><CardContent><Table><TableHeader><TableRow><TableHead>Data</TableHead><TableHead>Referência</TableHead><TableHead>Valor</TableHead></TableRow></TableHeader><TableBody>{(data?.payments??[]).map((p:any)=><TableRow key={p.id}><TableCell>{new Date(p.paid_at).toLocaleString("pt-BR")}</TableCell><TableCell>{p.payment_reference || "—"}</TableCell><TableCell>{centsToBRL(Number(p.amount_cents))}</TableCell></TableRow>)}</TableBody></Table></CardContent></Card>
          </TabsContent>
          <TabsContent value="expenses" className="space-y-4">
            <Card><CardHeader><CardTitle>Registrar despesa operacional</CardTitle></CardHeader><CardContent><form className="grid gap-3 sm:grid-cols-2 lg:grid-cols-5" onSubmit={e=>{e.preventDefault();expenseMutation.mutate({expense_date:expense.expense_date,category:expense.category,description:expense.description,amount_cents:money(expense.amount),payment_method:expense.payment_method,shift_id:expense.shift_id||null,vehicle_id:null,notes:expense.notes});}}>
              <div><Label>Data</Label><Input type="date" value={expense.expense_date} onChange={e=>setExpense(v=>({...v,expense_date:e.target.value}))}/></div>
              <div><Label>Categoria</Label><select className="h-10 w-full rounded-md border bg-background px-3" value={expense.category} onChange={e=>setExpense(v=>({...v,category:e.target.value}))}><option value="fuel">Combustível</option><option value="toll">Pedágio</option><option value="meal">Alimentação</option><option value="parking">Estacionamento</option><option value="washing">Lavagem</option><option value="maintenance">Manutenção</option><option value="supplies">Suprimentos</option><option value="other">Outros</option></select></div>
              <div><Label>Valor (R$)</Label><Input value={expense.amount} onChange={e=>setExpense(v=>({...v,amount:e.target.value}))}/></div>
              <div><Label>Pagamento</Label><select className="h-10 w-full rounded-md border bg-background px-3" value={expense.payment_method} onChange={e=>setExpense(v=>({...v,payment_method:e.target.value}))}><option value="cash">Dinheiro</option><option value="debit">Débito</option><option value="credit">Crédito</option><option value="pix">Pix</option><option value="transfer">Transferência</option><option value="unknown">Não informado</option></select></div>
              <div><Label>Jornada (opcional)</Label><select className="h-10 w-full rounded-md border bg-background px-3" value={expense.shift_id} onChange={e=>setExpense(v=>({...v,shift_id:e.target.value}))}><option value="">Despesa avulsa</option>{(data?.shifts??[]).map((s:any)=><option key={s.id} value={s.id}>{s.service_date} · {s.title}</option>)}</select></div>
              <div className="sm:col-span-2 lg:col-span-5"><Label>Descrição/observação</Label><Input value={expense.description} onChange={e=>setExpense(v=>({...v,description:e.target.value}))}/></div>
              <div className="sm:col-span-2 lg:col-span-5"><Button type="submit" disabled={expenseMutation.isPending}>Salvar despesa</Button></div>
            </form></CardContent></Card>
            <Card><CardHeader><CardTitle>Despesas no período</CardTitle></CardHeader><CardContent><Table><TableHeader><TableRow><TableHead>Data</TableHead><TableHead>Categoria</TableHead><TableHead>Descrição</TableHead><TableHead>Valor</TableHead></TableRow></TableHeader><TableBody>{(data?.expenses??[]).map((x:any)=><TableRow key={x.id}><TableCell>{x.expense_date}</TableCell><TableCell>{x.category}</TableCell><TableCell>{x.description}</TableCell><TableCell>{centsToBRL(Number(x.amount_cents))}</TableCell></TableRow>)}</TableBody></Table></CardContent></Card>
          </TabsContent>
          <TabsContent value="vehicles" className="space-y-4">
            <Card><CardHeader><CardTitle className="flex items-center gap-2"><CarFront className="size-5"/>{vehicleId?"Editar veículo":"Cadastrar veículo e premissas"}</CardTitle></CardHeader><CardContent><form className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4" onSubmit={e=>{e.preventDefault();vehicleMutation.mutate({id:vehicleId??undefined,name:vehicle.name,vehicle_type:vehicle.vehicle_type,brand:vehicle.brand,model:vehicle.model,model_year:vehicle.model_year?Number(vehicle.model_year):null,plate:vehicle.plate,acquisition_value_cents:money(vehicle.acquisition),residual_value_cents:money(vehicle.residual),projected_lifetime_km:Number(vehicle.lifetime),annual_estimated_km:Number(vehicle.annual_km),fuel_consumption_km_per_unit:vehicle.fuel_consumption?Number(vehicle.fuel_consumption):null,fuel_unit_price_cents:vehicle.fuel_price?money(vehicle.fuel_price):null,notes:vehicle.notes,is_active:true},{onSuccess:()=>setVehicleId(null)});}}>
              <div><Label>Nome de identificação</Label><Input required value={vehicle.name} onChange={e=>setVehicle(v=>({...v,name:e.target.value}))}/></div>
              <div><Label>Tipo</Label><select className="h-10 w-full rounded-md border bg-background px-3" value={vehicle.vehicle_type} onChange={e=>setVehicle(v=>({...v,vehicle_type:e.target.value}))}><option value="car">Carro</option><option value="motorcycle">Moto</option><option value="van">Van</option><option value="truck">Caminhão</option><option value="bicycle">Bicicleta</option><option value="other">Outro</option></select></div>
              <div><Label>Marca</Label><Input value={vehicle.brand} onChange={e=>setVehicle(v=>({...v,brand:e.target.value}))}/></div><div><Label>Modelo</Label><Input value={vehicle.model} onChange={e=>setVehicle(v=>({...v,model:e.target.value}))}/></div>
              <div><Label>Ano</Label><Input type="number" value={vehicle.model_year} onChange={e=>setVehicle(v=>({...v,model_year:e.target.value}))}/></div><div><Label>Placa (opcional)</Label><Input value={vehicle.plate} onChange={e=>setVehicle(v=>({...v,plate:e.target.value}))}/></div>
              <div><Label>Valor de aquisição (R$)</Label><Input value={vehicle.acquisition} onChange={e=>setVehicle(v=>({...v,acquisition:e.target.value}))}/></div><div><Label>Valor residual (R$)</Label><Input value={vehicle.residual} onChange={e=>setVehicle(v=>({...v,residual:e.target.value}))}/></div>
              <div><Label>Vida útil projetada (km)</Label><Input type="number" min="1" value={vehicle.lifetime} onChange={e=>setVehicle(v=>({...v,lifetime:e.target.value}))}/></div><div><Label>KM estimados/ano</Label><Input type="number" min="1" value={vehicle.annual_km} onChange={e=>setVehicle(v=>({...v,annual_km:e.target.value}))}/></div>
              <div><Label>Consumo (km/l ou km/un.)</Label><Input type="number" step="0.001" value={vehicle.fuel_consumption} onChange={e=>setVehicle(v=>({...v,fuel_consumption:e.target.value}))}/></div><div><Label>Preço combustível (R$)</Label><Input value={vehicle.fuel_price} onChange={e=>setVehicle(v=>({...v,fuel_price:e.target.value}))}/></div>
              <div className="sm:col-span-2 lg:col-span-4"><Button type="submit" disabled={vehicleMutation.isPending}>{vehicleId?"Salvar alterações":"Salvar veículo"}</Button>{vehicleId&&<Button type="button" variant="outline" onClick={()=>{setVehicleId(null);setVehicle({name:"",vehicle_type:"car",brand:"",model:"",model_year:"",plate:"",acquisition:"0,00",residual:"0,00",lifetime:"150000",annual_km:"15000",fuel_consumption:"",fuel_price:"",notes:""});}}>Cancelar edição</Button>}</div>
            </form></CardContent></Card>
            <Card><CardHeader><CardTitle>{costItemId?"Editar componente de custo":"Adicionar componente de custo"}</CardTitle></CardHeader><CardContent><form className="grid gap-3 sm:grid-cols-2 lg:grid-cols-5" onSubmit={e=>{e.preventDefault();costItemMutation.mutate({id:costItemId??undefined,vehicle_id:costItem.vehicle_id,name:costItem.name,cost_type:costItem.cost_type,amount_cents:money(costItem.amount),interval_km:costItem.cost_type==="replacement_per_interval"?Number(costItem.interval_km):null,annual_amount_cents:["fixed_annual","financing","opportunity"].includes(costItem.cost_type)?money(costItem.annual_amount):null,notes:costItem.notes,is_active:true},{onSuccess:()=>setCostItemId(null)});}}><div><Label>Veículo</Label><select required className="h-10 w-full rounded-md border bg-background px-3" value={costItem.vehicle_id} onChange={e=>setCostItem(v=>({...v,vehicle_id:e.target.value}))}><option value="">Selecione</option>{(data?.vehicles??[]).map((v:any)=><option key={v.id} value={v.id}>{v.name}</option>)}</select></div><div><Label>Componente</Label><Input required value={costItem.name} onChange={e=>setCostItem(v=>({...v,name:e.target.value}))}/></div><div><Label>Tipo de custo</Label><select className="h-10 w-full rounded-md border bg-background px-3" value={costItem.cost_type} onChange={e=>setCostItem(v=>({...v,cost_type:e.target.value}))}><option value="variable_per_km">Variável por KM</option><option value="replacement_per_interval">Reposição por intervalo</option><option value="fixed_annual">Fixo anual</option><option value="financing">Financiamento (anual)</option><option value="opportunity">Custo de oportunidade (anual)</option></select></div><div><Label>{costItem.cost_type==="fixed_annual"||costItem.cost_type==="financing"||costItem.cost_type==="opportunity"?"Valor anual (R$)":"Valor (R$)"}</Label><Input value={costItem.cost_type==="fixed_annual"||costItem.cost_type==="financing"||costItem.cost_type==="opportunity"?costItem.annual_amount:costItem.amount} onChange={e=>setCostItem(v=>costItem.cost_type==="fixed_annual"||costItem.cost_type==="financing"||costItem.cost_type==="opportunity"?({...v,annual_amount:e.target.value}):({...v,amount:e.target.value}))}/></div>{costItem.cost_type==="replacement_per_interval"&&<div><Label>Intervalo (KM)</Label><Input type="number" min="1" value={costItem.interval_km} onChange={e=>setCostItem(v=>({...v,interval_km:e.target.value}))}/></div>}<div className="sm:col-span-2 lg:col-span-5"><Button type="submit" disabled={costItemMutation.isPending}>{costItemId?"Salvar alterações":"Adicionar componente"}</Button>{costItemId&&<Button type="button" variant="outline" onClick={()=>{setCostItemId(null);setCostItem({vehicle_id:"",name:"",cost_type:"fixed_annual",amount:"0,00",interval_km:"10000",annual_amount:"0,00",notes:""});}}>Cancelar edição</Button>}</div></form></CardContent></Card><Card><CardHeader><CardTitle>{platformForm.id?"Editar plataforma":"Plataformas de trabalho"}</CardTitle></CardHeader><CardContent><form className="mb-4 flex flex-wrap gap-2" onSubmit={e=>{e.preventDefault();platformMutation.mutate({id:platformForm.id||undefined,name:platformForm.name,is_active:true},{onSuccess:()=>setPlatformForm({id:"",name:""})});}}><Input required maxLength={80} placeholder="Nome da plataforma ou cliente" value={platformForm.name} onChange={e=>setPlatformForm(v=>({...v,name:e.target.value}))} className="min-w-56 flex-1"/><Button type="submit" disabled={platformMutation.isPending}>{platformForm.id?"Salvar":"Adicionar"}</Button>{platformForm.id&&<Button type="button" variant="outline" onClick={()=>setPlatformForm({id:"",name:""})}>Cancelar</Button>}</form><div className="divide-y">{(data?.platforms??[]).map((p:any)=><div key={p.id} className="flex items-center justify-between gap-2 py-2 text-sm"><span>{p.name}</span><div className="flex gap-1"><Button size="sm" variant="outline" onClick={()=>setPlatformForm({id:p.id,name:p.name})}><Pencil className="size-3"/></Button><Button size="sm" variant="outline" onClick={()=>platformMutation.mutate({id:p.id,name:p.name,is_active:false})}><Archive className="size-3"/></Button></div></div>)}</div></CardContent></Card><Card><CardHeader><CardTitle>Componentes ativos</CardTitle></CardHeader><CardContent><Table><TableHeader><TableRow><TableHead>Veículo</TableHead><TableHead>Componente</TableHead><TableHead>Tipo</TableHead><TableHead>Valor</TableHead></TableRow></TableHeader><TableBody>{(data?.costItems??[]).map((item:any)=><TableRow key={item.id}><TableCell>{(data?.vehicles??[]).find((v:any)=>v.id===item.vehicle_id)?.name??"—"}</TableCell><TableCell>{item.name}</TableCell><TableCell>{item.cost_type}</TableCell><TableCell>{centsToBRL(Number(item.annual_amount_cents??item.amount_cents))}</TableCell><TableCell><div className="flex gap-1"><Button size="sm" variant="outline" onClick={()=>{setCostItemId(item.id);setCostItem({vehicle_id:item.vehicle_id,name:item.name,cost_type:item.cost_type,amount:(Number(item.amount_cents)/100).toFixed(2).replace(".",","),interval_km:String(item.interval_km??10000),annual_amount:(Number(item.annual_amount_cents??0)/100).toFixed(2).replace(".",","),notes:item.notes??""});}}> <Pencil className="size-3"/> </Button><Button size="sm" variant="outline" onClick={()=>costItemMutation.mutate({id:item.id,vehicle_id:item.vehicle_id,name:item.name,cost_type:item.cost_type,amount_cents:Number(item.amount_cents),interval_km:item.interval_km,annual_amount_cents:item.annual_amount_cents,notes:item.notes??"",is_active:false})}><Archive className="size-3"/></Button></div></TableCell></TableRow>)}</TableBody></Table></CardContent></Card><Card><CardHeader><CardTitle>Veículos cadastrados</CardTitle></CardHeader><CardContent><Table><TableHeader><TableRow><TableHead>Veículo</TableHead><TableHead>Tipo</TableHead><TableHead>KM/ano</TableHead><TableHead>Vida útil (km)</TableHead><TableHead>Consumo</TableHead></TableRow></TableHeader><TableBody>{(data?.vehicles??[]).map((v:any)=><TableRow key={v.id}><TableCell>{v.name}</TableCell><TableCell>{v.vehicle_type}</TableCell><TableCell>{Number(v.annual_estimated_km).toLocaleString("pt-BR")}</TableCell><TableCell>{Number(v.projected_lifetime_km).toLocaleString("pt-BR")}</TableCell><TableCell>{v.fuel_consumption_km_per_unit ?? "—"}</TableCell><TableCell><div className="flex gap-1"><Button size="sm" variant="outline" onClick={()=>{setVehicleId(v.id);setVehicle({name:v.name,vehicle_type:v.vehicle_type,brand:v.brand??"",model:v.model??"",model_year:v.model_year?String(v.model_year):"",plate:v.plate??"",acquisition:(Number(v.acquisition_value_cents)/100).toFixed(2).replace(".",","),residual:(Number(v.residual_value_cents)/100).toFixed(2).replace(".",","),lifetime:String(v.projected_lifetime_km),annual_km:String(v.annual_estimated_km),fuel_consumption:v.fuel_consumption_km_per_unit?String(v.fuel_consumption_km_per_unit):"",fuel_price:v.fuel_unit_price_cents!=null?(Number(v.fuel_unit_price_cents)/100).toFixed(2).replace(".",","):"",notes:v.notes??""});}}> <Pencil className="size-3"/> </Button><Button size="sm" variant="outline" onClick={()=>vehicleMutation.mutate({id:v.id,name:v.name,vehicle_type:v.vehicle_type,brand:v.brand,model:v.model,model_year:v.model_year,plate:v.plate,acquisition_value_cents:Number(v.acquisition_value_cents),residual_value_cents:Number(v.residual_value_cents),projected_lifetime_km:Number(v.projected_lifetime_km),annual_estimated_km:Number(v.annual_estimated_km),fuel_consumption_km_per_unit:v.fuel_consumption_km_per_unit,fuel_unit_price_cents:v.fuel_unit_price_cents,notes:v.notes,is_active:false})}><Archive className="size-3"/></Button></div></TableCell></TableRow>)}</TableBody></Table></CardContent></Card>
          </TabsContent>
        </Tabs>
      </>}
    </div>
  </AppShell>;
}
