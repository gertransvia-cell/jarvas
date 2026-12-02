import { createFileRoute } from "@tanstack/react-router";
import { AppShell, useRequireUser } from "@/components/AppShell";
import { JarvasFinanceWorkspace } from "@/components/finance/JarvasFinanceWorkspace";

export const Route = createFileRoute("/financeiro")({
  ssr: false,
  head: () => ({ meta: [{ title: "Financeiro Geral — JARVAS" }] }),
  component: FinanceiroPage,
});

function FinanceiroPage() {
  const user = useRequireUser();
  return <AppShell active="financeiro" user={user}><JarvasFinanceWorkspace /></AppShell>;
}
