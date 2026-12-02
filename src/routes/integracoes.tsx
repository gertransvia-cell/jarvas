import { createFileRoute, Link } from "@tanstack/react-router";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { useServerFn } from "@tanstack/react-start";
import { Activity, ArrowUpRight, Database, Landmark, LockKeyhole, PlugZap, RefreshCw, RotateCw } from "lucide-react";
import { toast } from "sonner";
import { AppShell, useRequireUser } from "@/components/AppShell";
import { Button } from "@/components/ui/button";
import { getOpenFinanceOverview, syncOpenFinanceWorkspace } from "@/lib/finance/open-finance.functions";

export const Route = createFileRoute("/integracoes")({ ssr: false, component: IntegrationsPage });

function IntegrationsPage() {
  const user = useRequireUser();
  const overviewFn = useServerFn(getOpenFinanceOverview);
  const syncFn = useServerFn(syncOpenFinanceWorkspace);
  const queryClient = useQueryClient();
  const overview = useQuery({ queryKey: ["integrations", "pluggy"], queryFn: () => overviewFn(), enabled: !!user });
  const [syncing, setSyncing] = useState(false);

  async function syncNow() {
    setSyncing(true);
    try {
      const result = await syncFn();
      await Promise.all([overview.refetch(), queryClient.invalidateQueries({ queryKey: ["finances"] })]);
      if (result.errors.length) toast.warning("Sincronização concluída com avisos: " + result.errors.join("; "));
      else toast.success(`Sincronização concluída: ${result.accounts} contas, ${result.transactions} transações e ${result.invoices} faturas.`);
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Falha ao sincronizar Open Finance.");
    } finally { setSyncing(false); }
  }
  return <AppShell active="integracoes" user={user}>
    <div className="mx-auto max-w-6xl space-y-6 p-4 md:p-8">
      <header className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <div className="flex items-center gap-2"><PlugZap className="size-6 text-primary"/><h1 className="text-2xl font-semibold">Integrações</h1></div>
          <p className="mt-1 text-sm text-muted-foreground">Conexões externas, credenciais e serviços utilizados pelo Jarvas.</p>
        </div>
        <Button variant="outline" onClick={() => void overview.refetch()} disabled={overview.isFetching}>
          <RefreshCw className="mr-2 size-4"/>Atualizar status
        </Button>
      </header>

      <section className="rounded-2xl border bg-card p-5">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <div className="grid size-11 place-items-center rounded-xl bg-primary/10 text-primary"><Landmark className="size-5"/></div>
            <div><h2 className="font-semibold">Open Finance · Pluggy</h2><p className="text-sm text-muted-foreground">Conexões bancárias e cartões das aplicações Meu Pluggy 01 e 02.</p></div>
          </div>
          <div className="flex gap-2"><Button variant="outline" onClick={()=>void syncNow()} disabled={syncing}><RotateCw className="mr-2 size-4"/>{syncing?"Sincronizando…":"Sincronizar agora"}</Button><Link to="/configuracoes/open-finance"><Button>Gerenciar conexão <ArrowUpRight className="ml-2 size-4"/></Button></Link></div>
        </div>
        {overview.isLoading ? <p className="mt-4 text-sm text-muted-foreground">Consultando conexões…</p> :
          overview.isError ? <p className="mt-4 text-sm text-destructive">{overview.error.message}</p> :
          <div className="mt-4 grid gap-3 md:grid-cols-2">
            {(overview.data?.slots ?? []).map(slot => (
              <div key={slot.slot} className="rounded-xl border p-4">
                <div className="flex items-center justify-between gap-2">
                  <h3 className="font-medium">Meu Pluggy {slot.slot === "primary" ? "01" : "02"}</h3>
                  <span className="rounded-full bg-muted px-2.5 py-1 text-xs">{slot.configured ? "Credenciais configuradas" : "Não configurado"}</span>
                </div>
                <p className="mt-2 text-sm text-muted-foreground">{slot.connections.length} conexão(ões) bancária(s)</p>
                {slot.connections.length > 0 && <ul className="mt-2 space-y-1 text-sm">{slot.connections.map((connection:{name:string;status:string;lastSyncAt:string|null;lastError:string|null},i:number)=><li key={connection.name + i}>• {connection.name} · {connection.status === "active" ? "Ativa" : connection.status}</li>)}</ul>}
                {slot.updatedAt && <p className="mt-2 text-xs text-muted-foreground">Credenciais atualizadas em {new Date(slot.updatedAt).toLocaleDateString("pt-BR")}</p>}{slot.connections.some((connection:{lastSyncAt:string|null})=>connection.lastSyncAt) && <p className="mt-1 text-xs text-muted-foreground">Última sincronização: {new Date(slot.connections.find((connection:{lastSyncAt:string|null})=>connection.lastSyncAt)!.lastSyncAt!).toLocaleString("pt-BR")}</p>}{slot.connections.some((connection:{lastError:string|null})=>connection.lastError) && <p className="mt-1 text-xs text-destructive">{slot.connections.find((connection:{lastError:string|null})=>connection.lastError)!.lastError}</p>}
              </div>
            ))}
          </div>}
      </section>

      <section className="grid gap-4 md:grid-cols-2">
        <article className="rounded-2xl border bg-card p-5">
          <div className="flex items-center gap-3"><Database className="size-5 text-primary"/><h2 className="font-semibold">BrasilAPI</h2></div>
          <p className="mt-2 text-sm text-muted-foreground">Consultas públicas de CNPJ e CEP utilizadas no Cadastro Central. Não exige credenciais próprias.</p>
          <span className="mt-3 inline-flex rounded-full bg-muted px-2.5 py-1 text-xs">Serviço público · sem chave</span>
        </article>
        <article className="rounded-2xl border bg-card p-5">
          <div className="flex items-center gap-3"><LockKeyhole className="size-5 text-primary"/><h2 className="font-semibold">Nuvem · Supabase Storage</h2></div>
          <p className="mt-2 text-sm text-muted-foreground">Cofre pessoal com criptografia no cliente, metadados cifrados e armazenamento privado.</p>
          <Link to="/nuvem" className="mt-3 inline-flex text-sm font-medium text-primary hover:underline">Abrir Nuvem <ArrowUpRight className="ml-1 size-4"/></Link>
        </article>
        <article className="rounded-2xl border bg-card p-5">
          <div className="flex items-center gap-3"><Activity className="size-5 text-primary"/><h2 className="font-semibold">Serviços fiscais</h2></div>
          <p className="mt-2 text-sm text-muted-foreground">Leitura e processamento de documentos fiscais e dados tributários dentro dos módulos fiscais e financeiros.</p>
          <span className="mt-3 inline-flex rounded-full bg-muted px-2.5 py-1 text-xs">Processamento interno</span>
        </article>
      </section>
    </div>
  </AppShell>;
}
