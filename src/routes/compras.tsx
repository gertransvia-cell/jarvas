import { confirmAction } from "@/lib/popup";
import { createFileRoute, Link } from "@tanstack/react-router";
import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { ArrowLeft, Plus, Pencil, Trash2, ShoppingCart, Check } from "lucide-react";
import { AppShell, useRequireUser } from "@/components/AppShell";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { AgendaForm } from "@/components/finance/AgendaForm";
import { getPersonalAgenda, savePersonalAgenda, checkAgendaItem, deletePersonalAgenda } from "@/lib/finance/agenda.functions";
import { groupShoppingItems, shoppingGroupTotalCents, type PersonalRecord } from "@/lib/finance/agenda-personal";
import { formatBRL } from "@/lib/finance/money";
import { todayBR } from "@/lib/finance/revenue";

export const Route = createFileRoute("/compras")({
  ssr: false,
  head: () => ({ meta: [{ title: "Lista de compras — JARVAS" }] }),
  component: ShoppingPage,
});

type LegacyShoppingItem = { first: string; second?: string; done?: boolean };

function ShoppingPage() {
  const user = useRequireUser();
  const fetchAgenda = useServerFn(getPersonalAgenda);
  const saveAgenda = useServerFn(savePersonalAgenda);
  const checkItem = useServerFn(checkAgendaItem);
  const removeAgenda = useServerFn(deletePersonalAgenda);
  const [form, setForm] = useState<{ date: string; initial?: PersonalRecord } | null>(null);
  const [error, setError] = useState("");
  const agenda = useQuery({
    queryKey: ["agenda-personal", user?.email],
    enabled: !!user,
    queryFn: async () => {
      const cloud = await fetchAgenda();
      const marker = "jarvas:shopping-cloud-migrated:" + (user?.email ?? "");
      if (!localStorage.getItem(marker)) {
        const shopping = (cloud.records ?? []).filter((record: PersonalRecord) => record.kind === "shopping");
        if (shopping.length === 0) {
          try {
            const legacy = JSON.parse(localStorage.getItem("axion:compras:" + user?.email) ?? "[]") as unknown;
            if (Array.isArray(legacy)) {
              const rows = legacy.filter((item): item is LegacyShoppingItem => !!item && typeof item === "object" && "first" in item && typeof item.first === "string" && item.first.trim().length > 0 && (!("second" in item) || typeof item.second === "string") && (!("done" in item) || typeof item.done === "boolean"));
              if (rows.length) {
                const items = rows.map(item => ({
                  key: crypto.randomUUID(),
                  description: [item.first.trim(), typeof item.second === "string" ? item.second.trim() : ""].filter(Boolean).join(" · "),
                  quantity: 1,
                  cents: 0,
                  store_name: "",
                }));
                const saved = await saveAgenda({ data: {
                  kind: "shopping", title: "Lista de compras importada", start_date: todayBR(), time: "",
                  description: "Lista recuperada do armazenamento local anterior.", recurrence: "none",
                  favorite: false, reminder: false, items,
                } });
                for (let index = 0; index < rows.length; index++) {
                  if (rows[index]?.done === true && items[index]) {
                    await checkItem({ data: { record_id: saved.id, occurrence_date: todayBR(), item_key: items[index]!.key, done: true } });
                  }
                }
              }
            }
          } catch {
            throw new Error("Não foi possível importar a lista de compras local.");
          }
        }
        localStorage.setItem(marker, "1");
        return await fetchAgenda();
      }
      return cloud;
    },
  });
  const lists = (agenda.data?.records ?? []).filter((record: PersonalRecord) => record.kind === "shopping");
  const checks = agenda.data?.checks ?? [];
  const onSaved = async () => { await agenda.refetch(); };
  async function toggle(record: PersonalRecord, key: string, done: boolean) {
    setError("");
    try {
      await checkItem({ data: { record_id: record.id, occurrence_date: record.start_date, item_key: key, done } });
      await agenda.refetch();
    } catch {
      setError("Não foi possível atualizar o item.");
    }
  }
  async function remove(record: PersonalRecord) {
    if (!(await confirmAction("Excluir esta lista de compras e todos os seus itens?"))) return;
    setError("");
    try { await removeAgenda({ data: { id: record.id } }); await agenda.refetch(); }
    catch { setError("Não foi possível excluir a lista."); }
  }

  return <AppShell active="agenda" user={user}>
    <div className="mx-auto max-w-5xl p-4 md:p-6 lg:p-8">
      <div className="mb-6 flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          <span className="grid size-11 place-items-center rounded-xl bg-primary/10 text-primary"><ShoppingCart className="size-5" /></span>
          <div><h1 className="text-2xl font-bold">Lista de compras</h1><p className="text-sm text-muted-foreground">Listas sincronizadas com a Agenda, agrupadas por loja e com subtotais.</p></div>
        </div>
        <div className="flex gap-2">
          <Button variant="outline" asChild><Link to="/agenda"><ArrowLeft className="mr-2 size-4" />Agenda</Link></Button>
          <Button onClick={() => setForm({ date: todayBR() })}><Plus className="mr-2 size-4" />Nova lista</Button>
        </div>
      </div>
      {error && <p role="alert" className="mb-4 text-sm text-destructive">{error}</p>}
      {agenda.isLoading && <p role="status" className="text-sm text-muted-foreground">Carregando listas…</p>}
      {agenda.isError && <p role="alert" className="rounded-xl border border-destructive/30 p-4 text-sm text-destructive">Não foi possível carregar as listas. <Button variant="link" onClick={() => void agenda.refetch()}>Tentar novamente</Button></p>}
      {!agenda.isLoading && !agenda.isError && lists.length === 0 && <div className="rounded-xl border border-dashed p-10 text-center"><ShoppingCart className="mx-auto mb-3 size-8 text-muted-foreground" /><p className="font-medium">Nenhuma lista de compras cadastrada.</p><p className="mt-1 text-sm text-muted-foreground">Crie uma lista e organize os itens por estabelecimento.</p><Button className="mt-4" onClick={() => setForm({ date: todayBR() })}><Plus className="mr-2 size-4" />Criar lista</Button></div>}
      <div className="space-y-4">
        {lists.map(record => {
          const groups = groupShoppingItems(record.items ?? []);
          const total = shoppingGroupTotalCents(record.items ?? []);
          const completed = (record.items ?? []).filter(item => checks.some((check) => check.record_id === record.id && check.occurrence_date === record.start_date && check.item_key === item.key && check.done)).length;
          return <article key={record.id} className="rounded-2xl border bg-card p-4 md:p-5">
            <div className="mb-4 flex flex-wrap items-start justify-between gap-3">
              <div><h2 className="text-lg font-semibold">{record.title}</h2><p className="text-xs text-muted-foreground">Data: {record.start_date.split("-").reverse().join("/")} · {completed}/{record.items.length} concluído(s)</p></div>
              <div className="flex items-center gap-1"><span className="mr-2 text-sm font-semibold">{formatBRL(total)}</span><Button size="icon" variant="ghost" aria-label="Editar lista" onClick={() => setForm({ date: record.start_date, initial: record })}><Pencil className="size-4" /></Button><Button size="icon" variant="ghost" aria-label="Excluir lista" onClick={() => void remove(record)}><Trash2 className="size-4" /></Button></div>
            </div>
            <div className="grid gap-3 md:grid-cols-2">
              {Object.entries(groups).map(([store, rows]) => <section key={store} className="rounded-xl border p-3">
                <div className="mb-2 flex items-center justify-between gap-2"><h3 className="text-sm font-semibold">{store}</h3><span className="text-xs text-muted-foreground">Subtotal {formatBRL(shoppingGroupTotalCents(rows))}</span></div>
                {rows.map(row => {
                  const done = checks.some((check: any) => check.record_id === record.id && check.occurrence_date === record.start_date && check.item_key === row.key && check.done);
                  return <label key={row.key} className="flex items-start gap-2 border-t py-2 text-sm first:border-0">
                    <Checkbox checked={done} onCheckedChange={value => void toggle(record, row.key, value === true)} className="mt-0.5" />
                    <span className={done ? "min-w-0 flex-1 line-through text-muted-foreground" : "min-w-0 flex-1"}>{row.description}<span className="block text-xs text-muted-foreground">{row.quantity} × {formatBRL(row.cents)} · {formatBRL(Math.round(row.quantity * row.cents))}</span></span>
                    {done && <Check className="size-4 text-success" />}
                  </label>;
                })}
              </section>)}
            </div>
          </article>;
        })}
      </div>
      {form && <AgendaForm date={form.date} initial={form.initial} defaultKind="shopping" onSaved={onSaved} onClose={() => setForm(null)} />}
    </div>
  </AppShell>;
}
