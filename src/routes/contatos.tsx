import { createFileRoute } from "@tanstack/react-router";
import { useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { ContactRound, Pencil, Plus, Search, Trash2, X } from "lucide-react";
import { Checkbox } from "@/components/ui/checkbox";
import { AppShell, useRequireUser } from "@/components/AppShell";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { getPersonalContacts, savePersonalContact, deletePersonalContact } from "@/lib/finance/contacts.functions";

export const Route = createFileRoute("/contatos")({ ssr: false, head: () => ({ meta: [{ title: "Contatos — Órion" }] }), component: ContactsPage });

type Contact = { id: string; contact_type: 'person' | 'company'; name: string; legal_name: string | null; tax_id: string | null; phone: string; email: string; website: string; category: string; subcategory: string; birthday: string | null; birthday_reminder: boolean; birthday_favorite: boolean; notes: string };
type Draft = Omit<Contact, "id"> & { id?: string };
const empty: Draft = { contact_type: "person", name: "", legal_name: "", tax_id: "", phone: "", email: "", website: "", category: "Pessoal", subcategory: "", birthday: "", birthday_reminder: true, birthday_favorite: false, notes: "" };

function ContactsPage() {
  const user = useRequireUser();
  const queryClient = useQueryClient();
  const fetchContacts = useServerFn(getPersonalContacts);
  const saveContact = useServerFn(savePersonalContact);
  const removeContact = useServerFn(deletePersonalContact);
  const [draft, setDraft] = useState<Draft>(empty);
  const [search, setSearch] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const contacts = useQuery({ queryKey: ["personal-contacts", user?.email], enabled: !!user, queryFn: () => fetchContacts() });
  const filtered = (contacts.data ?? []).filter((contact: Contact) => [contact.name, contact.legal_name, contact.tax_id, contact.phone, contact.email, contact.website, contact.category, contact.subcategory].join(" ").toLocaleLowerCase("pt-BR").includes(search.toLocaleLowerCase("pt-BR")));
  const groups = [...new Set(filtered.map((contact: Contact) => contact.category || "Pessoal"))].sort((a,b) => a.localeCompare(b, "pt-BR"));
  async function refresh() { await queryClient.invalidateQueries({ queryKey: ["personal-contacts", user?.email] });  }
  async function submit(event: React.FormEvent) {
    event.preventDefault(); setBusy(true); setError("");
    try {
      await saveContact({ data: { ...draft, birthday: draft.contact_type === "person" ? draft.birthday ?? "" : "" } });
      setDraft(empty); await refresh();
    } catch { setError("Não foi possível salvar o contato. Verifique se seu workspace pessoal já foi ativado."); }
    finally { setBusy(false); }
  }
  async function remove(contact: Contact) {
    if (!window.confirm(`Excluir o cadastro de ${contact.name}?`)) return;
    try { await removeContact({ data: { id: contact.id } }); await refresh(); }
    catch { setError("Não foi possível excluir o contato."); }
  }
  function edit(contact: Contact) { setDraft({ ...contact, birthday: contact.birthday ?? "" }); window.scrollTo({ top: 0, behavior: "smooth" }); }

  return <AppShell active="contatos" user={user}>
    <div className="mx-auto max-w-6xl p-4 md:p-6 lg:p-8">
      <div className="mb-6 flex items-center gap-3"><span className="grid size-11 place-items-center rounded-xl bg-primary/10 text-primary"><ContactRound className="size-5" /></span><div><h1 className="text-2xl font-bold">Diretório de contatos</h1><p className="text-sm text-muted-foreground">Cadastro central de pessoas e empresas, organizado por workspace e categoria.</p></div></div>
      <form onSubmit={submit} className="space-y-4 rounded-2xl border bg-card p-5">
        <div className="flex items-center justify-between gap-2"><h2 className="font-semibold">{draft.id ? "Editar contato" : "Novo contato"}</h2>{draft.id && <Button type="button" size="sm" variant="ghost" onClick={() => setDraft(empty)}><X className="mr-1 size-4" />Cancelar edição</Button>}</div>
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
          <div className="space-y-2"><Label htmlFor="contact-type">Tipo de cadastro</Label><select id="contact-type" className="h-10 w-full rounded-md border border-input bg-background px-3 text-sm" value={draft.contact_type} onChange={e => setDraft(v => ({ ...v, contact_type: e.target.value as "person" | "company", birthday: "" }))}><option value="person">Pessoa física</option><option value="company">Empresa</option></select></div>
          <div className="space-y-2 sm:col-span-2 lg:col-span-1"><Label htmlFor="contact-name">{draft.contact_type === "company" ? "Nome fantasia / empresa" : "Nome completo"}</Label><Input id="contact-name" required maxLength={200} value={draft.name} onChange={e => setDraft(v => ({ ...v, name: e.target.value }))} /></div>
          <div className="space-y-2"><Label htmlFor="contact-legal-name">{draft.contact_type === "company" ? "Razão social" : "Nome social (opcional)"}</Label><Input id="contact-legal-name" maxLength={200} value={draft.legal_name ?? ""} onChange={e => setDraft(v => ({ ...v, legal_name: e.target.value }))} /></div>
          <div className="space-y-2"><Label htmlFor="contact-tax-id">{draft.contact_type === "company" ? "CNPJ" : "CPF (opcional)"}</Label><Input id="contact-tax-id" maxLength={30} value={draft.tax_id ?? ""} onChange={e => setDraft(v => ({ ...v, tax_id: e.target.value }))} /></div>
          <div className="space-y-2"><Label htmlFor="contact-phone">Telefone</Label><Input id="contact-phone" maxLength={40} value={draft.phone} onChange={e => setDraft(v => ({ ...v, phone: e.target.value }))} /></div>
          <div className="space-y-2"><Label htmlFor="contact-email">E-mail</Label><Input id="contact-email" type="email" maxLength={254} value={draft.email} onChange={e => setDraft(v => ({ ...v, email: e.target.value }))} /></div>
          <div className="space-y-2"><Label htmlFor="contact-website">Site</Label><Input id="contact-website" type="url" maxLength={500} value={draft.website} onChange={e => setDraft(v => ({ ...v, website: e.target.value }))} /></div>
          <div className="space-y-2"><Label htmlFor="contact-category">Categoria</Label><Input id="contact-category" list="contact-categories" maxLength={80} value={draft.category} onChange={e => setDraft(v => ({ ...v, category: e.target.value }))} /><datalist id="contact-categories"><option value="Família" /><option value="Amigos" /><option value="Trabalho" /><option value="Clientes" /><option value="Fornecedores" /><option value="Pessoal" /></datalist></div>
          <div className="space-y-2"><Label htmlFor="contact-subcategory">Subcategoria</Label><Input id="contact-subcategory" maxLength={80} placeholder="Ex.: Clientes ativos" value={draft.subcategory} onChange={e => setDraft(v => ({ ...v, subcategory: e.target.value }))} /></div>
          {draft.contact_type === "person" && <div className="space-y-2"><Label htmlFor="contact-birthday">Data de nascimento</Label><Input id="contact-birthday" type="date" value={draft.birthday ?? ""} onChange={e => setDraft(v => ({ ...v, birthday: e.target.value }))} />
            {draft.birthday && <div className="space-y-2 rounded-lg border p-3">
              <label className="flex items-center gap-2 text-sm"><Checkbox checked={draft.birthday_reminder} onCheckedChange={checked => setDraft(v => ({ ...v, birthday_reminder: checked === true, birthday_favorite: checked === true ? v.birthday_favorite : false }))} />Lembrete anual na Agenda</label>
              <label className="flex items-center gap-2 text-sm"><Checkbox checked={draft.birthday_favorite} disabled={!draft.birthday_reminder} onCheckedChange={checked => setDraft(v => ({ ...v, birthday_favorite: checked === true }))} />Lembretes antecipados: 15, 7, 3 e 1 dia antes</label>
            </div>}
          </div>}
        </div>
        <div className="space-y-2"><Label htmlFor="contact-notes">Observações</Label><Textarea id="contact-notes" maxLength={4000} rows={3} value={draft.notes} onChange={e => setDraft(v => ({ ...v, notes: e.target.value }))} /></div>
        <div className="flex justify-end"><Button type="submit" disabled={busy || !user}><Plus className="mr-2 size-4" />{busy ? "Salvando..." : draft.id ? "Salvar contato" : "Cadastrar contato"}</Button></div>
      </form>
      {error && <p role="alert" className="mt-3 text-sm text-destructive">{error}</p>}
      <div className="my-5 flex items-center gap-2"><Search className="size-4 text-muted-foreground" /><Input aria-label="Buscar contatos" placeholder="Buscar por nome, documento, telefone, e-mail ou categoria" value={search} onChange={e => setSearch(e.target.value)} /></div>
      {contacts.isLoading && <p role="status" className="text-sm text-muted-foreground">Carregando contatos...</p>}
      {contacts.isError && <p role="alert" className="text-sm text-destructive">Não foi possível carregar os contatos. <Button variant="link" onClick={() => void contacts.refetch()}>Tentar novamente</Button></p>}
      {!contacts.isLoading && filtered.length === 0 && <p className="rounded-xl border border-dashed p-8 text-center text-muted-foreground">Nenhum contato encontrado.</p>}
      <div className="mt-5 space-y-6">
        {groups.map(category => <section key={category}><h2 className="mb-3 text-sm font-semibold uppercase tracking-wide text-muted-foreground">{category}</h2><div className="grid gap-3 md:grid-cols-2 xl:grid-cols-3">
          {filtered.filter((contact: Contact) => (contact.category || "Pessoal") === category).map((contact: Contact) => <article key={contact.id} className="min-w-0 rounded-xl border bg-card p-4">
            <div className="flex items-start justify-between gap-2"><h3 className="break-words font-semibold">{contact.name}</h3><div className="flex shrink-0"><Button size="icon" variant="ghost" aria-label={`Editar ${contact.name}`} onClick={() => edit(contact)}><Pencil className="size-4" /></Button><Button size="icon" variant="ghost" aria-label={`Excluir ${contact.name}`} onClick={() => void remove(contact)}><Trash2 className="size-4" /></Button></div></div>
            {contact.subcategory && <p className="text-xs text-muted-foreground">{contact.subcategory}</p>}
            <p className="mt-1 text-xs font-medium text-primary">{contact.contact_type === "company" ? "Empresa" : "Pessoa"}</p>
            {contact.legal_name && <p className="text-sm text-muted-foreground">{contact.legal_name}</p>}
            {contact.tax_id && <p className="text-xs text-muted-foreground">{contact.tax_id}</p>}
            {contact.phone && <p className="mt-2 text-sm">{contact.phone}</p>}
            {contact.email && <p className="break-all text-sm text-muted-foreground">{contact.email}</p>}
            {contact.website && <p className="break-all text-sm text-muted-foreground">{contact.website}</p>}
            {contact.birthday && <p className="mt-2 text-sm">🎂 {new Date(contact.birthday + "T12:00:00").toLocaleDateString("pt-BR", { day: "2-digit", month: "long", year: "numeric" })}</p>}
            {contact.notes && <p className="mt-2 whitespace-pre-wrap break-words text-sm text-muted-foreground">{contact.notes}</p>}
          </article>)}
        </div></section>)}
      </div>
    </div>
  </AppShell>;
}
