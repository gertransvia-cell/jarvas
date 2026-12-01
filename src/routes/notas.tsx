import { createFileRoute } from "@tanstack/react-router";
import { useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { Archive, Pin, Plus, Save, Trash2, X } from "lucide-react";
import { AppShell, useRequireUser } from "@/components/AppShell";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { getPersonalNotes, savePersonalNote, deletePersonalNote } from "@/lib/finance/notes.functions";

export const Route = createFileRoute("/notas")({ ssr: false, head: () => ({ meta: [{ title: "Anotações — Órion" }] }), component: Page });

type Note = { id: string; title: string; content: string; pinned: boolean; archived: boolean; created_at: string; updated_at: string };
type Draft = { id?: string; title: string; content: string; pinned: boolean; archived: boolean };

function Page() {
  const user = useRequireUser();
  const queryClient = useQueryClient();
  const fetchNotes = useServerFn(getPersonalNotes);
  const saveNote = useServerFn(savePersonalNote);
  const removeNote = useServerFn(deletePersonalNote);
  const [draft, setDraft] = useState<Draft>({ title: "", content: "", pinned: false, archived: false });
  const [editing, setEditing] = useState(false);
  const [showArchived, setShowArchived] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  const notes = useQuery({
    queryKey: ["personal-notes", user?.email],
    enabled: !!user,
    queryFn: async () => {
      const cloud = await fetchNotes();
      const marker = "orion:notes-cloud-migrated:" + (user?.email ?? "");
      if (cloud.length === 0 && user?.email && !localStorage.getItem(marker)) {
        try {
          const legacy = JSON.parse(localStorage.getItem("axion:notas:" + user.email) ?? "[]") as unknown;
          if (Array.isArray(legacy)) {
            for (const item of legacy) {
              if (item && typeof item.first === "string" && item.first.trim()) {
                await saveNote({ data: { title: item.first.slice(0, 200), content: typeof item.second === "string" ? item.second.slice(0, 20000) : "", pinned: false, archived: false } });
              }
            }
          }
        } catch {
          // A migração local é best-effort; os dados originais permanecem no navegador.
        }
        localStorage.setItem(marker, "1");
        return await fetchNotes();
      }
      if (user?.email && !localStorage.getItem(marker)) localStorage.setItem(marker, "1");
      return cloud;
    },
  });

  const visible = (notes.data ?? []).filter((note: Note) => showArchived ? note.archived : !note.archived);
  async function refresh() {
    await queryClient.invalidateQueries({ queryKey: ["personal-notes", user?.email] });
  }
  async function submit(event: React.FormEvent) {
    event.preventDefault();
    if (!draft.title.trim()) return;
    setBusy(true); setError("");
    try {
      await saveNote({ data: { ...draft, title: draft.title.trim() } });
      setDraft({ title: "", content: "", pinned: false, archived: false });
      setEditing(false);
      await refresh();
    } catch {
      setError("Não foi possível salvar a anotação. Tente novamente.");
    } finally { setBusy(false); }
  }
  function edit(note: Note) {
    setDraft({ id: note.id, title: note.title, content: note.content, pinned: note.pinned, archived: note.archived });
    setEditing(true);
  }
  async function remove(id: string) {
    if (!window.confirm("Excluir esta anotação permanentemente?")) return;
    setError("");
    try { await removeNote({ data: { id } }); await refresh(); }
    catch { setError("Não foi possível excluir a anotação."); }
  }
  async function toggle(note: Note, field: "pinned" | "archived") {
    try {
      await saveNote({ data: { id: note.id, title: note.title, content: note.content, pinned: field === "pinned" ? !note.pinned : note.pinned, archived: field === "archived" ? !note.archived : note.archived } });
      await refresh();
    } catch { setError("Não foi possível atualizar a anotação."); }
  }

  return <AppShell active="notas" user={user}>
    <div className="mx-auto max-w-5xl p-4 md:p-6 lg:p-8">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div><h1 className="text-3xl font-bold">Anotações</h1><p className="mt-1 text-sm text-muted-foreground">Seus registros sincronizados com sua conta e disponíveis em seus dispositivos.</p></div>
        <Button variant="outline" onClick={() => setShowArchived(value => !value)}><Archive className="mr-2 size-4" />{showArchived ? "Ver ativas" : "Arquivadas"}</Button>
      </div>
      <form onSubmit={submit} className="mt-6 space-y-3 rounded-2xl border bg-card p-5">
        <div className="space-y-2"><Label htmlFor="note-title">Título</Label><Input id="note-title" required maxLength={200} value={draft.title} onChange={event => setDraft(value => ({ ...value, title: event.target.value }))} placeholder="Assunto da anotação" /></div>
        <div className="space-y-2"><Label htmlFor="note-content">Conteúdo</Label><Textarea id="note-content" maxLength={20000} rows={5} value={draft.content} onChange={event => setDraft(value => ({ ...value, content: event.target.value }))} placeholder="Escreva aqui..." /></div>
        <div className="flex flex-wrap justify-between gap-2">
          <Button type="button" variant="ghost" onClick={() => { setDraft({ title: "", content: "", pinned: false, archived: false }); setEditing(false); }}><X className="mr-1 size-4" />Cancelar</Button>
          <Button type="submit" disabled={busy || !user}><Save className="mr-2 size-4" />{busy ? "Salvando..." : editing ? "Salvar alterações" : "Adicionar anotação"}</Button>
        </div>
      </form>
      {error && <p role="alert" className="mt-3 text-sm text-destructive">{error}</p>}
      {notes.isLoading && <p role="status" className="mt-6 text-sm text-muted-foreground">Carregando anotações...</p>}
      {notes.isError && <p role="alert" className="mt-6 text-sm text-destructive">Não foi possível carregar suas anotações. <Button variant="link" onClick={() => void notes.refetch()}>Tentar novamente</Button></p>}
      {!notes.isLoading && visible.length === 0 && <p className="mt-6 rounded-xl border border-dashed p-8 text-center text-muted-foreground">{showArchived ? "Nenhuma anotação arquivada." : "Nenhuma anotação cadastrada."}</p>}
      <div className="mt-6 grid gap-3 md:grid-cols-2">
        {visible.map((note: Note) => <article key={note.id} className="min-w-0 rounded-xl border bg-card p-4">
          <div className="flex items-start justify-between gap-2"><h2 className="break-words font-semibold">{note.title}</h2><div className="flex shrink-0 gap-1">
            <Button size="icon" variant="ghost" aria-label={note.pinned ? "Desafixar" : "Fixar"} onClick={() => void toggle(note, "pinned")}><Pin className={note.pinned ? "size-4 fill-current" : "size-4"} /></Button>
            <Button size="icon" variant="ghost" aria-label={note.archived ? "Desarquivar" : "Arquivar"} onClick={() => void toggle(note, "archived")}><Archive className="size-4" /></Button>
          </div></div>
          <p className="mt-2 whitespace-pre-wrap break-words text-sm text-muted-foreground">{note.content}</p>
          <p className="mt-3 text-[11px] text-muted-foreground">Atualizada em {new Date(note.updated_at).toLocaleString("pt-BR")}</p>
          <div className="mt-3 flex justify-end gap-2"><Button size="sm" variant="outline" onClick={() => edit(note)}>Editar</Button><Button size="sm" variant="ghost" onClick={() => void remove(note.id)}><Trash2 className="mr-1 size-3.5" />Excluir</Button></div>
        </article>)}
      </div>
    </div>
  </AppShell>;
}
