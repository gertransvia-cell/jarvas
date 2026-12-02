import { createFileRoute, Link } from "@tanstack/react-router";
import { useEffect, useMemo, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { Calculator, ChevronLeft, ChevronRight, Clock3, ContactRound, ShoppingCart, Plus, Pencil, Check, Star, Settings2, StickyNote } from "lucide-react";
import { AppShell, useRequireUser } from "@/components/AppShell";
import { Button } from "@/components/ui/button";
import { formatDateBR, formatBRL } from "@/lib/finance/money";
import { todayBR } from "@/lib/finance/revenue";
import { brasiliaHolidays, type AgendaItem } from "@/lib/finance/agenda";
import { Checkbox } from "@/components/ui/checkbox";
import { AgendaForm } from "@/components/finance/AgendaForm";
import { getPersonalAgenda, checkAgendaItem, getAgendaFinanceItems, getAgendaContractItems } from "@/lib/finance/agenda.functions";
import { getContractWorkspaces } from "@/lib/contracts/contracts.functions";
import { AGENDA_KINDS, groupShoppingItems, shoppingGroupTotalCents, personalOccurrences, type PersonalOccurrence, type PersonalRecord } from "@/lib/finance/agenda-personal";

export const Route = createFileRoute("/agenda")({
  ssr: false,
  head: () => ({
    meta: [
      { title: "Agenda Financeira — Axion" },
      { name: "description", content: "Calendário de Brasília com feriados, vencimentos, pagamentos e recebimentos por dia." },
      { property: "og:title", content: "Agenda Financeira — Axion" },
      { property: "og:description", content: "Feriados de Brasília e atividades do mês, organizadas por dia." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
  component: AgendaPage,
});

const WEEK = ["Dom", "Seg", "Ter", "Qua", "Qui", "Sex", "Sáb"];
const KIND = { feriado: "Feriado", vencimento: "Vencimento", pagamento: "Pagamento", recebimento: "Recebimento" };

function Activities({ items }: { items: AgendaItem[] }) {
  return <div className="divide-y">{items.map(it => (
    <div key={it.id} className="flex items-start gap-3 py-3 text-sm">
      <span className={`mt-1 size-2 shrink-0 rounded-full ${it.kind === "feriado" ? "bg-destructive" : it.done ? "bg-success" : "bg-primary"}`} />
      <div className="min-w-0 flex-1">
        <div className={`break-words font-semibold ${it.kind === "feriado" ? "text-destructive" : ""}`}>{it.title}</div>
        <div className="text-xs text-muted-foreground">{KIND[it.kind]}{it.kind === "vencimento" && it.done ? " · Concluído" : ""}</div>
        {it.detail && <p className="mt-1 whitespace-pre-wrap break-words text-muted-foreground">{it.detail}</p>}
      </div>
    </div>
  ))}</div>;
}

function PersonalActivities({items, checks, onCheck, onEdit}: {items:PersonalOccurrence[]; checks:{record_id:string;occurrence_date:string;item_key:string;done:boolean}[]; onCheck:(record:string,date:string,key:string,done:boolean)=>Promise<void>; onEdit:(record:PersonalRecord)=>void}) {
  const [pending,setPending] = useState<string | null>(null), [error,setError] = useState('');
  return <div className="divide-y">{items.map(it => {
    const groups = it.record.kind === 'shopping' ? groupShoppingItems(it.record.items) : {};
    return <div key={it.id} className="py-3 text-sm">
      <div className="flex items-start justify-between gap-2">
        <div className="min-w-0"><div className="break-words font-semibold">{it.title}</div><div className="flex items-center gap-1 text-xs text-muted-foreground">{it.record.favorite && <Star className="size-3 fill-primary text-primary" />}{it.reminderDays ? `Lembrete · em ${it.reminderDays} ${it.reminderDays === 1 ? 'dia' : 'dias'}` : `${it.record.kind === 'work' ? `Trabalho${it.record.time ? ` · ${it.record.time}${it.record.work_details?.end_time ? `–${it.record.work_details.end_time}` : ''}` : ''}` : `${AGENDA_KINDS[it.record.kind]}${it.record.time ? ` · ${it.record.time}` : ''}`}`}</div></div>
        {!(it.record.kind === "birthday" && it.record.contact_id) && <Button variant="ghost" size="icon" aria-label={`Editar ${it.title}`} onClick={() => onEdit(it.record)}><Pencil className="size-3.5" /></Button>}
      </div>
      {!it.reminderDays && <>
        {it.record.description && <p className="mt-1 whitespace-pre-wrap break-words text-muted-foreground">{it.record.description}</p>}
        {it.record.kind === 'shopping' ? Object.entries(groups).map(([store,rows]) => <section key={store} className="mt-3 rounded-lg border p-2">
          <div className="mb-2 flex items-center justify-between gap-2"><strong className="text-xs">{store}</strong><span className="text-xs text-muted-foreground">Subtotal previsto: {formatBRL(shoppingGroupTotalCents(rows))}</span></div>
          {rows.map(row => {
            const done = checks.some(c => c.record_id === it.record.id && c.occurrence_date === it.date && c.item_key === row.key && c.done);
            return <label key={row.key} className="mt-2 flex items-start gap-2">
              <Checkbox aria-label={row.description} checked={done} disabled={pending === row.key} onCheckedChange={async v => {setPending(row.key);setError('');try {await onCheck(it.record.id,it.date,row.key,v === true);} catch {setError('Não foi possível confirmar o item.');} finally {setPending(null);}}} className="mt-0.5 data-[state=checked]:bg-success data-[state=checked]:border-success" />
              <span className={`min-w-0 flex-1 break-words ${done ? 'line-through text-muted-foreground' : ''}`}>{row.description}<span className="block text-xs text-muted-foreground">{row.quantity} × {formatBRL(row.cents)} · Total {formatBRL(Math.round(row.quantity * row.cents))}</span></span>
              {done && <Check className="size-4 shrink-0 text-success" />}
            </label>;
          })}
        </section>) : it.record.items.map(row => {
          const done = checks.some(c => c.record_id === it.record.id && c.occurrence_date === it.date && c.item_key === row.key && c.done);
          return <label key={row.key} className="mt-3 flex items-start gap-2"><Checkbox aria-label={row.description} checked={done} disabled={pending === row.key} onCheckedChange={async v => {setPending(row.key);setError('');try {await onCheck(it.record.id,it.date,row.key,v === true);} catch {setError('Não foi possível confirmar o item.');} finally {setPending(null);}}} className="mt-0.5 data-[state=checked]:bg-success data-[state=checked]:border-success" /><span className={`min-w-0 flex-1 break-words ${done ? 'line-through text-muted-foreground' : ''}`}>{row.description}</span>{done && <Check className="size-4 shrink-0 text-success" />}</label>;
        })}
      </>}
    </div>;
  })}{error && <p role="alert" className="text-destructive">{error}</p>}</div>;
}
function shift(month: string, d: number) {
  const [y = 0, m = 1] = month.split("-").map(Number);
  const dt = new Date(Date.UTC(y, m - 1 + d, 1));
  return `${dt.getUTCFullYear()}-${String(dt.getUTCMonth() + 1).padStart(2, "0")}`;
}

function AgendaPage() {
  const user = useRequireUser();
  const today = todayBR();
  const [month, setMonth] = useState(today.slice(0, 7));
  const [selected, setSelected] = useState<string>(today);
  const [contractWorkspaceId, setContractWorkspaceId] = useState("");
  const [form, setForm] = useState<{date:string;initial?:PersonalRecord} | null>(null);
  const fetchFinance = useServerFn(getAgendaFinanceItems);
  const fetchContracts = useServerFn(getAgendaContractItems);
  const fetchPersonal = useServerFn(getPersonalAgenda);
  const listContractWorkspaces = useServerFn(getContractWorkspaces);
  const checkItem = useServerFn(checkAgendaItem);
  const contractWorkspaces = useQuery({ queryKey: ["contract-workspaces"], queryFn: () => listContractWorkspaces(), enabled: !!user });
  const activeContractWorkspaceId = contractWorkspaceId || (contractWorkspaces.data?.length === 1 ? contractWorkspaces.data[0].id : "");
  useEffect(() => {
    if (contractWorkspaces.data?.length === 1 && !contractWorkspaceId) setContractWorkspaceId(contractWorkspaces.data[0].id);
  }, [contractWorkspaces.data, contractWorkspaceId]);
  const finance = useQuery({ queryKey: ["agenda-finance", user?.email, month], queryFn: () => fetchFinance({ data: { period: month } }), enabled: !!user });
  const contracts = useQuery({
    queryKey: ["agenda-contracts", activeContractWorkspaceId, month],
    queryFn: () => fetchContracts({ data: { period: month, workspace_id: activeContractWorkspaceId } }),
    enabled: !!user && !!activeContractWorkspaceId,
  });
  const personal = useQuery({ queryKey: ["agenda-personal", user?.email], queryFn: () => fetchPersonal(), enabled: !!user });

  const items = useMemo<AgendaItem[]>(() => [
    ...brasiliaHolidays(Number(month.slice(0, 4))).filter(h => h.date.startsWith(month)),
    ...(finance.data ?? []),
    ...(contracts.data ?? []),
  ], [finance.data, contracts.data, month]);
  const personalRecords = useMemo(() => [...(personal.data?.records ?? []), ...(personal.data?.birthdays ?? [])], [personal.data]);
  const personalItems = useMemo(() => personalOccurrences(month, personalRecords), [month, personalRecords]);
  const onSaved = async () => { await personal.refetch(); };
  const onCheck = async (record_id:string,occurrence_date:string,item_key:string,done:boolean) => { await checkItem({data:{record_id,occurrence_date,item_key,done}}); await onSaved(); };
  const edit = (initial:PersonalRecord) => {setForm({date:selected ?? initial.start_date,initial});};

  const [y = 0, m = 1] = month.split("-").map(Number);
  const first = new Date(Date.UTC(y, m - 1, 1)).getUTCDay();
  const days = new Date(Date.UTC(y, m, 0)).getUTCDate();
  const cells: (string | null)[] = [...Array(first).fill(null), ...Array.from({ length: days }, (_, i) => `${month}-${String(i + 1).padStart(2, "0")}`)];
  const byDay = (d: string) => items.filter((i) => i.date === d);

  const loading = finance.isLoading || contracts.isLoading || personal.isLoading || contractWorkspaces.isLoading;
  const failed = finance.isError || contracts.isError || personal.isError || contractWorkspaces.isError;
  const openDay = (date: string) => { setSelected(date); };
  const label = new Intl.DateTimeFormat("pt-BR", { month: "long", year: "numeric", timeZone: "UTC" }).format(new Date(Date.UTC(y, m - 1, 1)));
  const year = Number(month.slice(0, 4));
  const selectedActivities = byDay(selected);
  const selectedHolidayItems = selectedActivities.filter(item => item.kind === "feriado");
  const selectedOtherItems = selectedActivities.filter(item => item.kind !== "feriado");
  const selectedPersonal = personalItems.filter(item => item.date === selected);

  return (
    <AppShell active="agenda" user={user}>
      <div className="p-4 md:p-6">
        <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
          <div><h1 className="text-2xl font-bold">Agenda</h1><p className="mt-1 text-sm text-muted-foreground">Calendário pessoal e financeiro</p></div>
          <div className="flex flex-wrap items-center gap-2">
            <Button onClick={() => setForm({date:selected})}><Plus className="mr-1 size-4" /> Novo evento</Button>
            <Link to="/contatos" className="inline-flex h-9 items-center gap-2 rounded-md border bg-background px-3 text-sm font-medium transition-colors hover:bg-accent"><ContactRound className="size-4" /> Contatos</Link>
            <details className="relative">
              <summary className="flex h-9 cursor-pointer list-none items-center gap-2 rounded-md border bg-background px-3 text-sm font-medium hover:bg-accent"><Settings2 className="size-4" /> Ferramentas</summary>
              <div className="absolute right-0 z-30 mt-2 w-72 rounded-xl border bg-card p-2 shadow-xl">
                <Link to="/relogio" className="flex items-center gap-2 rounded-lg px-3 py-2.5 text-sm hover:bg-accent"><Clock3 className="size-4" /> Relógio, alarmes e cronômetro</Link>
                <Link to="/calculadora" className="flex items-center gap-2 rounded-lg px-3 py-2.5 text-sm hover:bg-accent"><Calculator className="size-4" /> Calculadora científica e histórico</Link>
                <Link to="/compras" className="flex items-center gap-2 rounded-lg px-3 py-2.5 text-sm hover:bg-accent"><ShoppingCart className="size-4" /> Lista de compras</Link>
                <Link to="/notas" className="flex items-center gap-2 rounded-lg px-3 py-2.5 text-sm hover:bg-accent"><StickyNote className="size-4" /> Anotações</Link>
              </div>
            </details>
          </div>
        </div>

        {(contractWorkspaces.data?.length ?? 0) > 1 && <div className="mb-3 flex flex-wrap items-center gap-3 rounded-xl border bg-card p-3">
          <label htmlFor="agenda-contract-workspace" className="text-sm font-medium">Workspace dos contratos</label>
          <select id="agenda-contract-workspace" aria-label="Workspace dos contratos" value={activeContractWorkspaceId}
            onChange={event => setContractWorkspaceId(event.target.value)}
            className="h-9 min-w-56 rounded-md border bg-background px-3 text-sm">
            <option value="">Selecione o workspace</option>
            {contractWorkspaces.data?.map(workspace => <option key={workspace.id} value={workspace.id}>{workspace.name}</option>)}
          </select>
        </div>}
        {(contractWorkspaces.data?.length ?? 0) === 0 && !contractWorkspaces.isLoading && <p className="mb-3 text-sm text-muted-foreground">Nenhum workspace ativo disponível para compromissos contratuais.</p>}
        <div className="mb-4 flex flex-wrap items-center justify-between gap-3 rounded-xl border bg-card p-3">
          <div className="flex flex-wrap items-center gap-2">
            <Button variant="outline" size="icon" aria-label="Mês anterior" onClick={() => { const next = shift(month, -1); setMonth(next); if (!selected.startsWith(next)) setSelected(`${next}-01`); }}><ChevronLeft /></Button>
            <label className="sr-only" htmlFor="agenda-month">Mês</label>
            <select id="agenda-month" aria-label="Selecionar mês" className="h-9 rounded-md border bg-background px-2 text-sm" value={month.slice(5,7)} onChange={event => {const next = `${month.slice(0,4)}-${event.target.value}`;setMonth(next);setSelected(`${next}-01`);}}>
              {Array.from({length:12},(_,index)=>String(index+1).padStart(2,"0")).map((value,index)=><option key={value} value={value}>{new Intl.DateTimeFormat("pt-BR",{month:"long",timeZone:"UTC"}).format(new Date(Date.UTC(2026,index,1)))}</option>)}
            </select>
            <label className="sr-only" htmlFor="agenda-year">Ano</label>
            <select id="agenda-year" aria-label="Selecionar ano" className="h-9 rounded-md border bg-background px-2 text-sm tabular-nums" value={month.slice(0,4)} onChange={event=>{const next=`${event.target.value}-${month.slice(5,7)}`;setMonth(next);setSelected(`${next}-01`);}}>
              {Array.from({length:16},(_,index)=>year-5+index).map(value=><option key={value} value={value}>{value}</option>)}
            </select>
            <Button variant="outline" onClick={()=>{setMonth(today.slice(0,7));setSelected(today);}}>Hoje</Button>
            <Button variant="outline" size="icon" aria-label="Próximo mês" onClick={()=>{const next=shift(month,1);setMonth(next);if(!selected.startsWith(next))setSelected(`${next}-01`);}}><ChevronRight /></Button>
          </div>
          <span className="text-sm text-muted-foreground capitalize">{label}</span>
        </div>

        {loading && <p className="mb-3 text-sm text-muted-foreground" role="status">Carregando atividades…</p>}
        {failed && <p role="alert" className="mb-3 text-sm text-destructive">Não foi possível carregar todos os registros. <Button variant="link" onClick={()=>{void finance.refetch();void personal.refetch();void contractWorkspaces.refetch();if(activeContractWorkspaceId)void contracts.refetch();}}>Tentar novamente</Button></p>}

        <div className="grid items-start gap-4 xl:grid-cols-[minmax(0,1.7fr)_minmax(320px,0.9fr)]">
          <section className="min-w-0 rounded-xl border bg-card p-2 sm:p-3" aria-label="Calendário mensal">
            <div className="grid grid-cols-7 gap-1 text-xs">
              {WEEK.map(w=><div key={w} className="py-2 text-center font-semibold text-muted-foreground">{w}</div>)}
              {cells.map((d,i)=>{
                if(!d)return <div key={`empty-${i}`} className="min-h-24 rounded-lg bg-muted/20 sm:min-h-28"/>;
                const dayItems=byDay(d),holiday=dayItems.some(it=>it.kind==="feriado"),dayPersonal=personalItems.filter(it=>it.date===d);
                const all=[...dayItems.filter(it=>it.kind!=="feriado"),...dayPersonal];
                return <button key={d} type="button" onClick={()=>openDay(d)} aria-label={`${formatDateBR(d)} · ${all.length+dayItems.filter(it=>it.kind==="feriado").length} atividade(s)`} aria-pressed={selected===d} aria-current={d===today?"date":undefined}
                  className={`flex min-h-24 min-w-0 flex-col items-stretch gap-1 overflow-hidden rounded-lg border p-1.5 text-left text-xs transition-colors sm:min-h-28 sm:p-2 ${selected===d?"border-primary bg-accent ring-1 ring-primary/30":holiday?"border-destructive/40 bg-danger-soft/40 hover:bg-danger-soft":"border-border bg-background hover:bg-accent/60"} ${d===today?"ring-2 ring-primary ring-inset":""}`}>
                  <div className="flex items-center justify-between gap-1 font-semibold"><span>{Number(d.slice(8))}</span>{d===today&&<span className="text-[9px] text-primary">Hoje</span>}</div>
                  <div className="flex flex-wrap gap-1">
                    {holiday&&<span className="size-1.5 rounded-full bg-destructive" title="Feriado"/>}
                    {dayItems.some(it=>it.kind==="vencimento")&&<span className="size-1.5 rounded-full bg-amber-500" title="Vencimento"/>}
                    {dayItems.some(it=>it.kind==="pagamento"||it.kind==="recebimento")&&<span className="size-1.5 rounded-full bg-emerald-500" title="Pagamento/recebimento"/>}
                    {dayPersonal.length>0&&<span className="size-1.5 rounded-full bg-primary" title="Compromisso pessoal"/>}
                  </div>
                  {all.slice(0,2).map(it=><div key={it.id} className="truncate text-[10px] leading-tight text-foreground">{it.title}</div>)}
                  {all.length>2&&<div className="text-[10px] text-muted-foreground">+{all.length-2}</div>}
                </button>;
              })}
            </div>
          </section>

          <aside className="min-w-0 rounded-xl border bg-card p-4 sm:p-5" aria-label="Compromissos do dia selecionado">
            <div className="flex items-start justify-between gap-3 border-b pb-3">
              <div><h2 className="text-lg font-bold">{formatDateBR(selected)}</h2><p className="text-xs capitalize text-muted-foreground">{new Intl.DateTimeFormat("pt-BR",{weekday:"long",timeZone:"UTC"}).format(new Date(`${selected}T12:00:00Z`))} · {selectedActivities.length+selectedPersonal.length} registro(s)</p></div>
              <Button size="icon" variant="outline" aria-label="Adicionar evento neste dia" title="Adicionar evento neste dia" onClick={()=>setForm({date:selected})}><Plus className="size-4"/></Button>
            </div>
            <div className="mt-3 space-y-3">
              {selectedHolidayItems.map(item=><div key={item.id} className="rounded-lg border border-destructive/30 bg-danger-soft/40 p-3"><div className="text-xs font-semibold text-destructive">Feriado</div><div className="mt-1 text-sm font-semibold">{item.title}</div></div>)}
              <Activities items={selectedOtherItems}/>
              <PersonalActivities items={selectedPersonal} checks={personal.data?.checks??[]} onCheck={onCheck} onEdit={edit}/>
              {!loading&&!failed&&selectedHolidayItems.length===0&&selectedOtherItems.length===0&&selectedPersonal.length===0&&<p className="rounded-lg border border-dashed py-10 text-center text-sm text-muted-foreground">Nenhum compromisso nesta data.</p>}
            </div>
          </aside>
        </div>
        {form&&<AgendaForm date={form.date} initial={form.initial} onSaved={onSaved} onClose={()=>setForm(null)}/>}
      </div>
    </AppShell>
  );}
