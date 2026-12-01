import { createFileRoute } from "@tanstack/react-router";
import { useMemo, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { toast } from "sonner";
import { AppShell, useRequireUser } from "@/components/AppShell";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { formatBRL, parseBRL } from "@/lib/finance/money";
import { calculateBenefitLedger, calculatePlanningMonth } from "@/lib/finance/planning-engine";
import { previewFutureCardInstallments } from "@/lib/finance/card-profile.functions";
import {
  getPlanningWorkspace, savePlanningCategory, savePlanningSubcategory,
  archivePlanningCategory, archivePlanningSubcategory,
  seedPlanningCategories, savePlanningForecast, savePlanningForecastBatch, savePlanningBenefit,
  savePlanningBenefitMovement, savePlanningCreditUse,
} from "@/lib/finance/planning.functions";

export const Route = createFileRoute("/planejamento")({
  ssr: false,
  head: () => ({
    meta: [
      { title: "Planejamento Orçamentário — Jarvas" },
      { name: "description", content: "Leitura integrada de receitas, obrigações, necessidades, benefícios e cenários financeiros." },
    ],
  }),
  component: PlanningPage,
});

const MONTHS = ["Jan", "Fev", "Mar", "Abr", "Mai", "Jun", "Jul", "Ago", "Set", "Out", "Nov", "Dez"];
const todayPeriod = new Intl.DateTimeFormat("sv-SE", { timeZone: "America/Sao_Paulo", year: "numeric", month: "2-digit" }).format(new Date());
const emptyForecast = { period: todayPeriod, categoryId: "", subcategoryId: "", title: "", planned: "", actual: "", actualPeriod: todayPeriod };
const emptyBenefit = { name: "", benefitType: "food", provider: "", opening: "0,00", validThrough: "", eligibleCategoryIds: [] as string[] };
const emptyMovement = { benefitId: "", period: todayPeriod, actualPeriod: todayPeriod, kind: "credit", categoryId: "", planned: "", actual: "", note: "" };
const emptyCredit = { period: todayPeriod, amount: "", source: "credit-card", purpose: "cover-month", note: "" };

function monthPeriods(year: number, count = 60): string[] {
  return Array.from({ length: count }, (_, index) => {
    const monthIndex = year * 12 + index;
    return String(Math.floor(monthIndex / 12)) + "-" + String(monthIndex % 12 + 1).padStart(2, "0");
  });
}
function monthTitle(period: string): string {
  const [year = 0, month = 1] = period.split("-").map(Number);
  return MONTHS[(month ?? 1) - 1] + "/" + year;
}
function shiftPeriod(period: string, offset: number): string {
  const [year = 0, month = 1] = period.split("-").map(Number);
  const index = year * 12 + month - 1 + offset;
  return String(Math.floor(index / 12)) + "-" + String(index % 12 + 1).padStart(2, "0");
}
function sumBy<T>(items: T[], pick: (item: T) => number): number {
  return items.reduce((sum, item) => sum + pick(item), 0);
}
function SummaryCard({ title, cents, description, tone }: { title: string; cents: number; description: string; tone?: "positive" | "negative" }) {
  return <Card>
    <CardHeader className="pb-2">
      <CardDescription>{title}</CardDescription>
      <CardTitle className={tone === "positive" ? "text-emerald-600" : tone === "negative" ? "text-destructive" : ""}>{formatBRL(cents)}</CardTitle>
    </CardHeader>
    <CardContent><p className="text-xs text-muted-foreground">{description}</p></CardContent>
  </Card>;
}
function CountCard({ title, value, description }: { title: string; value: number; description: string }) {
  return <Card><CardHeader className="pb-2"><CardDescription>{title}</CardDescription><CardTitle>{value}</CardTitle></CardHeader><CardContent><p className="text-xs text-muted-foreground">{description}</p></CardContent></Card>;
}

function PlanningPage() {
  const user = useRequireUser();
  const queryClient = useQueryClient();
  const [year, setYear] = useState(Number(todayPeriod.slice(0, 4)));
  const [forecast, setForecast] = useState({ ...emptyForecast, id: undefined as string | undefined });
  const [monthlyForecast, setMonthlyForecast] = useState({ categoryId: "", subcategoryId: "", title: "", values: {} as Record<string, string> });
  const [categoryName, setCategoryName] = useState("");
  const [editingCategoryId, setEditingCategoryId] = useState<string | undefined>();
  const [subcategoryCategory, setSubcategoryCategory] = useState("");
  const [subcategoryName, setSubcategoryName] = useState("");
  const [editingSubcategoryId, setEditingSubcategoryId] = useState<string | undefined>();
  const [benefit, setBenefit] = useState(emptyBenefit);
  const [movement, setMovement] = useState(emptyMovement);
  const [credit, setCredit] = useState(emptyCredit);
  const [busy, setBusy] = useState(false);

  const workspaceFn = useServerFn(getPlanningWorkspace);
  const cardForecastFn = useServerFn(previewFutureCardInstallments);
  const categoryFn = useServerFn(savePlanningCategory);
  const subcategoryFn = useServerFn(savePlanningSubcategory);
  const archiveCategoryFn = useServerFn(archivePlanningCategory);
  const archiveSubcategoryFn = useServerFn(archivePlanningSubcategory);
  const seedFn = useServerFn(seedPlanningCategories);
  const forecastFn = useServerFn(savePlanningForecast);
  const forecastBatchFn = useServerFn(savePlanningForecastBatch);
  const benefitFn = useServerFn(savePlanningBenefit);
  const movementFn = useServerFn(savePlanningBenefitMovement);
  const creditFn = useServerFn(savePlanningCreditUse);

  const query = useQuery({
    queryKey: ["planning-workspace", user?.email, year],
    queryFn: () => workspaceFn({ data: { fromPeriod: String(year) + "-01", toPeriod: String(year + 4) + "-12" } }),
    enabled: !!user,
  });
  const data = query.data;
  const cardForecastQuery = useQuery({
    queryKey: ["planning-card-forecast", user?.email, year],
    queryFn: () => cardForecastFn({ data: { year, throughYear: year + 4 } }),
    enabled: !!user && year >= 2026,
    staleTime: 300000,
  });
  const periods = useMemo(() => monthPeriods(year), [year]);
  // Benefícios precisam carregar o histórico anterior ao ano selecionado para
  // que saldos e utilizações sejam transportados corretamente entre exercícios.
  const benefitMovementYears = (data?.benefitMovements ?? []).flatMap(item => [
    Number(item.period.slice(0, 4)),
    ...(item.actualPeriod ? [Number(item.actualPeriod.slice(0, 4))] : []),
  ]).filter(Number.isFinite);
  const benefitStartYear = Math.min(year, ...benefitMovementYears);
  const benefitPeriods = useMemo(
    () => monthPeriods(benefitStartYear, (year + 5 - benefitStartYear) * 12),
    [benefitStartYear, year],
  );
  const cardForecastObligations = useMemo(() => {
    const forecasts = cardForecastQuery.data?.forecasts ?? [];
    const profiles = data?.cardProfiles ?? [];
    const annualLinks = data?.annualCardLinks ?? [];
    return forecasts.flatMap(item => {
      const period = String(item.year) + "-" + String(item.month).padStart(2, "0");
      const profile = profiles.find(row => row.account_id === item.accountId);
      const origin = annualLinks.find(row => row.id === profile?.annual_expense_id);
      const templateId = origin?.templateId ?? profile?.annual_expense_id;
      const linkedRows = annualLinks.filter(row => row.templateId === templateId);
      const alreadyPlanned = linkedRows.some(row =>
        data?.obligations?.some(obligation => obligation.sourceKey === "annual:" + row.id + ":" + period));
      if (alreadyPlanned) return [];
      return [{
        sourceKey: "card-installment-forecast:" + item.accountId + ":" + period,
        period, expectedCents: Number(item.expected_cents), paidCents: null,
      }];
    });
  }, [cardForecastQuery.data, data]);
  const benefitLedger = useMemo(() => calculateBenefitLedger({
    periods: benefitPeriods,
    benefits: (data?.benefits ?? []).filter(item => item.active),
    movements: data?.benefitMovements ?? [],
  }), [periods, data?.benefits, data?.benefitMovements]);
  const monthly = useMemo(() => periods.map(period => calculatePlanningMonth({
    period,
    incomes: data?.incomes ?? [],
    obligations: [...(data?.obligations ?? []), ...cardForecastObligations],
    forecasts: data?.forecasts ?? [],
    benefitOffsets: benefitLedger.offsets,
    creditUses: data?.creditUses ?? [],
  })), [periods, data, benefitLedger.offsets]);
  const yearMonths = monthly.filter(item => item.period.startsWith(String(year) + "-"));
  const yearIncome = sumBy(yearMonths, item => item.incomeExpectedCents);
  const yearFixedIncome = sumBy(yearMonths, item => item.fixedIncomeExpectedCents);
  const yearVariableIncome = sumBy(yearMonths, item => item.variableIncomeExpectedCents);
  const yearSeasonalIncome = sumBy(yearMonths, item => item.seasonalIncomeExpectedCents);
  const yearObligations = sumBy(yearMonths, item => item.obligationsExpectedCents);
  const yearNeeds = sumBy(yearMonths, item => item.needsAfterBenefitsCents);
  const yearBudget = sumBy(yearMonths, item => item.budgetResultCents);
  const yearCash = sumBy(yearMonths, item => item.actualCashResultCents);
  const yearCredit = sumBy(yearMonths, item => item.creditUsedCents);
  const horizonStart = year === Number(todayPeriod.slice(0, 4)) ? todayPeriod : String(year) + "-01";
  const shortResult = sumBy(monthly.filter(item => item.period >= horizonStart && item.period <= shiftPeriod(horizonStart, 2)), item => item.budgetResultCents);
  const mediumResult = sumBy(monthly.filter(item => item.period >= horizonStart && item.period <= shiftPeriod(horizonStart, 11)), item => item.budgetResultCents);
  const longResult = sumBy(monthly, item => item.budgetResultCents);
  const allCategories = data?.categories ?? [];
  const allSubcategories = data?.subcategories ?? [];
  const categories = allCategories.filter(item => !item.archived_at);
  const subcategories = allSubcategories.filter(item => !item.archived_at);
  const categoryReport = allCategories.map(category => {
    const entries = (data?.forecasts ?? []).filter(item => item.categoryId === category.id &&
      (item.period.startsWith(String(year) + "-") || item.actualPeriod?.startsWith(String(year) + "-")));
    const planned = sumBy(entries.filter(item => item.period.startsWith(String(year) + "-")), item => item.plannedCents);
    const actual = sumBy(entries.filter(item =>
      (item.actualPeriod ?? (item.actualCents != null ? item.period : "")).startsWith(String(year) + "-")),
      item => item.actualCents ?? 0);
    const offsets = benefitLedger.offsets.filter(item => item.categoryId === category.id && item.period.startsWith(String(year) + "-"));
    const plannedBenefit = sumBy(offsets, item => item.plannedCents);
    const actualBenefit = sumBy(offsets, item => item.actualCents);
    return {
      id: category.id, name: category.name, planned, actual, plannedBenefit, actualBenefit,
      plannedNet: Math.max(0, planned - plannedBenefit),
      actualNet: Math.max(0, actual - actualBenefit),
    };
  }).filter(item => item.planned || item.actual || item.plannedBenefit || item.actualBenefit);
  const planningAlerts = [
    ...yearMonths.filter(item => item.budgetDeficitCents > 0).map(item => ({
      id: "budget-" + item.period, title: "Déficit orçamentário projetado",
      description: monthTitle(item.period) + ": as receitas previstas não cobrem obrigações e necessidades.",
      amount: item.budgetDeficitCents,
    })),
    ...yearMonths.filter(item => item.actualCashDeficitCents > 0).map(item => ({
      id: "cash-" + item.period, title: "Déficit de caixa realizado",
      description: monthTitle(item.period) + ": os recebimentos e recursos efetivos não cobriram as saídas.",
      amount: item.actualCashDeficitCents,
    })),
    ...yearMonths.filter(item => item.creditUsedToCoverMonthCents > 0).map(item => ({
      id: "credit-" + item.period, title: "Crédito utilizado para fechar o mês",
      description: monthTitle(item.period) + ": houve necessidade de financiar parte das despesas.",
      amount: item.creditUsedToCoverMonthCents,
    })),
    ...benefitLedger.balances.filter(item => item.period.startsWith(String(year) + "-") && item.unfulfilledPlannedUseCents > 0).map(item => ({
      id: "benefit-" + item.benefitId + "-" + item.period, title: "Benefício insuficiente para a previsão",
      description: monthTitle(item.period) + ": parte da utilização planejada não possui saldo previsto.",
      amount: item.unfulfilledPlannedUseCents,
    })),
  ].slice(0, 12);
  const selectedSubcategories = subcategories.filter(item => item.category_id === forecast.categoryId);
  const forecastCategoryOptions = forecast.id && !categories.some(item => item.id === forecast.categoryId)
    ? [...categories, ...allCategories.filter(item => item.id === forecast.categoryId)] : categories;
  const forecastSubcategoryOptions = forecast.subcategoryId && !selectedSubcategories.some(item => item.id === forecast.subcategoryId)
    ? [...selectedSubcategories, ...allSubcategories.filter(item => item.id === forecast.subcategoryId)] : selectedSubcategories;
  const selectedBenefit = (data?.benefits ?? []).find(item => item.id === movement.benefitId);
  const selectedMovementCategories = selectedBenefit?.eligibleCategoryIds.length
    ? categories.filter(item => selectedBenefit.eligibleCategoryIds.includes(item.id))
    : categories;

  async function refresh() {
    await queryClient.invalidateQueries({ queryKey: ["planning-workspace", user?.email, year] });
  }
  async function runSave(action: () => Promise<unknown>, success: string) {
    setBusy(true);
    try { await action(); toast.success(success); await refresh(); }
    catch (error) { toast.error(error instanceof Error ? error.message : "Não foi possível salvar."); }
    finally { setBusy(false); }
  }

  async function addCategory() {
    if (!categoryName.trim()) return toast.error("Informe o nome da categoria.");
    await runSave(async () => {
      await categoryFn({ data: { id: editingCategoryId, name: categoryName.trim(), position: categories.findIndex(item => item.id === editingCategoryId) >= 0 ? categories.findIndex(item => item.id === editingCategoryId) : categories.length } });
      setCategoryName("");
      setEditingCategoryId(undefined);
    }, editingCategoryId ? "Categoria atualizada." : "Categoria cadastrada.");
  }
  async function addSubcategory() {
    if (!subcategoryCategory || !subcategoryName.trim()) return toast.error("Selecione a categoria e informe a subcategoria.");
    await runSave(async () => {
      await subcategoryFn({ data: { id: editingSubcategoryId, categoryId: subcategoryCategory, name: subcategoryName.trim(), position: subcategories.findIndex(item => item.id === editingSubcategoryId) >= 0 ? subcategories.findIndex(item => item.id === editingSubcategoryId) : subcategories.length } });
      setSubcategoryName("");
      setEditingSubcategoryId(undefined);
    }, editingSubcategoryId ? "Subcategoria atualizada." : "Subcategoria cadastrada.");
  }
  async function archiveCategory(id: string) {
    await runSave(async () => {
      await archiveCategoryFn({ data: { id } });
      if (editingCategoryId === id) { setEditingCategoryId(undefined); setCategoryName(""); }
      if (subcategoryCategory === id) { setSubcategoryCategory(""); setSubcategoryName(""); setEditingSubcategoryId(undefined); }
    }, "Categoria e subcategorias arquivadas. O histórico foi preservado.");
  }
  async function archiveSubcategory(id: string) {
    await runSave(async () => {
      await archiveSubcategoryFn({ data: { id } });
      if (editingSubcategoryId === id) { setEditingSubcategoryId(undefined); setSubcategoryName(""); }
    }, "Subcategoria arquivada. O histórico foi preservado.");
  }
  async function seedCategories() {
    await runSave(async () => { const result = await seedFn(); toast.message(result.created + " categorias sugeridas adicionadas."); }, "Estrutura de categorias atualizada.");
  }
  async function addForecast() {
    const plannedCents = parseBRL(forecast.planned);
    const actualCents = forecast.actual.trim() ? parseBRL(forecast.actual) : null;
    if (!forecast.categoryId || !forecast.title.trim() || plannedCents == null || plannedCents < 0 ||
        (forecast.actual.trim() && actualCents == null)) return toast.error("Preencha categoria, descrição e valores válidos.");
    await runSave(async () => {
      await forecastFn({ data: {
        id: forecast.id, categoryId: forecast.categoryId, subcategoryId: forecast.subcategoryId || null,
        period: forecast.period, title: forecast.title.trim(), plannedCents,
        actualCents, actualPeriod: actualCents == null ? null : forecast.actualPeriod,
        status: actualCents == null ? "estimated" : "realized", note: "",
      } });
      setForecast({ ...emptyForecast, id: undefined, period: String(year) + "-01", categoryId: forecast.categoryId });
    }, forecast.id ? "Previsão atualizada." : "Previsão cadastrada.");
  }
  function editForecast(item: NonNullable<typeof data>["forecasts"][number]) {
    setForecast({
      id: item.id, period: item.period, categoryId: item.categoryId,
      subcategoryId: item.subcategoryId ?? "", title: item.title,
      planned: (item.plannedCents / 100).toFixed(2).replace(".", ","),
      actual: item.actualCents == null ? "" : (item.actualCents / 100).toFixed(2).replace(".", ","),
      actualPeriod: item.actualPeriod ?? item.period,
    });
  }
  async function cancelForecast(item: NonNullable<typeof data>["forecasts"][number]) {
    await runSave(async () => {
      await forecastFn({ data: {
        id: item.id, categoryId: item.categoryId, subcategoryId: item.subcategoryId ?? null,
        period: item.period, title: item.title, plannedCents: item.plannedCents,
        actualCents: item.actualCents, actualPeriod: item.actualPeriod,
        status: "cancelled", note: item.note ?? "",
      } });
      if (forecast.id === item.id) setForecast({ ...emptyForecast, id: undefined });
    }, "Previsão cancelada no planejamento.");
  }
  async function addMonthlyForecast() {
    const entries = Object.entries(monthlyForecast.values).flatMap(([month, raw]) => {
      if (!raw.trim()) return [];
      const plannedCents = parseBRL(raw);
      return plannedCents == null ? [{ period: String(year) + "-" + month, plannedCents: -1 }] : [{ period: String(year) + "-" + month, plannedCents }];
    });
    if (!monthlyForecast.categoryId || !monthlyForecast.title.trim() || !entries.length ||
        entries.some(item => item.plannedCents < 0)) {
      return toast.error("Informe categoria, descrição e pelo menos um valor mensal válido.");
    }
    await runSave(async () => {
      const result = await forecastBatchFn({ data: {
        categoryId: monthlyForecast.categoryId, subcategoryId: monthlyForecast.subcategoryId || null,
        title: monthlyForecast.title.trim(), entries,
      } });
      setMonthlyForecast({ categoryId: monthlyForecast.categoryId, subcategoryId: monthlyForecast.subcategoryId, title: "", values: {} });
      toast.message(result.created + " previsões mensais cadastradas.");
    }, "Distribuição mensal cadastrada.");
  }
  async function addBenefit() {
    const openingBalanceCents = parseBRL(benefit.opening);
    if (!benefit.name.trim() || openingBalanceCents == null) return toast.error("Informe o benefício e um saldo inicial válido.");
    await runSave(async () => {
      const result = await benefitFn({ data: {
        name: benefit.name.trim(), benefitType: benefit.benefitType as "food" | "gas" | "transport" | "social" | "health" | "other",
        provider: benefit.provider, openingBalanceCents,
        validThrough: benefit.validThrough || null, eligibleCategoryIds: benefit.eligibleCategoryIds, active: true,
      } });
      setBenefit(emptyBenefit);
      setMovement({ ...emptyMovement, benefitId: result.id });
    }, "Benefício cadastrado.");
  }
  async function addBenefitMovement() {
    const plannedCents = parseBRL(movement.planned);
    const actualCents = movement.actual.trim() ? parseBRL(movement.actual) : null;
    if (!movement.benefitId || plannedCents == null || (movement.actual.trim() && actualCents == null) ||
        (movement.kind === "use" && !movement.categoryId)) return toast.error("Informe benefício, competência, valor e categoria de utilização.");
    await runSave(async () => {
      await movementFn({ data: {
        benefitId: movement.benefitId, period: movement.period,
        actualPeriod: actualCents == null ? null : movement.actualPeriod,
        kind: movement.kind as "credit" | "use" | "expiry",
        categoryId: movement.kind === "use" ? movement.categoryId : null,
        plannedCents, actualCents, note: movement.note,
      } });
      setMovement({ ...emptyMovement, benefitId: movement.benefitId });
    }, "Movimentação do benefício registrada.");
  }
  async function addCreditUse() {
    const amountCents = parseBRL(credit.amount);
    if (amountCents == null || amountCents <= 0) return toast.error("Informe um valor de crédito válido.");
    await runSave(async () => {
      await creditFn({ data: {
        period: credit.period, amountCents,
        source: credit.source as "credit-card" | "loan" | "overdraft" | "other",
        purpose: credit.purpose as "cover-month" | "planned-purchase" | "other", note: credit.note,
      } });
      setCredit(emptyCredit);
    }, "Uso de crédito registrado.");
  }

  if (query.isLoading) return <AppShell active="planejamento" user={user}><div className="p-6 text-sm text-muted-foreground">Carregando planejamento financeiro...</div></AppShell>;
  if (query.error) return <AppShell active="planejamento" user={user}><div className="p-6"><Card><CardContent className="pt-6"><p className="text-sm text-destructive">{(query.error as Error).message}</p><Button className="mt-3" onClick={() => void query.refetch()}>Tentar novamente</Button></CardContent></Card></div></AppShell>;

  return <AppShell active="planejamento" user={user}>
    <div className="mx-auto max-w-[1500px] space-y-5 p-4 md:p-6">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <p className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">Inteligência financeira</p>
          <h1 className="text-2xl font-bold">Planejamento Orçamentário</h1>
          <p className="mt-1 text-sm text-muted-foreground">Realidade financeira, necessidades, benefícios e projeções em uma única leitura.</p>
        </div>
        <div className="w-32">
          <Label htmlFor="planning-year">Ano inicial</Label>
          <Input id="planning-year" type="number" min="2000" max="2096" value={year} onChange={event => setYear(Number(event.target.value) || year)} />
        </div>
      </div>

      <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
        <SummaryCard title="Receitas previstas" cents={yearIncome} description="Receitas registradas nos módulos de origem." />
        <SummaryCard title="Obrigações existentes" cents={yearObligations} description="Despesas anuais, parcelas, contas e faturas consolidadas." />
        <SummaryCard title="Necessidades após benefícios" cents={yearNeeds} description="Previsões próprias, descontados os benefícios aplicáveis." />
        <SummaryCard title={yearBudget >= 0 ? "Superávit orçamentário" : "Déficit orçamentário"} cents={Math.abs(yearBudget)} description="Receitas previstas menos obrigações e necessidades." tone={yearBudget >= 0 ? "positive" : "negative"} />
      </div>

      <div className="grid gap-3 md:grid-cols-3">
        <SummaryCard title="Renda fixa prevista" cents={yearFixedIncome} description="Fontes marcadas como fixas no cadastro de receitas." />
        <SummaryCard title="Renda variável prevista" cents={yearVariableIncome} description="Fontes variáveis e receitas sem classificação explícita." />
        <SummaryCard title="Renda sazonal prevista" cents={yearSeasonalIncome} description="Fontes sazonais informadas no cadastro de receitas." />
      </div>
      <div className="grid gap-3 md:grid-cols-3">
        <SummaryCard title={yearCash >= 0 ? "Superávit de caixa realizado" : "Déficit de caixa realizado"} cents={Math.abs(yearCash)} description="Recebimentos e pagamentos efetivos mais necessidades realizadas." tone={yearCash >= 0 ? "positive" : "negative"} />
        <SummaryCard title="Crédito utilizado" cents={yearCredit} description="Crédito usado para fechar meses e financiar compras, sem virar renda." />
        <CountCard title="Categorias cadastradas" value={categories.length} description="Estrutura própria para classificar necessidades e previsões." />
      </div>
      <div className="grid gap-3 md:grid-cols-3">
        <SummaryCard title={shortResult >= 0 ? "Superávit — curto prazo" : "Déficit — curto prazo"} cents={Math.abs(shortResult)} description="Resultado previsto dos próximos três meses." tone={shortResult >= 0 ? "positive" : "negative"} />
        <SummaryCard title={mediumResult >= 0 ? "Superávit — médio prazo" : "Déficit — médio prazo"} cents={Math.abs(mediumResult)} description="Resultado previsto dos próximos doze meses." tone={mediumResult >= 0 ? "positive" : "negative"} />
        <SummaryCard title={longResult >= 0 ? "Superávit — longo prazo" : "Déficit — longo prazo"} cents={Math.abs(longResult)} description="Resultado acumulado do horizonte de cinco anos." tone={longResult >= 0 ? "positive" : "negative"} />
      </div>

      <Card>
        <CardHeader>
          <CardTitle>Alertas do planejamento</CardTitle>
          <CardDescription>Riscos e necessidades que merecem atenção no ano selecionado.</CardDescription>
        </CardHeader>
        <CardContent>
          {planningAlerts.length ? <div className="space-y-3">
            {planningAlerts.map(item => <div key={item.id} className="flex flex-wrap items-start justify-between gap-2 rounded-lg border-l-4 border-amber-500 bg-muted/30 p-3">
              <div><p className="text-sm font-semibold">{item.title}</p><p className="text-xs text-muted-foreground">{item.description}</p></div>
              <p className="text-sm font-semibold tabular-nums">{formatBRL(item.amount)}</p>
            </div>)}
          </div> : <p className="text-sm text-muted-foreground">Nenhum alerta calculado para o período. Isso não substitui a conferência dos dados e das previsões.</p>}
        </CardContent>
      </Card>

      <Tabs defaultValue="visao" className="space-y-4">
        <TabsList className="h-auto flex-wrap justify-start">
          <TabsTrigger value="visao">Visão mensal</TabsTrigger>
          <TabsTrigger value="previsoes">Necessidades e previsões</TabsTrigger>
          <TabsTrigger value="beneficios">Benefícios</TabsTrigger>
          <TabsTrigger value="credito">Uso de crédito</TabsTrigger>
          <TabsTrigger value="relatorios">Relatórios e alertas</TabsTrigger>
          <TabsTrigger value="categorias">Categorias</TabsTrigger>
        </TabsList>

        <TabsContent value="visao">
          <Card>
            <CardHeader>
              <CardTitle>Fluxo projetado — {year}</CardTitle>
              <CardDescription>O resultado orçamentário não considera limite de cartão ou empréstimo como receita. O caixa realizado usa as datas efetivas de recebimento e pagamento.</CardDescription>
            </CardHeader>
            <CardContent>
              <div className="overflow-x-auto">
                <table className="w-full min-w-[850px] text-sm">
                  <thead><tr className="border-b text-left text-xs text-muted-foreground">
                    <th className="p-2">Mês</th><th className="p-2 text-right">Receitas</th><th className="p-2 text-right">Obrigações</th><th className="p-2 text-right">Necessidades</th><th className="p-2 text-right">Benefícios</th><th className="p-2 text-right">Resultado</th><th className="p-2 text-right">Crédito usado</th>
                  </tr></thead>
                  <tbody>{yearMonths.map(item => <tr key={item.period} className="border-b last:border-0">
                    <td className="p-2 font-medium">{monthTitle(item.period)}</td>
                    <td className="p-2 text-right tabular-nums">{formatBRL(item.incomeExpectedCents)}</td>
                    <td className="p-2 text-right tabular-nums">{formatBRL(item.obligationsExpectedCents)}</td>
                    <td className="p-2 text-right tabular-nums">{formatBRL(item.needsAfterBenefitsCents)}</td>
                    <td className="p-2 text-right tabular-nums">{formatBRL(item.benefitsPlannedCents)}</td>
                    <td className={"p-2 text-right font-semibold tabular-nums " + (item.budgetResultCents < 0 ? "text-destructive" : "text-emerald-600")}>{formatBRL(item.budgetResultCents)}</td>
                    <td className="p-2 text-right tabular-nums">{formatBRL(item.creditUsedCents)}</td>
                  </tr>)}</tbody>
                </table>
              </div>
              <p className="mt-3 text-xs text-muted-foreground">O horizonte carregado vai de {year} a {year + 4}. Meses sem previsões não recebem valores presumidos.</p>
            </CardContent>
          </Card>
        </TabsContent>

        <TabsContent value="previsoes" className="space-y-4">
          <Card>
            <CardHeader><CardTitle>Cadastrar necessidade ou previsão</CardTitle><CardDescription>Cadastre combustível, medicamentos, emergência, alimentação, manutenção e outras necessidades por competência. Os valores podem variar mês a mês.</CardDescription></CardHeader>
            <CardContent>
              <div className="grid gap-3 md:grid-cols-3">
                <div><Label>Competência</Label><Input type="month" value={forecast.period} onChange={e => setForecast(v => ({ ...v, period: e.target.value }))} /></div>
                <div><Label>Categoria</Label><Select value={forecast.categoryId} onValueChange={value => setForecast(v => ({ ...v, categoryId: value, subcategoryId: "" }))}><SelectTrigger><SelectValue placeholder="Selecione" /></SelectTrigger><SelectContent>{forecastCategoryOptions.map(item => <SelectItem key={item.id} value={item.id}>{item.name}{item.archived_at ? " (arquivada)" : ""}</SelectItem>)}</SelectContent></Select></div>
                <div><Label>Subcategoria</Label><Select value={forecast.subcategoryId} onValueChange={value => setForecast(v => ({ ...v, subcategoryId: value }))}><SelectTrigger><SelectValue placeholder="Opcional" /></SelectTrigger><SelectContent>{forecastSubcategoryOptions.map(item => <SelectItem key={item.id} value={item.id}>{item.name}{item.archived_at ? " (arquivada)" : ""}</SelectItem>)}</SelectContent></Select></div>
                <div className="md:col-span-2"><Label>Descrição da necessidade</Label><Input value={forecast.title} onChange={e => setForecast(v => ({ ...v, title: e.target.value }))} placeholder="Ex.: combustível, remédios, manutenção do veículo" /></div>
                <div><Label>Valor previsto (R$)</Label><Input value={forecast.planned} onChange={e => setForecast(v => ({ ...v, planned: e.target.value }))} placeholder="0,00" /></div>
                <div><Label>Valor realizado (opcional)</Label><Input value={forecast.actual} onChange={e => setForecast(v => ({ ...v, actual: e.target.value }))} placeholder="0,00" /></div>
                <div><Label>Mês realizado (se diferente)</Label><Input type="month" value={forecast.actualPeriod} onChange={e => setForecast(v => ({ ...v, actualPeriod: e.target.value }))} /></div>
              </div>
              <div className="mt-4 flex flex-wrap gap-2"><Button disabled={busy} onClick={() => void addForecast()}>{forecast.id ? "Salvar alterações" : "Salvar previsão"}</Button>{forecast.id && <Button variant="ghost" onClick={() => setForecast({ ...emptyForecast, id: undefined })}>Cancelar edição</Button>}</div>
            </CardContent>
          </Card>
          <Card>
            <CardHeader><CardTitle>Distribuir previsão ao longo do ano</CardTitle><CardDescription>Cadastre uma necessidade uma única vez e informe valores diferentes para cada mês. Deixe em branco os meses sem previsão.</CardDescription></CardHeader>
            <CardContent>
              <div className="grid gap-3 md:grid-cols-3">
                <div><Label>Categoria</Label><Select value={monthlyForecast.categoryId} onValueChange={value => setMonthlyForecast(v => ({ ...v, categoryId: value, subcategoryId: "" }))}><SelectTrigger><SelectValue placeholder="Selecione" /></SelectTrigger><SelectContent>{categories.map(item => <SelectItem key={item.id} value={item.id}>{item.name}</SelectItem>)}</SelectContent></Select></div>
                <div><Label>Subcategoria</Label><Select value={monthlyForecast.subcategoryId} onValueChange={value => setMonthlyForecast(v => ({ ...v, subcategoryId: value }))}><SelectTrigger><SelectValue placeholder="Opcional" /></SelectTrigger><SelectContent>{subcategories.filter(item => item.category_id === monthlyForecast.categoryId).map(item => <SelectItem key={item.id} value={item.id}>{item.name}</SelectItem>)}</SelectContent></Select></div>
                <div><Label>Necessidade</Label><Input value={monthlyForecast.title} onChange={e => setMonthlyForecast(v => ({ ...v, title: e.target.value }))} placeholder="Ex.: Combustível" /></div>
              </div>
              <div className="mt-4 grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4">
                {MONTHS.map((month, index) => {
                  const key = String(index + 1).padStart(2, "0");
                  return <div key={key}><Label>{month}/{year}</Label><Input inputMode="decimal" value={monthlyForecast.values[key] ?? ""} onChange={e => setMonthlyForecast(v => ({ ...v, values: { ...v.values, [key]: e.target.value } }))} placeholder="R$ —" /></div>;
                })}
              </div>
              <Button className="mt-4" disabled={busy} onClick={() => void addMonthlyForecast()}>Salvar previsões dos meses preenchidos</Button>
            </CardContent>
          </Card>
          <Card>
            <CardHeader><CardTitle>Previsões cadastradas</CardTitle><CardDescription>Registros próprios do planejamento; não alteram despesas ou receitas dos módulos de origem.</CardDescription></CardHeader>
            <CardContent><div className="overflow-x-auto"><table className="w-full min-w-[650px] text-sm">
              <thead><tr className="border-b text-left text-xs text-muted-foreground"><th className="p-2">Mês</th><th className="p-2">Categoria</th><th className="p-2">Necessidade</th><th className="p-2 text-right">Previsto</th><th className="p-2 text-right">Realizado</th><th className="p-2">Situação</th><th className="p-2">Ações</th></tr></thead>
              <tbody>{(data?.forecasts ?? []).map(item => <tr key={item.id} className="border-b last:border-0"><td className="p-2">{monthTitle(item.period)}</td><td className="p-2">{allCategories.find(c => c.id === item.categoryId)?.name ?? "—"}{item.subcategoryId ? " / " + (allSubcategories.find(s => s.id === item.subcategoryId)?.name ?? "") : ""}</td><td className="p-2">{item.title}</td><td className="p-2 text-right tabular-nums">{formatBRL(item.plannedCents)}</td><td className="p-2 text-right tabular-nums">{item.actualCents == null ? "—" : formatBRL(item.actualCents)}</td><td className="p-2">{item.status === "estimated" ? "Prevista" : item.status === "confirmed" ? "Confirmada" : item.status === "changed" ? "Alterada" : item.status === "cancelled" ? "Cancelada" : "Realizada"}</td><td className="p-2"><div className="flex gap-1"><Button size="sm" variant="ghost" onClick={() => editForecast(item)}>Editar</Button>{item.status !== "cancelled" && <Button size="sm" variant="ghost" disabled={busy} onClick={() => void cancelForecast(item)}>Cancelar</Button>}</div></td></tr>)}</tbody>
            </table></div></CardContent>
          </Card>
        </TabsContent>

        <TabsContent value="beneficios" className="space-y-4">
          <Card>
            <CardHeader><CardTitle>Cadastrar benefício</CardTitle><CardDescription>Vale-alimentação, vale-gás, vale-transporte, Prato Cheio e outros recursos vinculados a finalidades específicas.</CardDescription></CardHeader>
            <CardContent>
              <div className="grid gap-3 md:grid-cols-3">
                <div><Label>Nome</Label><Input value={benefit.name} onChange={e => setBenefit(v => ({ ...v, name: e.target.value }))} placeholder="Ex.: Vale-alimentação" /></div>
                <div><Label>Tipo</Label><Select value={benefit.benefitType} onValueChange={value => setBenefit(v => ({ ...v, benefitType: value }))}><SelectTrigger><SelectValue /></SelectTrigger><SelectContent><SelectItem value="food">Alimentação</SelectItem><SelectItem value="gas">Gás</SelectItem><SelectItem value="transport">Transporte</SelectItem><SelectItem value="social">Social</SelectItem><SelectItem value="health">Saúde</SelectItem><SelectItem value="other">Outro</SelectItem></SelectContent></Select></div>
                <div><Label>Órgão / fornecedor</Label><Input value={benefit.provider} onChange={e => setBenefit(v => ({ ...v, provider: e.target.value }))} placeholder="Opcional" /></div>
                <div><Label>Saldo inicial (R$)</Label><Input value={benefit.opening} onChange={e => setBenefit(v => ({ ...v, opening: e.target.value }))} /></div>
                <div><Label>Válido até (opcional)</Label><Input type="month" value={benefit.validThrough} onChange={e => setBenefit(v => ({ ...v, validThrough: e.target.value }))} /></div>
              </div>
              <div className="mt-4"><Label>Categorias que podem utilizar o benefício</Label><div className="mt-2 flex flex-wrap gap-3">{categories.map(item => <label key={item.id} className="flex items-center gap-2 text-sm"><input type="checkbox" checked={benefit.eligibleCategoryIds.includes(item.id)} onChange={e => setBenefit(v => ({ ...v, eligibleCategoryIds: e.target.checked ? [...v.eligibleCategoryIds, item.id] : v.eligibleCategoryIds.filter(id => id !== item.id) }))} />{item.name}</label>)}</div><p className="mt-1 text-xs text-muted-foreground">Sem categorias selecionadas, o benefício não terá restrição de categoria.</p></div>
              <Button className="mt-4" disabled={busy} onClick={() => void addBenefit()}>Salvar benefício</Button>
            </CardContent>
          </Card>
          <Card>
            <CardHeader><CardTitle>Movimentar benefício</CardTitle><CardDescription>Registre créditos previstos e recebidos, utilização prevista e real, ou valores vencidos.</CardDescription></CardHeader>
            <CardContent>
              <div className="grid gap-3 md:grid-cols-3">
                <div><Label>Benefício</Label><Select value={movement.benefitId} onValueChange={value => setMovement(v => ({ ...v, benefitId: value }))}><SelectTrigger><SelectValue placeholder="Selecione" /></SelectTrigger><SelectContent>{(data?.benefits ?? []).map(item => <SelectItem key={item.id} value={item.id}>{item.name}</SelectItem>)}</SelectContent></Select></div>
                <div><Label>Movimentação</Label><Select value={movement.kind} onValueChange={value => setMovement(v => ({ ...v, kind: value }))}><SelectTrigger><SelectValue /></SelectTrigger><SelectContent><SelectItem value="credit">Crédito / disponibilidade</SelectItem><SelectItem value="use">Utilização</SelectItem><SelectItem value="expiry">Vencimento</SelectItem></SelectContent></Select></div>
                <div><Label>Competência prevista</Label><Input type="month" value={movement.period} onChange={e => setMovement(v => ({ ...v, period: e.target.value }))} /></div>
                {movement.kind === "use" && <div><Label>Categoria atendida</Label><Select value={movement.categoryId} onValueChange={value => setMovement(v => ({ ...v, categoryId: value }))}><SelectTrigger><SelectValue placeholder="Selecione" /></SelectTrigger><SelectContent>{selectedMovementCategories.map(item => <SelectItem key={item.id} value={item.id}>{item.name}</SelectItem>)}</SelectContent></Select></div>}
                <div><Label>Valor previsto (R$)</Label><Input value={movement.planned} onChange={e => setMovement(v => ({ ...v, planned: e.target.value }))} placeholder="0,00" /></div>
                <div><Label>Valor efetivo (R$)</Label><Input value={movement.actual} onChange={e => setMovement(v => ({ ...v, actual: e.target.value }))} placeholder="Deixe vazio se ainda não ocorreu" /></div>
                <div><Label>Mês efetivo</Label><Input type="month" value={movement.actualPeriod} onChange={e => setMovement(v => ({ ...v, actualPeriod: e.target.value }))} /></div>
                <div className="md:col-span-3"><Label>Observação</Label><Input value={movement.note} onChange={e => setMovement(v => ({ ...v, note: e.target.value }))} /></div>
              </div>
              <Button className="mt-4" disabled={busy} onClick={() => void addBenefitMovement()}>Registrar movimentação</Button>
            </CardContent>
          </Card>
          <Card>
            <CardHeader><CardTitle>Saldos de benefícios</CardTitle><CardDescription>Disponibilidade planejada e saldo efetivo não são tratados como dinheiro livre.</CardDescription></CardHeader>
            <CardContent><div className="grid gap-3 md:grid-cols-2">{(data?.benefits ?? []).map(item => {
              const rows = benefitLedger.balances.filter(row => row.benefitId === item.id);
              const last = rows[rows.length - 1];
              return <div key={item.id} className="rounded-lg border p-3"><p className="font-semibold">{item.name}</p><div className="mt-2 grid grid-cols-2 gap-2 text-sm"><div><p className="text-xs text-muted-foreground">Saldo previsto</p><p className="font-semibold">{formatBRL(last?.closingPlannedCents ?? item.openingBalanceCents)}</p></div><div><p className="text-xs text-muted-foreground">Saldo efetivo</p><p className="font-semibold">{formatBRL(last?.closingActualCents ?? item.openingBalanceCents)}</p></div></div></div>;
            })}{!(data?.benefits ?? []).length && <p className="text-sm text-muted-foreground">Nenhum benefício cadastrado.</p>}</div></CardContent>
          </Card>
        </TabsContent>

        <TabsContent value="credito" className="space-y-4">
          <Card>
            <CardHeader><CardTitle>Registrar uso de crédito</CardTitle><CardDescription>Identifique em qual mês foi necessário usar cartão, empréstimo ou cheque especial para fechar as contas, separado de compras planejadas.</CardDescription></CardHeader>
            <CardContent>
              <div className="grid gap-3 md:grid-cols-2 xl:grid-cols-4">
                <div><Label>Mês de utilização</Label><Input type="month" value={credit.period} onChange={e => setCredit(v => ({ ...v, period: e.target.value }))} /></div>
                <div><Label>Valor utilizado (R$)</Label><Input value={credit.amount} onChange={e => setCredit(v => ({ ...v, amount: e.target.value }))} placeholder="0,00" /></div>
                <div><Label>Origem</Label><Select value={credit.source} onValueChange={value => setCredit(v => ({ ...v, source: value }))}><SelectTrigger><SelectValue /></SelectTrigger><SelectContent><SelectItem value="credit-card">Cartão de crédito</SelectItem><SelectItem value="loan">Empréstimo</SelectItem><SelectItem value="overdraft">Cheque especial</SelectItem><SelectItem value="other">Outro</SelectItem></SelectContent></Select></div>
                <div><Label>Finalidade</Label><Select value={credit.purpose} onValueChange={value => setCredit(v => ({ ...v, purpose: value }))}><SelectTrigger><SelectValue /></SelectTrigger><SelectContent><SelectItem value="cover-month">Fechar o mês</SelectItem><SelectItem value="planned-purchase">Compra planejada</SelectItem><SelectItem value="other">Outra finalidade</SelectItem></SelectContent></Select></div>
                <div className="md:col-span-2 xl:col-span-4"><Label>Observação</Label><Input value={credit.note} onChange={e => setCredit(v => ({ ...v, note: e.target.value }))} placeholder="Ex.: complemento de alimentação e contas domésticas" /></div>
              </div>
              <Button className="mt-4" disabled={busy} onClick={() => void addCreditUse()}>Registrar crédito utilizado</Button>
            </CardContent>
          </Card>
          <Card>
            <CardHeader><CardTitle>Cartões e limites conhecidos</CardTitle><CardDescription>Últimos saldos de limite registrados pelo acompanhamento financeiro. Limite não é renda nem superávit.</CardDescription></CardHeader>
            <CardContent><div className="grid gap-3 md:grid-cols-2">{(data?.cardProfiles ?? []).map(profile => {
              const snapshots = (data?.cardSnapshots ?? []).filter(row => row.account_id === profile.account_id)
                .sort((a, b) => String(b.captured_at).localeCompare(String(a.captured_at)));
              const snapshot = snapshots[0];
              const override = (data?.cardLimits ?? []).find(row => row.account_id === profile.account_id);
              const total = override?.limit_cents ?? snapshot?.total_limit_cents;
              const used = override?.used_cents ?? snapshot?.used_limit_cents;
              const available = snapshot?.available_limit_cents ?? (total != null && used != null ? Math.max(0, total - used) : null);
              return <div key={profile.account_id} className="rounded-lg border p-3"><p className="font-semibold">{profile.display_name || profile.card_brand || "Cartão"}</p><div className="mt-2 grid grid-cols-3 gap-2 text-sm"><div><p className="text-xs text-muted-foreground">Limite</p><p className="font-medium">{total == null ? "—" : formatBRL(total)}</p></div><div><p className="text-xs text-muted-foreground">Utilizado</p><p className="font-medium">{used == null ? "—" : formatBRL(used)}</p></div><div><p className="text-xs text-muted-foreground">Disponível</p><p className="font-medium">{available == null ? "—" : formatBRL(available)}</p></div></div></div>;
            })}{!(data?.cardProfiles ?? []).length && <p className="text-sm text-muted-foreground">Nenhum cartão vinculado ao planejamento anual.</p>}</div>
            {cardForecastQuery.isError && <p className="mt-3 text-xs text-amber-600">Não foi possível consultar todas as parcelas futuras dos cartões. As obrigações já registradas continuam disponíveis na projeção.</p>}
            {(cardForecastQuery.data?.warnings ?? []).map((warning, index) => <p key={index} className="mt-2 text-xs text-amber-600">{warning}</p>)}
            </CardContent>
          </Card>
          <Card>
            <CardHeader><CardTitle>Histórico de utilização</CardTitle><CardDescription>Crédito não aumenta receitas nem apaga o déficit orçamentário que motivou sua utilização.</CardDescription></CardHeader>
            <CardContent><div className="overflow-x-auto"><table className="w-full min-w-[600px] text-sm"><thead><tr className="border-b text-left text-xs text-muted-foreground"><th className="p-2">Mês</th><th className="p-2">Origem</th><th className="p-2">Finalidade</th><th className="p-2 text-right">Valor</th><th className="p-2">Observação</th></tr></thead><tbody>{(data?.creditUses ?? []).map(item => <tr key={item.id} className="border-b last:border-0"><td className="p-2">{monthTitle(item.period)}</td><td className="p-2">{item.source}</td><td className="p-2">{item.purpose === "cover-month" ? "Fechar o mês" : item.purpose === "planned-purchase" ? "Compra planejada" : "Outra"}</td><td className="p-2 text-right tabular-nums">{formatBRL(item.amountCents)}</td><td className="p-2">{item.note}</td></tr>)}</tbody></table></div></CardContent>
          </Card>
        </TabsContent>

        <TabsContent value="relatorios" className="space-y-4">
          <Card>
            <CardHeader>
              <CardTitle>Necessidades por categoria</CardTitle>
              <CardDescription>Comparação entre previsões, realização e cobertura por benefícios. Os compromissos existentes permanecem discriminados na visão mensal.</CardDescription>
            </CardHeader>
            <CardContent>
              <div className="overflow-x-auto">
                <table className="w-full min-w-[720px] text-sm">
                  <thead><tr className="border-b text-left text-xs text-muted-foreground">
                    <th className="p-2">Categoria</th><th className="p-2 text-right">Previsto</th>
                    <th className="p-2 text-right">Benefício previsto</th><th className="p-2 text-right">Necessidade em dinheiro</th>
                    <th className="p-2 text-right">Realizado</th><th className="p-2 text-right">Benefício utilizado</th>
                  </tr></thead>
                  <tbody>{categoryReport.map(item => <tr key={item.id} className="border-b last:border-0">
                    <td className="p-2 font-medium">{item.name}</td>
                    <td className="p-2 text-right tabular-nums">{formatBRL(item.planned)}</td>
                    <td className="p-2 text-right tabular-nums">{formatBRL(item.plannedBenefit)}</td>
                    <td className="p-2 text-right tabular-nums">{formatBRL(item.plannedNet)}</td>
                    <td className="p-2 text-right tabular-nums">{formatBRL(item.actual)}</td>
                    <td className="p-2 text-right tabular-nums">{formatBRL(item.actualBenefit)}</td>
                  </tr>)}</tbody>
                </table>
              </div>
              {!categoryReport.length && <p className="mt-3 text-sm text-muted-foreground">Ainda não há previsões ou realizações cadastradas nas categorias deste ano.</p>}
            </CardContent>
          </Card>
          <Card>
            <CardHeader><CardTitle>Resultado mensal e uso de crédito</CardTitle><CardDescription>Identifica quando o crédito foi utilizado para cobrir o mês, sem confundi-lo com renda.</CardDescription></CardHeader>
            <CardContent>
              <div className="overflow-x-auto">
                <table className="w-full min-w-[600px] text-sm">
                  <thead><tr className="border-b text-left text-xs text-muted-foreground"><th className="p-2">Mês</th><th className="p-2 text-right">Superávit / déficit</th><th className="p-2 text-right">Crédito para fechar o mês</th><th className="p-2 text-right">Crédito para compras</th></tr></thead>
                  <tbody>{yearMonths.map(item => <tr key={item.period} className="border-b last:border-0">
                    <td className="p-2">{monthTitle(item.period)}</td>
                    <td className={"p-2 text-right tabular-nums " + (item.budgetResultCents < 0 ? "text-destructive" : "text-emerald-600")}>{formatBRL(item.budgetResultCents)}</td>
                    <td className="p-2 text-right tabular-nums">{formatBRL(item.creditUsedToCoverMonthCents)}</td>
                    <td className="p-2 text-right tabular-nums">{formatBRL(item.creditUsedForPurchasesCents)}</td>
                  </tr>)}</tbody>
                </table>
              </div>
            </CardContent>
          </Card>
        </TabsContent>

        <TabsContent value="categorias" className="space-y-4">
          <Card>
            <CardHeader><CardTitle>Estrutura de categorias</CardTitle><CardDescription>Personalize categorias e subcategorias sem alterar os lançamentos financeiros de origem.</CardDescription></CardHeader>
            <CardContent>
              <div className="grid gap-3 md:grid-cols-2">
                <div className="space-y-2"><Label>{editingCategoryId ? "Editar categoria" : "Nova categoria"}</Label><Input value={categoryName} onChange={e => setCategoryName(e.target.value)} placeholder="Ex.: Educação" /><div className="flex flex-wrap gap-2"><Button variant="outline" disabled={busy} onClick={() => void addCategory()}>{editingCategoryId ? "Salvar categoria" : "Adicionar categoria"}</Button>{editingCategoryId && <Button variant="ghost" onClick={() => { setEditingCategoryId(undefined); setCategoryName(""); }}>Cancelar</Button>}</div></div>
                <div className="space-y-2"><Label>{editingSubcategoryId ? "Editar subcategoria" : "Nova subcategoria"}</Label><Select value={subcategoryCategory} onValueChange={setSubcategoryCategory}><SelectTrigger><SelectValue placeholder="Categoria principal" /></SelectTrigger><SelectContent>{categories.map(item => <SelectItem key={item.id} value={item.id}>{item.name}</SelectItem>)}</SelectContent></Select><Input value={subcategoryName} onChange={e => setSubcategoryName(e.target.value)} placeholder="Ex.: Combustível" /><div className="flex flex-wrap gap-2"><Button variant="outline" disabled={busy} onClick={() => void addSubcategory()}>{editingSubcategoryId ? "Salvar subcategoria" : "Adicionar subcategoria"}</Button>{editingSubcategoryId && <Button variant="ghost" onClick={() => { setEditingSubcategoryId(undefined); setSubcategoryName(""); }}>Cancelar</Button>}</div></div>
              </div>
              <div className="mt-4 rounded-lg border border-dashed p-4"><p className="text-sm text-muted-foreground">Adicione as categorias e subcategorias sugeridas que ainda não existirem. Seus cadastros personalizados serão preservados.</p><Button className="mt-3" variant="outline" disabled={busy} onClick={() => void seedCategories()}>Adicionar categorias sugeridas ausentes</Button></div>
              <div className="mt-5 grid gap-3 md:grid-cols-2 xl:grid-cols-3">{categories.map(item => <div key={item.id} className="rounded-lg border p-3"><div className="flex items-start justify-between gap-2"><p className="font-semibold">{item.name}</p><div className="flex gap-1"><Button size="sm" variant="ghost" onClick={() => { setEditingCategoryId(item.id); setCategoryName(item.name); }}>Editar</Button><Button size="sm" variant="ghost" disabled={busy} onClick={() => void archiveCategory(item.id)}>Arquivar</Button></div></div><ul className="mt-2 space-y-1 text-sm text-muted-foreground">{subcategories.filter(sub => sub.category_id === item.id).map(sub => <li key={sub.id} className="flex items-center justify-between gap-2"><span>• {sub.name}</span><div className="flex gap-1"><Button size="sm" variant="ghost" onClick={() => { setEditingSubcategoryId(sub.id); setSubcategoryCategory(item.id); setSubcategoryName(sub.name); }}>Editar</Button><Button size="sm" variant="ghost" disabled={busy} onClick={() => void archiveSubcategory(sub.id)}>Arquivar</Button></div></li>)}</ul></div>)}</div>
            </CardContent>
          </Card>
        </TabsContent>
      </Tabs>
    </div>
  </AppShell>;
}
