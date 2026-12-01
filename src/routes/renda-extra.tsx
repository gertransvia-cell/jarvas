import { createFileRoute } from "@tanstack/react-router";
import { useServerFn } from "@tanstack/react-start";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useMemo, useState } from "react";
import { toast } from "sonner";
import { AppShell, useRequireUser } from "@/components/AppShell";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Bar, BarChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis, Line, LineChart } from "recharts";
import { Coins, Gauge, Clock3, TrendingUp, Truck, Wallet } from "lucide-react";
import { brlToCents, calculateShiftProfit, calculateVehicleCost, centsToBRL } from "@/lib/finance/extra-income";
import { createExtraIncomeExpense, getExtraIncomeData, markExtraIncomeShiftPaid, saveExtraIncomeShift, saveExtraIncomeVehicle } from "@/lib/finance/extra-income.functions";

export const Route = createFileRoute("/renda-extra")({ ssr: false, component: ExtraIncomePage });

const today = () => new Date().toLocaleDateString("sv-SE", { timeZone: "America/Sao_Paulo" });
const firstDay = () => today().slice(0, 8) + "01";
const moneyInput = (value: number) => (value / 100).toFixed(2).replace(".", ",");
const platforms = ["Mercado Livre","Amazon","Shopee","Uber","99 Pop","Particular","Outro"] as const;

function ExtraIncomePage() {
  const user = useRequireUser();
  const queryClient = useQueryClient();
  const [tab, setTab] = useState("overview");
  const [from, setFrom] = useState(firstDay());
  const [to, setTo] = useState(today());
  const [platform, setPlatform] = useState<(typeof platforms)[number]>("Mercado Livre");
  const [date, setDate] = useState(today());
  const [km, setKm] = useState("0");
  const [hours, setHours] = useState("0");
  const [gross, setGross] = useState("0,00");
  const [direct, setDirect] = useState("0,00");
  const [packages, setPackages] = useState("0");
  const [vehicle, setVehicle] = useState({
    vehicle_name: "", annual_estimated_km: "15000", fuel_price: "5,10", fuel_consumption_kml: "12",
    oil_interval: "6000", oil_cost: "300,00", tire_interval: "40000", tire_cost: "1200,00",
    ipva: "1500,00", licensing: "140,00", insurance: "2000,00", maintenance: "1500,00",
    wash: "600,00", extra: "0,00", purchase: "50000,00", residual: "40000,00", years: "5",
  });
  const [expense, setExpense] = useState({ date: today(), category: "Combustível", amount: "0,00", method: "Pix", description: "" });
  const load = useServerFn(getExtraIncomeData);
  const saveShift = useServerFn(saveExtraIncomeShift);
  const saveVehicle = useServerFn(saveExtraIncomeVehicle);
  const addExpense = useServerFn(createExtraIncomeExpense);
  const markPaid = useServerFn(markExtraIncomeShiftPaid);
  const query = useQuery({ queryKey: ["extra-income", from, to], queryFn: () => load({ data: { from, to } }), enabled: !!user });
  const refresh = () => queryClient.invalidateQueries({ queryKey: ["extra-income"] });
  const shiftMutation = useMutation({ mutationFn: saveShift, onSuccess: () => { toast.success("Rota salva."); refresh(); }, onError: e => toast.error(e.message) });
  const vehicleMutation = useMutation({ mutationFn: saveVehicle, onSuccess: () => { toast.success("Parâmetros do veículo salvos."); refresh(); }, onError: e => toast.error(e.message) });
  const expenseMutation = useMutation({ mutationFn: addExpense, onSuccess: () => { toast.success("Despesa registrada."); refresh(); }, onError: e => toast.error(e.message) });
  const paidMutation = useMutation({ mutationFn: markPaid, onSuccess: () => { toast.success("Receita consolidada em Receitas."); refresh(); }, onError: e => toast.error(e.message) });
  const rows = query.data?.shifts ?? [];
  const expenses = query.data?.expenses ?? [];
  const currentCost = query.data?.vehicles?.[0]?.calculated_cost_per_km_cents ?? 0;
  const summary = useMemo(() => rows.reduce((acc: any, row: any) => ({
    gross: acc.gross + Number(row.gross_cents), expenses: acc.expenses + Number(row.direct_expenses_cents) + Number(row.vehicle_cost_cents),
    net: acc.net + Number(row.net_profit_cents), hours: acc.hours + Number(row.hours_worked), km: acc.km + Number(row.km_driven),
  }), { gross: 0, expenses: 0, net: 0, hours: 0, km: 0 }), [rows]);
  const byPlatform = useMemo(() => platforms.slice(0, 6).map(name => {
    const group = rows.filter((r: any) => r.platform === name);
    return { platform: name, lucro: group.reduce((s: number,r: any)=>s+Number(r.net_profit_cents),0)/100, bruto: group.reduce((s: number,r: any)=>s+Number(r.gross_cents),0)/100 };
  }), [rows]);
  const byDate = useMemo(() => [...new Set(rows.map((r: any)=>r.date))].sort().map(day => ({
    date: day.slice(5), faturamento: rows.filter((r: any)=>r.date===day).reduce((s: number,r: any)=>s+Number(r.gross_cents),0)/100,
    custos: rows.filter((r: any)=>r.date===day).reduce((s: number,r: any)=>s+Number(r.direct_expenses_cents)+Number(r.vehicle_cost_cents),0)/100,
  })), [rows]);
  const vehicleInput = () => ({
    vehicle_name: vehicle.vehicle_name, annual_estimated_km: Number(vehicle.annual_estimated_km),
    fuel_price_cents: brlToCents(vehicle.fuel_price), fuel_consumption_kml: Number(vehicle.fuel_consumption_kml),
    oil_change_interval_km: Number(vehicle.oil_interval), oil_change_cost_cents: brlToCents(vehicle.oil_cost),
    tire_change_interval_km: Number(vehicle.tire_interval), tire_change_cost_cents: brlToCents(vehicle.tire_cost),
    annual_ipva_cents: brlToCents(vehicle.ipva), annual_licensing_dpvat_cents: brlToCents(vehicle.licensing),
    annual_insurance_cents: brlToCents(vehicle.insurance), annual_maintenance_cents: brlToCents(vehicle.maintenance),
    annual_wash_cents: brlToCents(vehicle.wash), annual_extra_cents: brlToCents(vehicle.extra),
    purchase_value_cents: brlToCents(vehicle.purchase), fipe_or_residual_cents: brlToCents(vehicle.residual),
    depreciation_years: Number(vehicle.years),
  });
  let preview = 0;
  try { preview = calculateVehicleCost(vehicleInput()).total_cents_per_km; } catch { /* inputs still being edited */ }
  const changeVehicle = (key: keyof typeof vehicle, value: string) => setVehicle(v => ({ ...v, [key]: value }));
  if (!user) return null;
  return <AppShell user={user} active="renda-extra">
    <div className="mx-auto max-w-7xl space-y-6 p-4 md:p-7">
      <div className="flex flex-wrap items-end justify-between gap-3"><div><p className="text-sm text-muted-foreground">Controle financeiro · Operação</p><h1 className="text-3xl font-semibold tracking-tight">Renda Extra</h1><p className="mt-1 text-sm text-muted-foreground">Rotas, entregas e rentabilidade real por aplicativo.</p></div><div className="flex gap-2"><Input aria-label="Data inicial" type="date" value={from} onChange={e=>setFrom(e.target.value)} className="w-36"/><Input aria-label="Data final" type="date" value={to} onChange={e=>setTo(e.target.value)} className="w-36"/></div></div>
      <Tabs value={tab} onValueChange={setTab}>
        <TabsList className="flex h-auto flex-wrap"><TabsTrigger value="overview">Visão geral</TabsTrigger><TabsTrigger value="routes">Rotas e entregas</TabsTrigger><TabsTrigger value="expenses">Despesas</TabsTrigger><TabsTrigger value="vehicle">Custo do veículo</TabsTrigger></TabsList>
        <TabsContent value="overview" className="space-y-5">
          <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-5">
            {[
              ["Faturamento bruto",summary.gross,TrendingUp],["Custos operacionais",summary.expenses,Coins],["Lucro líquido real",summary.net,Wallet],["Média por hora",summary.hours?summary.net/summary.hours:0,Clock3],["Média por KM",summary.km?summary.net/summary.km:0,Gauge],
            ].map(([label,value,Icon]: any)=><Card key={label}><CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2"><CardTitle className="text-sm font-medium text-muted-foreground">{label}</CardTitle><Icon className="size-4 text-muted-foreground"/></CardHeader><CardContent><div className="text-2xl font-semibold tabular-nums">{centsToBRL(value as number)}</div></CardContent></Card>)}
          </div>
          <div className="grid gap-4 lg:grid-cols-2">
            <Card><CardHeader><CardTitle>Rendimento por aplicativo</CardTitle></CardHeader><CardContent className="h-72"><ResponsiveContainer width="100%" height="100%"><BarChart data={byPlatform}><CartesianGrid strokeDasharray="3 3"/><XAxis dataKey="platform"/><YAxis/><Tooltip formatter={(v:any)=>centsToBRL(Number(v)*100)}/><Bar dataKey="bruto" name="Bruto" fill="hsl(var(--chart-1))"/><Bar dataKey="lucro" name="Lucro" fill="hsl(var(--chart-2))"/></BarChart></ResponsiveContainer></CardContent></Card>
            <Card><CardHeader><CardTitle>Faturamento vs. custos por dia</CardTitle></CardHeader><CardContent className="h-72"><ResponsiveContainer width="100%" height="100%"><LineChart data={byDate}><CartesianGrid strokeDasharray="3 3"/><XAxis dataKey="date"/><YAxis/><Tooltip formatter={(v:any)=>centsToBRL(Number(v)*100)}/><Line type="monotone" dataKey="faturamento" stroke="hsl(var(--chart-1))" name="Faturamento"/><Line type="monotone" dataKey="custos" stroke="hsl(var(--chart-3))" name="Custos"/></LineChart></ResponsiveContainer></CardContent></Card>
          </div>
        </TabsContent>
        <TabsContent value="routes" className="space-y-4">
          <Card><CardHeader><CardTitle className="flex items-center gap-2"><Truck className="size-5"/>Registrar rota / entrega</CardTitle></CardHeader><CardContent><form className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4" onSubmit={e=>{e.preventDefault();shiftMutation.mutate({data:{date,platform,packages_count:Number(packages),stops_count:0,km_driven:Number(km),hours_worked:Number(hours),gross_cents:brlToCents(gross),direct_expenses_cents:brlToCents(direct),status:"concluida",notes:""}});}}>
            <div className="space-y-1"><Label>Plataforma</Label><select className="h-10 w-full rounded-md border bg-background px-3" value={platform} onChange={e=>setPlatform(e.target.value as any)}>{platforms.map(p=><option key={p}>{p}</option>)}</select></div>
            <div className="space-y-1"><Label>Data</Label><Input type="date" value={date} onChange={e=>setDate(e.target.value)}/></div>
            <div className="space-y-1"><Label>Pacotes</Label><Input type="number" min="0" value={packages} onChange={e=>setPackages(e.target.value)}/></div>
            <div className="space-y-1"><Label>KM rodado</Label><Input type="number" min="0" step="0.1" value={km} onChange={e=>setKm(e.target.value)}/></div>
            <div className="space-y-1"><Label>Horas trabalhadas</Label><Input type="number" min="0" step="0.25" value={hours} onChange={e=>setHours(e.target.value)}/></div>
            <div className="space-y-1"><Label>Valor bruto (R$)</Label><Input value={gross} onChange={e=>setGross(e.target.value)}/></div>
            <div className="space-y-1"><Label>Despesas diretas (R$)</Label><Input value={direct} onChange={e=>setDirect(e.target.value)}/></div>
            <div className="flex items-end"><Button type="submit" disabled={shiftMutation.isPending} className="w-full">Salvar rota</Button></div>
          </form></CardContent></Card>
          <Card><CardHeader><CardTitle>Rotas no período</CardTitle></CardHeader><CardContent><Table><TableHeader><TableRow><TableHead>Data</TableHead><TableHead>Plataforma</TableHead><TableHead>KM</TableHead><TableHead>Bruto</TableHead><TableHead>Lucro líquido</TableHead><TableHead>Status</TableHead><TableHead/></TableRow></TableHeader><TableBody>{rows.map((r:any)=><TableRow key={r.id}><TableCell>{r.date}</TableCell><TableCell>{r.platform}</TableCell><TableCell>{r.km_driven}</TableCell><TableCell>{centsToBRL(r.gross_cents)}</TableCell><TableCell>{centsToBRL(r.net_profit_cents)}</TableCell><TableCell>{r.status}</TableCell><TableCell>{r.status!=="paga"&&<Button size="sm" variant="outline" onClick={()=>paidMutation.mutate({data:{id:r.id,payment_date:today()}})}>Marcar paga</Button>}</TableCell></TableRow>)}{!rows.length&&<TableRow><TableCell colSpan={7} className="text-center text-muted-foreground">Nenhuma rota neste período.</TableCell></TableRow>}</TableBody></Table></CardContent></Card>
        </TabsContent>
        <TabsContent value="expenses" className="space-y-4"><Card><CardHeader><CardTitle>Registrar despesa operacional</CardTitle></CardHeader><CardContent><form className="grid gap-3 sm:grid-cols-2 lg:grid-cols-5" onSubmit={e=>{e.preventDefault();expenseMutation.mutate({data:{date:expense.date,category:expense.category as any,description:expense.description,amount_cents:brlToCents(expense.amount),payment_method:expense.method as any,shift_id:null}});}}><div><Label>Data</Label><Input type="date" value={expense.date} onChange={e=>setExpense(v=>({...v,date:e.target.value}))}/></div><div><Label>Categoria</Label><select className="h-10 w-full rounded-md border bg-background px-3" value={expense.category} onChange={e=>setExpense(v=>({...v,category:e.target.value}))}>{["Combustível","Alimentação","Pedágio","Lavagem","Manutenção","Outros"].map(x=><option key={x}>{x}</option>)}</select></div><div><Label>Valor (R$)</Label><Input value={expense.amount} onChange={e=>setExpense(v=>({...v,amount:e.target.value}))}/></div><div><Label>Pagamento</Label><select className="h-10 w-full rounded-md border bg-background px-3" value={expense.method} onChange={e=>setExpense(v=>({...v,method:e.target.value}))}>{["Dinheiro","Débito","Crédito","Pix"].map(x=><option key={x}>{x}</option>)}</select></div><div><Label>Descrição</Label><Input value={expense.description} onChange={e=>setExpense(v=>({...v,description:e.target.value}))}/></div><div className="sm:col-span-2 lg:col-span-5"><Button type="submit" disabled={expenseMutation.isPending}>Registrar saída</Button></div></form></CardContent></Card><Card><CardHeader><CardTitle>Despesas do período</CardTitle></CardHeader><CardContent><Table><TableHeader><TableRow><TableHead>Data</TableHead><TableHead>Categoria</TableHead><TableHead>Descrição</TableHead><TableHead>Pagamento</TableHead><TableHead>Valor</TableHead></TableRow></TableHeader><TableBody>{expenses.map((e:any)=><TableRow key={e.id}><TableCell>{e.date}</TableCell><TableCell>{e.category}</TableCell><TableCell>{e.description}</TableCell><TableCell>{e.payment_method}</TableCell><TableCell>{centsToBRL(e.amount_cents)}</TableCell></TableRow>)}</TableBody></Table></CardContent></Card></TabsContent>
        <TabsContent value="vehicle" className="space-y-4"><Card><CardHeader><CardTitle className="flex items-center gap-2"><Gauge className="size-5"/>Calculadora de custo por KM</CardTitle><p className="text-sm text-muted-foreground">Valores em reais; o cálculo interno utiliza centavos e rateio anual.</p></CardHeader><CardContent><div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
          {([
            ["vehicle_name","Veículo"],["annual_estimated_km","KM anual"],["fuel_price","Preço litro (R$)"],["fuel_consumption_kml","Consumo (km/l)"],["oil_interval","Intervalo óleo (km)"],["oil_cost","Troca óleo (R$)"],["tire_interval","Durabilidade pneus (km)"],["tire_cost","Troca pneus (R$)"],["ipva","IPVA anual (R$)"],["licensing","Licenciamento (R$)"],["insurance","Seguro anual (R$)"],["maintenance","Manutenção anual (R$)"],["wash","Lavagens anuais (R$)"],["extra","Outros anuais (R$)"],["purchase","Valor pago (R$)"],["residual","Valor residual (R$)"],["years","Depreciação (anos)"],
          ] as [keyof typeof vehicle,string][]).map(([key,label])=><div key={key} className="space-y-1"><Label>{label}</Label><Input value={vehicle[key]} onChange={e=>changeVehicle(key,e.target.value)}/></div>)}
        </div><div className="mt-5 flex flex-wrap items-center justify-between gap-4 rounded-xl border bg-muted/30 p-4"><div><p className="text-sm text-muted-foreground">Custo estimado por KM</p><p className="text-3xl font-semibold">{centsToBRL(preview)}</p></div><Button onClick={()=>vehicleMutation.mutate({data:vehicleInput()})} disabled={vehicleMutation.isPending}>Salvar parâmetros</Button></div></CardContent></Card></TabsContent>
      </Tabs>
      {query.isError&&<p role="alert" className="text-sm text-destructive">{(query.error as Error).message}</p>}
      {query.isLoading&&<p className="text-sm text-muted-foreground">Carregando dados...</p>}
    </div>
  </AppShell>;
}
