import { useState, type FormEvent, type ReactNode } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { toast } from "sonner";
import {
  Activity, ArrowDownLeft, ArrowLeftRight, ArrowUpRight, CreditCard,
  Landmark, Plus, RefreshCw, ShieldCheck, Wallet,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import {
  createFinanceAccount, createFinanceMovement, createReceivable, createSalesContract, createRevenueSource, createExpenseSource, generateFinanceRecurringSchedules,
  recordFinanceReceipt, createObligation, recordFinancePayment, createCardInvoice,
  createCardPurchase, recordCardInvoicePayment, createLoan, recordLoanEvent,
  reconcileFinanceMovement, getFinanceDashboard,
} from "@/lib/finance/finance-core.functions";
import {
  createOpenFinanceConnectToken, getOpenFinanceCredentialStatus, getUnreconciledProviderTransactions,
  removeOpenFinanceItem, saveOpenFinanceItem, syncOpenFinanceWorkspace, updateOpenFinanceCredentials,
} from "@/lib/finance/open-finance.functions";
import { buildCardInstallmentSchedule } from "@/lib/finance/finance-projections";

type AnyRow = {
  id: string;
  workspace_id?: string;
  account_id?: string | null;
  card_id?: string | null;
  loan_id?: string;
  provider_account_id?: string;
  account_kind?: string;
  movement_type?: string;
  direction?: string;
  origin?: string;
  name?: string;
  institution?: string;
  currency_code?: string;
  number_masked?: string;
  opening_balance_cents?: number;
  opening_balance_date?: string | null;
  is_active?: boolean;
  created_at?: string;
  ledger_balance_cents?: number;
  card_kind?: string;
  brand?: string;
  holder_name?: string;
  last_four?: string;
  credit_limit_cents?: number;
  closing_day?: number | null;
  due_day?: number | null;
  payment_account_id?: string | null;
  category_kind?: string;
  parent_id?: string | null;
  color?: string;
  position?: number;
  occurred_at?: string;
  due_on?: string;
  status?: string;
  source_account_id?: string | null;
  destination_account_id?: string | null;
  source_contact_id?: string | null;
  destination_contact_id?: string | null;
  source_label?: string;
  destination_label?: string;
  category_id?: string | null;
  description?: string;
  source_module?: string;
  period?: string;
  closing_on?: string | null;
  total_cents?: number;
  invoice_confirmed?: boolean;
  projected_cents?: number;
  projection_source?: string;
  installment_count?: number;
  obligations_cents?: number;
  cards_cents?: number;
  loan_repayments_cents?: number;
  total_commitments_cents?: number;
  expected_cents?: number;
  received_cents?: number;
  open_cents?: number;
  receivable_count?: number;
  provider?: string;
  connection_name?: string;
  connection_slot?: string;
  last_sync_at?: string | null;
  last_error?: string;
  balance_status?: string;
  paid_cents?: number;
  buyer_name?: string;
  down_payment_cents?: number;
  signed_on?: string | null;
  counterparty_name?: string;
  loan_title?: string;
  principal_cents?: number;
  first_due_on?: string | null;
  number?: number;
  interest_cents?: number;
  fees_cents?: number;
  external_item_id?: string;
  external_transaction_id?: string;
  amount_cents?: number;
  transaction_date?: string;
  merchant_name?: string;
  provider_status?: string;
  openCents?: number;
  matchedCents?: number;
  [key: string]: unknown;
};
type FinanceData = {
  workspaceId: string;
  accounts: AnyRow[];
  balances: AnyRow[];
  cards: AnyRow[];
  categories: AnyRow[];
  movements: AnyRow[];
  invoices: AnyRow[];
  cardProjection: AnyRow[];
  monthlyCommitments: AnyRow[];
  monthlyReceivables: AnyRow[];
  providerItems: AnyRow[];
  receivableRows: AnyRow[];
  obligationRows: AnyRow[];
  salesContracts: AnyRow[];
  loans: AnyRow[];
  loanInstallments: AnyRow[];
};

const currency = (value: unknown) => new Intl.NumberFormat("pt-BR", { style: "currency", currency: "BRL" })
  .format(Number(value ?? 0) / 100);
const cents = (value: string) => {
  const normalized = value.trim().replace(/\./g, "").replace(",", ".");
  const parsed = Number(normalized);
  return Number.isFinite(parsed) ? Math.round(parsed * 100) : 0;
};
const today = () => new Date().toISOString().slice(0, 10);
const isoAtNoon = (day: string) => new Date(day + "T12:00:00").toISOString();
const monthNow = () => today().slice(0, 7);
const periodLabel = (period: string) => {
  const [year, month] = period.split("-").map(Number);
  return new Date(Date.UTC(year!, month! - 1, 1)).toLocaleDateString("pt-BR", { month: "long", year: "numeric", timeZone: "UTC" });
};
const accountKindLabel: Record<string, string> = {
  cash: "Dinheiro em espécie", wallet: "Carteira", checking: "Conta corrente",
  savings: "Poupança", investment: "Investimento", credit_card: "Cartão de crédito", other: "Outra conta",
};
const movementLabel: Record<string, string> = {
  income: "Receita", expense: "Despesa", transfer: "Transferência",
  card_purchase: "Compra no cartão", card_payment: "Pagamento de fatura",
  loan_disbursement: "Crédito de empréstimo", loan_repayment: "Amortização de empréstimo",
  adjustment: "Ajuste",
};

function useRefreshFinance() {
  const client = useQueryClient();
  return () => client.invalidateQueries({ queryKey: ["finance-dashboard"] });
}

function Field({ label, children }: { label: string; children: ReactNode }) {
  return <div className="space-y-1.5"><Label>{label}</Label>{children}</div>;
}

function AccountPanel({ data }: { data: FinanceData }) {
  const create = useServerFn(createFinanceAccount);
  const refresh = useRefreshFinance();
  const [kind, setKind] = useState("checking");
  const [name, setName] = useState("");
  const [institution, setInstitution] = useState("");
  const [opening, setOpening] = useState("0");
  const [lastFour, setLastFour] = useState("");
  const [brand, setBrand] = useState("OTHER");
  const [limit, setLimit] = useState("0");
  const [closingDay, setClosingDay] = useState("10");
  const [dueDay, setDueDay] = useState("20");
  const [busy, setBusy] = useState(false);
  const balanceMap = new Map(data.balances.map(row => [row.account_id, Number(row.ledger_balance_cents)]));
  const submit = async (event: FormEvent) => {
    event.preventDefault();
    setBusy(true);
    try {
      await create({ data: {
        account_kind: kind as "cash" | "wallet" | "checking" | "savings" | "investment" | "credit_card" | "other",
        name, institution, opening_balance_cents: cents(opening), opening_balance_date: today(),
        card: kind === "credit_card" ? {
          card_kind: "credit", brand: brand as "VISA" | "MASTERCARD" | "ELO" | "AMEX" | "HIPERCARD" | "OTHER",
          holder_name: "", last_four: lastFour, credit_limit_cents: cents(limit),
          closing_day: Number(closingDay), due_day: Number(dueDay), payment_account_id: null,
        } : null,
      } });
      toast.success("Conta ou cartão cadastrado.");
      setName(""); setInstitution(""); setOpening("0"); setLastFour("");
      await refresh();
    } catch (error) { toast.error(error instanceof Error ? error.message : "Falha ao cadastrar."); }
    finally { setBusy(false); }
  };
  return <div className="grid gap-5 xl:grid-cols-[minmax(280px,0.8fr)_1.2fr]">
    <Card>
      <CardHeader><CardTitle>Adicionar conta ou carteira</CardTitle><CardDescription>Cadastro manual não exige conexão bancária.</CardDescription></CardHeader>
      <CardContent>
        <form className="space-y-3" onSubmit={event => void submit(event)}>
          <Field label="Tipo"><select className="h-9 w-full rounded-md border bg-background px-3 text-sm" value={kind} onChange={event => setKind(event.target.value)}>
            <option value="checking">Conta corrente</option><option value="savings">Poupança</option><option value="cash">Dinheiro em espécie</option><option value="wallet">Carteira</option><option value="investment">Investimento</option><option value="other">Outra conta</option><option value="credit_card">Cartão de crédito</option>
          </select></Field>
          <Field label="Nome"><Input required value={name} onChange={event => setName(event.target.value)} placeholder="Ex.: Conta principal, carteira..." /></Field>
          <Field label="Instituição / banco"><Input value={institution} onChange={event => setInstitution(event.target.value)} placeholder="Opcional" /></Field>
          <Field label="Saldo inicial (R$)"><Input inputMode="decimal" value={opening} onChange={event => setOpening(event.target.value)} /></Field>
          {kind === "credit_card" && <>
            <Field label="Bandeira"><select className="h-9 w-full rounded-md border bg-background px-3 text-sm" value={brand} onChange={event => setBrand(event.target.value)}><option value="VISA">Visa</option><option value="MASTERCARD">Mastercard</option><option value="ELO">Elo</option><option value="AMEX">American Express</option><option value="HIPERCARD">Hipercard</option><option value="OTHER">Outra</option></select></Field>
            <Field label="Final do cartão"><Input inputMode="numeric" maxLength={4} value={lastFour} onChange={event => setLastFour(event.target.value.replace(/\D/g, "").slice(0, 4))} /></Field>
            <Field label="Limite (R$)"><Input inputMode="decimal" value={limit} onChange={event => setLimit(event.target.value)} /></Field>
            <div className="grid grid-cols-2 gap-3"><Field label="Dia de fechamento"><Input type="number" min="1" max="31" value={closingDay} onChange={event => setClosingDay(event.target.value)} /></Field><Field label="Dia de vencimento"><Input type="number" min="1" max="31" value={dueDay} onChange={event => setDueDay(event.target.value)} /></Field></div>
          </>}
          <Button type="submit" disabled={busy || !name.trim()}><Plus className="mr-2 size-4" />{busy ? "Salvando..." : "Cadastrar"}</Button>
        </form>
      </CardContent>
    </Card>
    <Card>
      <CardHeader><CardTitle>Carteiras, contas e cartões</CardTitle><CardDescription>Saldo contábil calculado pelos lançamentos próprios; saldo Open Finance fica registrado separadamente como evidência bancária.</CardDescription></CardHeader>
      <CardContent className="space-y-3">
        {data.accounts.length === 0 && <p className="text-sm text-muted-foreground">Nenhuma conta cadastrada.</p>}
        {data.accounts.map(account => {
          const card = data.cards.find(row => row.account_id === account.id);
          return <div key={account.id} className="flex flex-wrap items-center justify-between gap-3 rounded-xl border p-3">
            <div className="flex min-w-0 items-center gap-3"><div className="grid size-10 shrink-0 place-items-center rounded-xl bg-muted">{account.account_kind === "credit_card" ? <CreditCard className="size-5" /> : <Landmark className="size-5" />}</div>
              <div className="min-w-0"><p className="truncate font-semibold">{account.name}</p><p className="text-xs text-muted-foreground">{accountKindLabel[account.account_kind]} · {account.institution || (account.origin === "open_finance" ? "Open Finance" : "Cadastro manual")}{card?.last_four ? " · •••• " + card.last_four : ""}</p>
                {card && <p className="text-xs text-muted-foreground">Fecha dia {card.closing_day ?? "—"} · vence dia {card.due_day ?? "—"}</p>}
              </div>
            </div>
            <div className="text-right"><p className="font-semibold tabular-nums">{currency(balanceMap.get(account.id) ?? account.opening_balance_cents)}</p>
              {card && <p className="text-xs text-muted-foreground">Limite {currency(card.credit_limit_cents)}</p>}
            </div>
          </div>;
        })}
      </CardContent>
    </Card>
  </div>;
}

function MovementPanel({ data }: { data: FinanceData }) {
  const create = useServerFn(createFinanceMovement);
  const refresh = useRefreshFinance();
  const [kind, setKind] = useState<"income" | "expense" | "transfer">("expense");
  const [amount, setAmount] = useState("");
  const [occurred, setOccurred] = useState(today());
  const [source, setSource] = useState("");
  const [destination, setDestination] = useState("");
  const [sourceLabel, setSourceLabel] = useState("");
  const [destinationLabel, setDestinationLabel] = useState("");
  const [category, setCategory] = useState("");
  const [description, setDescription] = useState("");
  const [busy, setBusy] = useState(false);
  const filteredCategories = data.categories.filter(row => row.category_kind === (kind === "income" ? "income" : "expense"));
  const accounts = data.accounts.filter(row => row.is_active);
  const submit = async (event: FormEvent) => {
    event.preventDefault();
    setBusy(true);
    try {
      await create({ data: {
        movement_type: kind, amount_cents: cents(amount), occurred_at: isoAtNoon(occurred),
        source_account_id: kind === "income" ? null : source || null,
        destination_account_id: kind === "income" ? destination || null : kind === "transfer" ? destination || null : null,
        source_label: kind === "income" ? sourceLabel : kind === "transfer" ? "" : "",
        destination_label: kind === "expense" ? destinationLabel : "",
        category_id: kind === "transfer" ? null : category || null,
        description, status: "posted",
      } });
      toast.success("Lançamento registrado.");
      setAmount(""); setDescription(""); setSourceLabel(""); setDestinationLabel("");
      await refresh();
    } catch (error) { toast.error(error instanceof Error ? error.message : "Falha ao registrar."); }
    finally { setBusy(false); }
  };
  return <div className="grid gap-5 xl:grid-cols-[minmax(280px,0.8fr)_1.2fr]">
    <Card><CardHeader><CardTitle>Novo lançamento</CardTitle><CardDescription>Registre origem, destino e conta movimentada.</CardDescription></CardHeader>
      <CardContent><form className="space-y-3" onSubmit={event => void submit(event)}>
        <Field label="Natureza"><select className="h-9 w-full rounded-md border bg-background px-3 text-sm" value={kind} onChange={event => { setKind(event.target.value as typeof kind); setCategory(""); }}><option value="expense">Despesa</option><option value="income">Receita</option><option value="transfer">Transferência entre contas</option></select></Field>
        <Field label="Valor (R$)"><Input required inputMode="decimal" value={amount} onChange={event => setAmount(event.target.value)} placeholder="0,00" /></Field>
        <Field label="Data"><Input type="date" required value={occurred} onChange={event => setOccurred(event.target.value)} /></Field>
        {kind !== "income" && <Field label="Conta de origem"><select required className="h-9 w-full rounded-md border bg-background px-3 text-sm" value={source} onChange={event => setSource(event.target.value)}><option value="">Selecione</option>{accounts.map(a => <option key={a.id} value={a.id}>{a.name}</option>)}</select></Field>}
        {kind !== "expense" && <Field label="Conta de destino"><select required className="h-9 w-full rounded-md border bg-background px-3 text-sm" value={destination} onChange={event => setDestination(event.target.value)}><option value="">Selecione</option>{accounts.map(a => <option key={a.id} value={a.id}>{a.name}</option>)}</select></Field>}
        {kind === "income" && <Field label="Origem do dinheiro"><Input required value={sourceLabel} onChange={event => setSourceLabel(event.target.value)} placeholder="Ex.: salário, cliente, benefício..." /></Field>}
        {kind === "expense" && <Field label="Destino do dinheiro"><Input required value={destinationLabel} onChange={event => setDestinationLabel(event.target.value)} placeholder="Ex.: mercado, fornecedor, serviço..." /></Field>}
        {kind !== "transfer" && <Field label="Categoria"><select className="h-9 w-full rounded-md border bg-background px-3 text-sm" value={category} onChange={event => setCategory(event.target.value)}><option value="">Sem categoria</option>{filteredCategories.map(row => <option key={row.id} value={row.id}>{row.name}</option>)}</select></Field>}
        <Field label="Descrição"><Input value={description} onChange={event => setDescription(event.target.value)} placeholder="Detalhes do lançamento" /></Field>
        <Button type="submit" disabled={busy || cents(amount) <= 0 || (kind !== "income" && !source) || (kind !== "expense" && !destination)}><Plus className="mr-2 size-4" />{busy ? "Registrando..." : "Registrar lançamento"}</Button>
      </form></CardContent>
    </Card>
    <Card><CardHeader><CardTitle>Lançamentos recentes</CardTitle><CardDescription>Movimentos próprios do JARVAS, não apenas o extrato importado.</CardDescription></CardHeader>
      <CardContent className="space-y-2">
        {data.movements.length === 0 && <p className="text-sm text-muted-foreground">Ainda não há lançamentos.</p>}
        {data.movements.map(row => <div key={row.id} className="flex items-center justify-between gap-3 border-b pb-2 last:border-0">
          <div className="min-w-0"><p className="truncate font-medium">{row.description || movementLabel[row.movement_type]}</p><p className="truncate text-xs text-muted-foreground">{row.source_label || row.source_account_id || "Origem externa"} → {row.destination_label || row.destination_account_id || "Destino externo"} · {new Date(row.occurred_at).toLocaleDateString("pt-BR")}</p></div>
          <p className="shrink-0 font-semibold tabular-nums">{currency(row.amount_cents)}</p>
        </div>)}
      </CardContent>
    </Card>
  </div>;
}

function ReceivablesPanel({ data }: { data: FinanceData }) {
  const create = useServerFn(createReceivable);
  const createContract = useServerFn(createSalesContract);
  const createSource = useServerFn(createRevenueSource);
  const receive = useServerFn(recordFinanceReceipt);
  const refresh = useRefreshFinance();
  const [title, setTitle] = useState("");
  const [amount, setAmount] = useState("");
  const [due, setDue] = useState(today());
  const [category, setCategory] = useState(data.categories.find(row => row.category_kind === "income")?.id ?? "");
  const [buyer, setBuyer] = useState("");
  const [contractTitle, setContractTitle] = useState("");
  const [contractTotal, setContractTotal] = useState("");
  const [down, setDown] = useState("0");
  const [count, setCount] = useState("6");
  const [firstDue, setFirstDue] = useState(today());
  const [busy, setBusy] = useState(false);
  const [sourceTitle, setSourceTitle] = useState("");
  const [sourceKind, setSourceKind] = useState("extra_income");
  const [sourceAmount, setSourceAmount] = useState("");
  const [sourceDue, setSourceDue] = useState(today());
  const [sourceRecurring, setSourceRecurring] = useState(false);
  const [sourceRecurrence, setSourceRecurrence] = useState("monthly");
  const [receiptFor, setReceiptFor] = useState("");
  const [receiptAmount, setReceiptAmount] = useState("");
  const [receiptAccount, setReceiptAccount] = useState("");
  const accounts = data.accounts.filter(row => row.account_kind !== "credit_card");
  const incomeCategories = data.categories.filter(row => row.category_kind === "income");
  const submit = async (event: FormEvent) => {
    event.preventDefault(); setBusy(true);
    try {
      await create({ data: { source_id: null, category_id: category, contact_id: null, title, due_on: due, expected_cents: cents(amount), notes: "" } });
      toast.success("Recebível cadastrado."); setTitle(""); setAmount(""); await refresh();
    } catch (error) { toast.error(error instanceof Error ? error.message : "Falha ao cadastrar recebível."); }
    finally { setBusy(false); }
  };
  const submitContract = async (event: FormEvent) => {
    event.preventDefault(); setBusy(true);
    try {
      const totalCents = cents(contractTotal), downCents = cents(down), installments = Number(count);
      const remaining = totalCents - downCents;
      const schedule = installments > 0 ? buildCardInstallmentSchedule({
        installmentNumber: 1, totalInstallments: installments, totalCents: remaining, firstDueOn: firstDue,
      }) : [];
      await createContract({ data: {
        contact_id: null, buyer_name: buyer, buyer_document: "", title: contractTitle,
        total_cents: totalCents, down_payment_cents: downCents, installment_count: installments,
        interest_percent: 0, fine_percent: 0, correction_index: "none", signed_on: today(),
        category_id: category, status: "active", terms: {}, notes: "",
        installments: schedule.map(row => ({ due_on: row.dueOn, amount_cents: row.amountCents })),
        request_id: crypto.randomUUID(),
      } });
      toast.success("Contrato e cronograma de recebíveis criados.");
      setBuyer(""); setContractTitle(""); setContractTotal(""); setDown("0"); await refresh();
    } catch (error) { toast.error(error instanceof Error ? error.message : "Falha ao criar contrato."); }
    finally { setBusy(false); }
  };
  const submitSource = async (event: FormEvent) => {
    event.preventDefault(); setBusy(true);
    try {
      await createSource({ data: {
        title: sourceTitle, source_kind: sourceKind as "salary" | "benefit" | "sale" | "loan_return" | "extra_income" | "donation" | "investment_return" | "other",
        category_id: category, contact_id: null, expected_cents: cents(sourceAmount), first_due_on: sourceDue,
        recurring: sourceRecurring, recurrence: sourceRecurring ? sourceRecurrence as "weekly" | "monthly" | "quarterly" | "yearly" : "none",
        details: {},
      } });
      toast.success("Origem de receita criada e previsões geradas.");
      setSourceTitle(""); setSourceAmount(""); await refresh();
    } catch (error) { toast.error(error instanceof Error ? error.message : "Falha ao criar origem."); }
    finally { setBusy(false); }
  };
  const submitReceipt = async (event: FormEvent) => {
    event.preventDefault(); setBusy(true);
    try {
      await receive({ data: { receivable_id: receiptFor, account_id: receiptAccount, amount_cents: cents(receiptAmount), received_at: isoAtNoon(today()), request_id: crypto.randomUUID(), notes: "" } });
      toast.success("Recebimento lançado e vinculado ao caixa.");
      setReceiptAmount(""); await refresh();
    } catch (error) { toast.error(error instanceof Error ? error.message : "Falha ao registrar recebimento."); }
    finally { setBusy(false); }
  };
  return <div className="space-y-5">
    <div className="grid gap-5 xl:grid-cols-2">
      <Card><CardHeader><CardTitle>Recebível avulso</CardTitle><CardDescription>Receita prevista com vencimento e categoria.</CardDescription></CardHeader><CardContent>
        <form className="space-y-3" onSubmit={event => void submit(event)}>
          <Field label="Descrição"><Input required value={title} onChange={event => setTitle(event.target.value)} /></Field>
          <div className="grid grid-cols-2 gap-3"><Field label="Valor (R$)"><Input required inputMode="decimal" value={amount} onChange={event => setAmount(event.target.value)} /></Field><Field label="Vencimento"><Input type="date" required value={due} onChange={event => setDue(event.target.value)} /></Field></div>
          <Field label="Categoria"><select className="h-9 w-full rounded-md border bg-background px-3 text-sm" value={category} onChange={event => setCategory(event.target.value)}>{incomeCategories.map(row => <option key={row.id} value={row.id}>{row.name}</option>)}</select></Field>
          <Button type="submit" disabled={busy || !category || cents(amount) <= 0}><Plus className="mr-2 size-4" />Criar recebível</Button>
        </form>
      </CardContent></Card>
      <Card><CardHeader><CardTitle>Contrato de venda parcelada</CardTitle><CardDescription>Entrada e parcelas geradas com soma exata em centavos.</CardDescription></CardHeader><CardContent>
        <form className="space-y-3" onSubmit={event => void submitContract(event)}>
          <Field label="Comprador"><Input required value={buyer} onChange={event => setBuyer(event.target.value)} /></Field>
          <Field label="Contrato / venda"><Input required value={contractTitle} onChange={event => setContractTitle(event.target.value)} /></Field>
          <div className="grid grid-cols-2 gap-3"><Field label="Valor total (R$)"><Input required inputMode="decimal" value={contractTotal} onChange={event => setContractTotal(event.target.value)} /></Field><Field label="Entrada (R$)"><Input inputMode="decimal" value={down} onChange={event => setDown(event.target.value)} /></Field></div>
          <div className="grid grid-cols-2 gap-3"><Field label="Quantidade de parcelas"><Input type="number" min="0" max="600" value={count} onChange={event => setCount(event.target.value)} /></Field><Field label="1º vencimento"><Input type="date" value={firstDue} onChange={event => setFirstDue(event.target.value)} /></Field></div>
          <Field label="Categoria"><select className="h-9 w-full rounded-md border bg-background px-3 text-sm" value={category} onChange={event => setCategory(event.target.value)}>{incomeCategories.map(row => <option key={row.id} value={row.id}>{row.name}</option>)}</select></Field>
          <Button type="submit" disabled={busy || !buyer.trim() || !contractTitle.trim() || !category || cents(contractTotal) <= 0 || cents(down) > cents(contractTotal) || (Number(count) === 0 && cents(down) !== cents(contractTotal)) || (Number(count) > 0 && cents(contractTotal) === cents(down))}><Plus className="mr-2 size-4" />Criar contrato e parcelas</Button>
        </form>
      </CardContent></Card>
    </div>
      <Card><CardHeader><CardTitle>Origem de receita e recorrência</CardTitle><CardDescription>Cadastre salário, benefício, renda extra ou outra fonte; o sistema cria os recebíveis previstos para os próximos 24 meses.</CardDescription></CardHeader><CardContent>
        <form className="space-y-3" onSubmit={event => void submitSource(event)}>
          <Field label="Nome da origem"><Input required value={sourceTitle} onChange={event => setSourceTitle(event.target.value)} placeholder="Ex.: Salário, aluguel recebido..." /></Field>
          <div className="grid grid-cols-2 gap-3"><Field label="Tipo"><select className="h-9 w-full rounded-md border bg-background px-3 text-sm" value={sourceKind} onChange={event => setSourceKind(event.target.value)}><option value="salary">Salário</option><option value="benefit">Benefício</option><option value="sale">Venda</option><option value="extra_income">Renda extra</option><option value="investment_return">Rendimento</option><option value="donation">Doação</option><option value="other">Outra</option></select></Field><Field label="Valor previsto (R$)"><Input required inputMode="decimal" value={sourceAmount} onChange={event => setSourceAmount(event.target.value)} /></Field></div>
          <Field label="Primeiro vencimento"><Input type="date" value={sourceDue} onChange={event => setSourceDue(event.target.value)} /></Field>
          <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={sourceRecurring} onChange={event => setSourceRecurring(event.target.checked)} /> Receita recorrente</label>
          {sourceRecurring && <Field label="Periodicidade"><select className="h-9 w-full rounded-md border bg-background px-3 text-sm" value={sourceRecurrence} onChange={event => setSourceRecurrence(event.target.value)}><option value="weekly">Semanal</option><option value="monthly">Mensal</option><option value="quarterly">Trimestral</option><option value="yearly">Anual</option></select></Field>}
          <Button type="submit" disabled={busy || !category || !sourceTitle.trim() || cents(sourceAmount) <= 0}>Criar origem e gerar previsões</Button>
        </form>
      </CardContent></Card>
    <div className="grid gap-5 xl:grid-cols-[1fr_1fr]">
      <Card><CardHeader><CardTitle>Recebíveis em aberto</CardTitle></CardHeader><CardContent className="space-y-2">
        {data.receivableRows.filter(row => row.balance_status !== "received" && row.balance_status !== "cancelled").map(row => <div key={row.id} className="flex items-center justify-between gap-3 border-b pb-2 text-sm last:border-0"><div><p className="font-medium">{row.title}</p><p className="text-xs text-muted-foreground">{row.due_on} · {row.balance_status}</p></div><div className="text-right"><p className="font-semibold">{currency(row.open_cents)}</p><p className="text-xs text-muted-foreground">de {currency(row.expected_cents)}</p></div></div>)}
        {data.receivableRows.length === 0 && <p className="text-sm text-muted-foreground">Nenhum recebível cadastrado.</p>}
      </CardContent></Card>
      <Card><CardHeader><CardTitle>Registrar recebimento</CardTitle><CardDescription>O evento cria o movimento de entrada no mesmo processo.</CardDescription></CardHeader><CardContent>
        <form className="space-y-3" onSubmit={event => void submitReceipt(event)}>
          <Field label="Recebível"><select required className="h-9 w-full rounded-md border bg-background px-3 text-sm" value={receiptFor} onChange={event => setReceiptFor(event.target.value)}><option value="">Selecione</option>{data.receivableRows.filter(row => row.open_cents > 0 && row.balance_status !== "cancelled").map(row => <option key={row.id} value={row.id}>{row.title} · {currency(row.open_cents)}</option>)}</select></Field>
          <Field label="Conta de destino"><select required className="h-9 w-full rounded-md border bg-background px-3 text-sm" value={receiptAccount} onChange={event => setReceiptAccount(event.target.value)}><option value="">Selecione</option>{accounts.map(row => <option key={row.id} value={row.id}>{row.name}</option>)}</select></Field>
          <Field label="Valor recebido (R$)"><Input required inputMode="decimal" value={receiptAmount} onChange={event => setReceiptAmount(event.target.value)} /></Field>
          <Button type="submit" disabled={busy || !receiptFor || !receiptAccount || cents(receiptAmount) <= 0}>Registrar recebimento</Button>
        </form>
      </CardContent></Card>
    </div>
    <Card><CardHeader><CardTitle>Contratos de venda</CardTitle></CardHeader><CardContent className="space-y-2">
      {data.salesContracts.map(row => <div key={row.id} className="flex flex-wrap justify-between gap-2 border-b pb-2 text-sm last:border-0"><div><p className="font-medium">{row.title}</p><p className="text-xs text-muted-foreground">{row.buyer_name} · {row.installment_count} parcelas · {row.status}</p></div><p className="font-semibold">{currency(row.total_cents)}</p></div>)}
      {data.salesContracts.length === 0 && <p className="text-sm text-muted-foreground">Nenhum contrato de venda cadastrado.</p>}
    </CardContent></Card>
  </div>;
}

function ObligationsPanel({ data }: { data: FinanceData }) {
  const create = useServerFn(createObligation);
  const createSource = useServerFn(createExpenseSource);
  const pay = useServerFn(recordFinancePayment);
  const refresh = useRefreshFinance();
  const expenseCategories = data.categories.filter(row => row.category_kind === "expense");
  const accounts = data.accounts.filter(row => row.account_kind !== "credit_card");
  const [title, setTitle] = useState("");
  const [amount, setAmount] = useState("");
  const [due, setDue] = useState(today());
  const [category, setCategory] = useState(expenseCategories[0]?.id ?? "");
  const [sourceTitle, setSourceTitle] = useState("");
  const [sourceAmount, setSourceAmount] = useState("");
  const [sourceDue, setSourceDue] = useState(today());
  const [sourceRecurring, setSourceRecurring] = useState(false);
  const [sourceRecurrence, setSourceRecurrence] = useState("monthly");
  const [payFor, setPayFor] = useState("");
  const [payAccount, setPayAccount] = useState("");
  const [payAmount, setPayAmount] = useState("");
  const [busy, setBusy] = useState(false);
  const submit = async (event: FormEvent) => {
    event.preventDefault(); setBusy(true);
    try {
      await create({ data: { source_id: null, category_id: category, contact_id: null, title, due_on: due, expected_cents: cents(amount), notes: "" } });
      toast.success("Despesa prevista cadastrada."); setTitle(""); setAmount(""); await refresh();
    } catch (error) { toast.error(error instanceof Error ? error.message : "Falha ao cadastrar despesa."); }
    finally { setBusy(false); }
  };
  const submitSource = async (event: FormEvent) => {
    event.preventDefault(); setBusy(true);
    try {
      await createSource({ data: {
        title: sourceTitle, source_kind: sourceRecurring ? "recurring" : "one_off",
        category_id: category, contact_id: null, expected_cents: cents(sourceAmount), first_due_on: sourceDue,
        recurring: sourceRecurring, recurrence: sourceRecurring ? sourceRecurrence as "weekly" | "monthly" | "quarterly" | "yearly" : "none",
        details: {},
      } });
      toast.success("Origem de despesa criada e obrigações previstas geradas.");
      setSourceTitle(""); setSourceAmount(""); await refresh();
    } catch (error) { toast.error(error instanceof Error ? error.message : "Falha ao criar origem."); }
    finally { setBusy(false); }
  };
  const submitPayment = async (event: FormEvent) => {
    event.preventDefault(); setBusy(true);
    try {
      await pay({ data: { obligation_id: payFor, account_id: payAccount, amount_cents: cents(payAmount), paid_at: isoAtNoon(today()), request_id: crypto.randomUUID(), notes: "" } });
      toast.success("Pagamento registrado e vinculado ao caixa."); setPayAmount(""); await refresh();
    } catch (error) { toast.error(error instanceof Error ? error.message : "Falha ao registrar pagamento."); }
    finally { setBusy(false); }
  };
  return <div className="grid gap-5 xl:grid-cols-2">
    <Card><CardHeader><CardTitle>Nova despesa / obrigação</CardTitle><CardDescription>Cadastre vencimento, categoria e credor como referência.</CardDescription></CardHeader><CardContent>
      <form className="space-y-3" onSubmit={event => void submit(event)}>
        <Field label="Descrição"><Input required value={title} onChange={event => setTitle(event.target.value)} /></Field>
        <div className="grid grid-cols-2 gap-3"><Field label="Valor (R$)"><Input required inputMode="decimal" value={amount} onChange={event => setAmount(event.target.value)} /></Field><Field label="Vencimento"><Input type="date" required value={due} onChange={event => setDue(event.target.value)} /></Field></div>
        <Field label="Categoria"><select className="h-9 w-full rounded-md border bg-background px-3 text-sm" value={category} onChange={event => setCategory(event.target.value)}>{expenseCategories.map(row => <option key={row.id} value={row.id}>{row.name}</option>)}</select></Field>
        <Button type="submit" disabled={busy || !category || cents(amount) <= 0}><Plus className="mr-2 size-4" />Cadastrar despesa</Button>
      </form>
    </CardContent></Card>
    <Card><CardHeader><CardTitle>Obrigações em aberto</CardTitle></CardHeader><CardContent className="space-y-2">
      {data.obligationRows.filter(row => row.balance_status !== "paid" && row.balance_status !== "cancelled").map(row => <div key={row.id} className="flex items-center justify-between gap-3 border-b pb-2 text-sm last:border-0"><div><p className="font-medium">{row.title}</p><p className="text-xs text-muted-foreground">{row.due_on} · {row.balance_status}</p></div><div className="text-right"><p className="font-semibold">{currency(row.open_cents)}</p><p className="text-xs text-muted-foreground">de {currency(row.expected_cents)}</p></div></div>)}
      {data.obligationRows.length === 0 && <p className="text-sm text-muted-foreground">Nenhuma obrigação cadastrada.</p>}
    </CardContent></Card>
    <Card className="xl:col-span-2"><CardHeader><CardTitle>Registrar pagamento</CardTitle><CardDescription>O pagamento parcial ou total gera o lançamento de saída e atualiza o saldo em aberto.</CardDescription></CardHeader><CardContent>
      <form className="grid gap-3 md:grid-cols-3" onSubmit={event => void submitPayment(event)}>
        <Field label="Obrigação"><select required className="h-9 w-full rounded-md border bg-background px-3 text-sm" value={payFor} onChange={event => setPayFor(event.target.value)}><option value="">Selecione</option>{data.obligationRows.filter(row => row.open_cents > 0 && row.balance_status !== "cancelled").map(row => <option key={row.id} value={row.id}>{row.title} · {currency(row.open_cents)}</option>)}</select></Field>
        <Field label="Conta de origem"><select required className="h-9 w-full rounded-md border bg-background px-3 text-sm" value={payAccount} onChange={event => setPayAccount(event.target.value)}><option value="">Selecione</option>{accounts.map(row => <option key={row.id} value={row.id}>{row.name}</option>)}</select></Field>
        <Field label="Valor pago (R$)"><Input required inputMode="decimal" value={payAmount} onChange={event => setPayAmount(event.target.value)} /></Field>
        <div className="md:col-span-3"><Button type="submit" disabled={busy || !payFor || !payAccount || cents(payAmount) <= 0}>Registrar pagamento</Button></div>
      </form>
    </CardContent></Card>
  </div>;
}

function CardsPanel({ data }: { data: FinanceData }) {
  const addInvoice = useServerFn(createCardInvoice);
  const addPurchase = useServerFn(createCardPurchase);
  const payInvoice = useServerFn(recordCardInvoicePayment);
  const refresh = useRefreshFinance();
  const [card, setCard] = useState(data.cards[0]?.id ?? "");
  const [period, setPeriod] = useState(monthNow());
  const [closing, setClosing] = useState(today());
  const [due, setDue] = useState(today());
  const [invoiceAmount, setInvoiceAmount] = useState("");
  const [purchaseDescription, setPurchaseDescription] = useState("");
  const [merchant, setMerchant] = useState("");
  const [purchaseDate, setPurchaseDate] = useState(today());
  const [firstDue, setFirstDue] = useState(today());
  const [purchaseAmount, setPurchaseAmount] = useState("");
  const [installments, setInstallments] = useState("1");
  const [expenseCategory, setExpenseCategory] = useState(data.categories.find(row => row.category_kind === "expense")?.id ?? "");
  const [payInvoiceId, setPayInvoiceId] = useState("");
  const [payAccount, setPayAccount] = useState("");
  const [payAmount, setPayAmount] = useState("");
  const [busy, setBusy] = useState(false);
  const cards = data.cards;
  const accounts = data.accounts.filter(row => row.account_kind !== "credit_card");
  const expenseCategories = data.categories.filter(row => row.category_kind === "expense");
  const submitInvoice = async (event: FormEvent) => {
    event.preventDefault(); setBusy(true);
    try {
      await addInvoice({ data: { card_id: card, period, closing_on: closing, due_on: due, total_cents: cents(invoiceAmount), status: "closed", notes: "" } });
      toast.success("Fatura registrada. Ela substitui a projeção de parcelas dessa competência, sem duplicar valores.");
      setInvoiceAmount(""); await refresh();
    } catch (error) { toast.error(error instanceof Error ? error.message : "Falha ao registrar fatura."); }
    finally { setBusy(false); }
  };
  const submitPurchase = async (event: FormEvent) => {
    event.preventDefault(); setBusy(true);
    try {
      await addPurchase({ data: {
        card_id: card, category_id: expenseCategory, description: purchaseDescription,
        merchant_name: merchant, purchase_on: purchaseDate, first_due_on: firstDue,
        total_cents: cents(purchaseAmount), installment_count: Number(installments), request_id: crypto.randomUUID(),
      } });
      toast.success("Compra registrada e parcelas futuras projetadas.");
      setPurchaseDescription(""); setMerchant(""); setPurchaseAmount(""); await refresh();
    } catch (error) { toast.error(error instanceof Error ? error.message : "Falha ao registrar compra."); }
    finally { setBusy(false); }
  };
  const submitPayment = async (event: FormEvent) => {
    event.preventDefault(); setBusy(true);
    try {
      await payInvoice({ data: { invoice_id: payInvoiceId, source_account_id: payAccount, amount_cents: cents(payAmount), paid_at: isoAtNoon(today()), request_id: crypto.randomUUID() } });
      toast.success("Pagamento de fatura registrado como liquidação, sem duplicar a despesa.");
      setPayAmount(""); await refresh();
    } catch (error) { toast.error(error instanceof Error ? error.message : "Falha ao pagar fatura."); }
    finally { setBusy(false); }
  };
  return <div className="space-y-5">
    {cards.length === 0 && <Card><CardContent className="p-5 text-sm text-muted-foreground">Cadastre um cartão na aba Contas e carteiras ou conecte um banco via Open Finance.</CardContent></Card>}
    {cards.length > 0 && <>
      <div className="grid gap-5 xl:grid-cols-2">
        <Card><CardHeader><CardTitle>Registrar fatura manual</CardTitle><CardDescription>Informe o total oficial do mês; o JARVAS não soma novamente as parcelas já incluídas nessa fatura.</CardDescription></CardHeader><CardContent>
          <form className="space-y-3" onSubmit={event => void submitInvoice(event)}>
            <Field label="Cartão"><select className="h-9 w-full rounded-md border bg-background px-3 text-sm" value={card} onChange={event => setCard(event.target.value)}>{cards.map(row => <option key={row.id} value={row.id}>{data.accounts.find(a => a.id === row.account_id)?.name ?? "Cartão"}</option>)}</select></Field>
            <div className="grid grid-cols-2 gap-3"><Field label="Competência"><Input type="month" value={period} onChange={event => setPeriod(event.target.value)} /></Field><Field label="Total da fatura (R$)"><Input required inputMode="decimal" value={invoiceAmount} onChange={event => setInvoiceAmount(event.target.value)} /></Field></div>
            <div className="grid grid-cols-2 gap-3"><Field label="Fechamento"><Input type="date" value={closing} onChange={event => setClosing(event.target.value)} /></Field><Field label="Vencimento"><Input type="date" value={due} onChange={event => setDue(event.target.value)} /></Field></div>
            <Button type="submit" disabled={busy || !card || cents(invoiceAmount) < 0}><Plus className="mr-2 size-4" />Salvar fatura</Button>
          </form>
        </CardContent></Card>
        <Card><CardHeader><CardTitle>Compra parcelada</CardTitle><CardDescription>Registra o valor total da compra uma vez e gera o cronograma mensal das parcelas.</CardDescription></CardHeader><CardContent>
          <form className="space-y-3" onSubmit={event => void submitPurchase(event)}>
            <Field label="Cartão"><select className="h-9 w-full rounded-md border bg-background px-3 text-sm" value={card} onChange={event => setCard(event.target.value)}>{cards.map(row => <option key={row.id} value={row.id}>{data.accounts.find(a => a.id === row.account_id)?.name ?? "Cartão"}</option>)}</select></Field>
            <Field label="Descrição"><Input required value={purchaseDescription} onChange={event => setPurchaseDescription(event.target.value)} /></Field>
            <Field label="Estabelecimento"><Input value={merchant} onChange={event => setMerchant(event.target.value)} /></Field>
            <div className="grid grid-cols-2 gap-3"><Field label="Valor total (R$)"><Input required inputMode="decimal" value={purchaseAmount} onChange={event => setPurchaseAmount(event.target.value)} /></Field><Field label="Parcelas"><Input type="number" min="1" max="120" value={installments} onChange={event => setInstallments(event.target.value)} /></Field></div>
            <div className="grid grid-cols-2 gap-3"><Field label="Data da compra"><Input type="date" value={purchaseDate} onChange={event => setPurchaseDate(event.target.value)} /></Field><Field label="1º vencimento"><Input type="date" value={firstDue} onChange={event => setFirstDue(event.target.value)} /></Field></div>
            <Field label="Categoria de despesa"><select className="h-9 w-full rounded-md border bg-background px-3 text-sm" value={expenseCategory} onChange={event => setExpenseCategory(event.target.value)}>{expenseCategories.map(row => <option key={row.id} value={row.id}>{row.name}</option>)}</select></Field>
            <Button type="submit" disabled={busy || !card || !expenseCategory || cents(purchaseAmount) <= 0}><Plus className="mr-2 size-4" />Registrar compra e projetar parcelas</Button>
          </form>
        </CardContent></Card>
      </div>
      <Card><CardHeader><CardTitle>Faturas e projeções futuras</CardTitle><CardDescription>Fatura manual ou oficial prevalece sobre as parcelas da mesma competência. Parcelas futuras aparecem apenas quando ainda não há fatura registrada.</CardDescription></CardHeader><CardContent className="space-y-2">
        {data.cardProjection.map((row, index) => <div key={row.card_id + row.period + index} className="flex flex-wrap items-center justify-between gap-3 border-b pb-2 text-sm last:border-0">
          <div><p className="font-medium">{data.accounts.find(a => data.cards.find(c => c.id === row.card_id)?.account_id === a.id)?.name ?? "Cartão"} · {periodLabel(row.period)}</p><p className="text-xs text-muted-foreground">{row.invoice_confirmed ? "Fatura registrada" : row.installment_count + " parcelas projetadas"} · {row.projection_source}</p></div><p className="font-semibold">{currency(row.projected_cents)}</p>
        </div>)}
        {data.cardProjection.length === 0 && <p className="text-sm text-muted-foreground">Ainda não há faturas ou parcelas projetadas.</p>}
      </CardContent></Card>
      <Card><CardHeader><CardTitle>Registrar pagamento da fatura</CardTitle><CardDescription>O pagamento baixa a dívida do cartão e reduz o saldo da conta de origem, sem criar uma segunda despesa.</CardDescription></CardHeader><CardContent>
        <form className="grid gap-3 md:grid-cols-3" onSubmit={event => void submitPayment(event)}>
          <Field label="Fatura"><select required className="h-9 w-full rounded-md border bg-background px-3 text-sm" value={payInvoiceId} onChange={event => setPayInvoiceId(event.target.value)}><option value="">Selecione</option>{data.invoices.filter(row => row.status !== "paid").map(row => <option key={row.id} value={row.id}>{periodLabel(row.period)} · {currency(row.total_cents)}</option>)}</select></Field>
          <Field label="Conta pagadora"><select required className="h-9 w-full rounded-md border bg-background px-3 text-sm" value={payAccount} onChange={event => setPayAccount(event.target.value)}><option value="">Selecione</option>{accounts.map(row => <option key={row.id} value={row.id}>{row.name}</option>)}</select></Field>
          <Field label="Valor pago (R$)"><Input required inputMode="decimal" value={payAmount} onChange={event => setPayAmount(event.target.value)} /></Field>
          <div className="md:col-span-3"><Button type="submit" disabled={busy || !payInvoiceId || !payAccount || cents(payAmount) <= 0}>Registrar pagamento</Button></div>
        </form>
      </CardContent></Card>
    </>}
  </div>;
}

function LoansPanel({ data }: { data: FinanceData }) {
  const addLoan = useServerFn(createLoan);
  const addEvent = useServerFn(recordLoanEvent);
  const refresh = useRefreshFinance();
  const [direction, setDirection] = useState<"borrowed" | "lent">("borrowed");
  const [counterparty, setCounterparty] = useState("");
  const [title, setTitle] = useState("");
  const [principal, setPrincipal] = useState("");
  const [count, setCount] = useState("1");
  const [firstDue, setFirstDue] = useState(today());
  const [loanId, setLoanId] = useState("");
  const [installmentId, setInstallmentId] = useState("");
  const [eventType, setEventType] = useState("disbursement");
  const selectedLoan = data.loans.find(row => row.id === loanId);
  const [accountId, setAccountId] = useState("");
  const [eventAmount, setEventAmount] = useState("");
  const [eventPrincipal, setEventPrincipal] = useState("");
  const [eventInterest, setEventInterest] = useState("0");
  const [eventFees, setEventFees] = useState("0");
  const [busy, setBusy] = useState(false);
  const accounts = data.accounts.filter(row => row.account_kind !== "credit_card");
  const submitLoan = async (event: FormEvent) => {
    event.preventDefault(); setBusy(true);
    try {
      const schedule = buildCardInstallmentSchedule({ installmentNumber: 1, totalInstallments: Number(count), totalCents: cents(principal), firstDueOn: firstDue });
      const id = await addLoan({ data: {
        direction, contact_id: null, counterparty_name: counterparty, title, principal_cents: cents(principal),
        contract_date: today(), first_due_on: firstDue, installment_count: Number(count), interest_percent: 0,
        correction_index: "none", status: "active", terms: {}, notes: "",
        installments: schedule.map(row => ({ due_on: row.dueOn, principal_cents: row.amountCents, interest_cents: 0, fees_cents: 0 })),
        request_id: crypto.randomUUID(),
      } });
      toast.success("Empréstimo e cronograma cadastrados."); setLoanId(id.id); setEventType(direction === "borrowed" ? "disbursement" : "grant"); setInstallmentId(""); setCounterparty(""); setTitle(""); setPrincipal(""); await refresh();
    } catch (error) { toast.error(error instanceof Error ? error.message : "Falha ao cadastrar empréstimo."); }
    finally { setBusy(false); }
  };
  const submitEvent = async (event: FormEvent) => {
    event.preventDefault(); setBusy(true);
    try {
      const eventTypeResolved = eventType as "disbursement" | "repayment" | "grant" | "collection";
      await addEvent({ data: {
        loan_id: loanId, installment_id: installmentId || null, event_type: eventTypeResolved,
        account_id: accountId, amount_cents: cents(eventAmount), principal_cents: cents(eventPrincipal),
        interest_cents: cents(eventInterest), fees_cents: cents(eventFees), occurred_at: isoAtNoon(today()),
        request_id: crypto.randomUUID(),
        category_id: eventTypeResolved === "collection"
          ? data.categories.find(row => row.name === "Empréstimos devolvidos")?.id ?? null
          : null,
      } });
      toast.success("Movimentação do empréstimo registrada."); setEventAmount(""); setEventPrincipal(""); await refresh();
    } catch (error) { toast.error(error instanceof Error ? error.message : "Falha ao registrar evento."); }
    finally { setBusy(false); }
  };
  return <div className="grid gap-5 xl:grid-cols-2">
    <Card><CardHeader><CardTitle>Novo empréstimo</CardTitle><CardDescription>Crédito recebido e dinheiro emprestado são classificados separadamente das receitas/despesas operacionais.</CardDescription></CardHeader><CardContent>
      <form className="space-y-3" onSubmit={event => void submitLoan(event)}>
        <Field label="Direção"><select className="h-9 w-full rounded-md border bg-background px-3 text-sm" value={direction} onChange={event => setDirection(event.target.value as "borrowed" | "lent")}><option value="borrowed">Recebi empréstimo</option><option value="lent">Emprestei dinheiro</option></select></Field>
        <Field label="Pessoa / instituição"><Input required value={counterparty} onChange={event => setCounterparty(event.target.value)} /></Field>
        <Field label="Descrição"><Input required value={title} onChange={event => setTitle(event.target.value)} /></Field>
        <div className="grid grid-cols-2 gap-3"><Field label="Principal (R$)"><Input required inputMode="decimal" value={principal} onChange={event => setPrincipal(event.target.value)} /></Field><Field label="Parcelas"><Input type="number" min="1" max="600" value={count} onChange={event => setCount(event.target.value)} /></Field></div>
        <Field label="1º vencimento"><Input type="date" value={firstDue} onChange={event => setFirstDue(event.target.value)} /></Field>
        <Button type="submit" disabled={busy || cents(principal) <= 0 || Number(count) < 1}><Plus className="mr-2 size-4" />Cadastrar empréstimo</Button>
      </form>
    </CardContent></Card>
    <Card><CardHeader><CardTitle>Registrar liberação, concessão ou pagamento</CardTitle><CardDescription>O evento financeiro e o movimento de caixa são criados atomicamente.</CardDescription></CardHeader><CardContent>
      <form className="space-y-3" onSubmit={event => void submitEvent(event)}>
        <Field label="Empréstimo"><select required className="h-9 w-full rounded-md border bg-background px-3 text-sm" value={loanId} onChange={event => { const next = data.loans.find(row => row.id === event.target.value); setLoanId(event.target.value); setInstallmentId(""); setEventType(next?.direction === "lent" ? "grant" : "disbursement"); }}><option value="">Selecione</option>{data.loans.map(row => <option key={row.id} value={row.id}>{row.title} · {row.counterparty_name}</option>)}</select></Field>
        <Field label="Tipo de evento"><select className="h-9 w-full rounded-md border bg-background px-3 text-sm" value={eventType} onChange={event => { setEventType(event.target.value); setInstallmentId(""); }}>{(selectedLoan?.direction ?? direction) === "borrowed" ? <><option value="disbursement">Recebi o crédito (empréstimo tomado)</option><option value="repayment">Paguei parcela (empréstimo tomado)</option></> : <><option value="grant">Entreguei o empréstimo (dinheiro emprestado)</option><option value="collection">Recebi devolução (dinheiro emprestado)</option></>}</select></Field>
        <Field label="Conta movimentada"><select required className="h-9 w-full rounded-md border bg-background px-3 text-sm" value={accountId} onChange={event => setAccountId(event.target.value)}><option value="">Selecione</option>{accounts.map(row => <option key={row.id} value={row.id}>{row.name}</option>)}</select></Field>
        {["repayment","collection"].includes(eventType) && <Field label="Parcela"><select required className="h-9 w-full rounded-md border bg-background px-3 text-sm" value={installmentId} onChange={event => setInstallmentId(event.target.value)}><option value="">Selecione</option>{data.loanInstallments.filter(row => row.loan_id === loanId && (row.open_cents ?? 0) > 0 && row.balance_status !== "cancelled").map(row => <option key={row.id} value={row.id}>Parcela {row.number} · saldo {currency(row.open_cents)} · vence {row.due_on}</option>)}</select></Field>}
        <div className="grid grid-cols-2 gap-3"><Field label="Principal (R$)"><Input required inputMode="decimal" value={eventPrincipal} onChange={event => setEventPrincipal(event.target.value)} /></Field><Field label="Juros (R$)"><Input inputMode="decimal" value={eventInterest} onChange={event => setEventInterest(event.target.value)} /></Field></div>
        <div className="grid grid-cols-2 gap-3"><Field label="Taxas (R$)"><Input inputMode="decimal" value={eventFees} onChange={event => setEventFees(event.target.value)} /></Field><Field label="Total do evento (R$)"><Input required inputMode="decimal" value={eventAmount} onChange={event => setEventAmount(event.target.value)} /></Field></div>
        <Button type="submit" disabled={busy || !loanId || !accountId || (["repayment","collection"].includes(eventType) && !installmentId) || cents(eventAmount) <= 0 || cents(eventAmount) !== cents(eventPrincipal) + cents(eventInterest) + cents(eventFees)}>Registrar evento</Button>
      </form>
    </CardContent></Card>
    <Card className="xl:col-span-2"><CardHeader><CardTitle>Empréstimos cadastrados</CardTitle></CardHeader><CardContent className="space-y-2">
      {data.loans.map(row => <div key={row.id} className="flex flex-wrap justify-between gap-2 border-b pb-2 text-sm last:border-0"><div><p className="font-medium">{row.title}</p><p className="text-xs text-muted-foreground">{row.direction === "borrowed" ? "Empréstimo recebido" : "Empréstimo concedido"} · {row.counterparty_name} · {row.installment_count} parcelas</p></div><p className="font-semibold">{currency(row.principal_cents)}</p></div>)}
      {data.loanInstallments.filter(row => row.balance_status !== "cancelled").map(row => <div key={row.id} className="flex justify-between gap-2 border-b pb-2 text-xs last:border-0"><span>{row.loan_title} · Parcela {row.number} · {row.due_on} · {row.balance_status}</span><span className="font-semibold">{currency(row.open_cents)} em aberto</span></div>)}
      {data.loanInstallments.filter(row => row.balance_status !== "cancelled").map(row => <div key={row.id} className="flex justify-between gap-2 border-b pb-2 text-xs last:border-0"><span>{row.loan_title} · Parcela {row.number} · {row.due_on} · {row.balance_status}</span><span className="font-semibold">{currency(row.open_cents)} em aberto</span></div>)}
      {data.loans.length === 0 && <p className="text-sm text-muted-foreground">Nenhum empréstimo cadastrado.</p>}
    </CardContent></Card>
  </div>;
}

declare global {
  interface Window { PluggyConnect?: new(options: Record<string, unknown>) => { init: () => void }; }
}

async function loadPluggyConnect() {
  if (window.PluggyConnect) return;
  await new Promise<void>((resolve, reject) => {
    const existing = document.querySelector<HTMLScriptElement>('script[data-jarvas-pluggy]');
    if (existing) {
      existing.addEventListener("load", () => resolve(), { once: true });
      existing.addEventListener("error", () => reject(new Error("Falha ao carregar Pluggy Connect.")), { once: true });
      return;
    }
    const script = document.createElement("script");
    script.src = "https://cdn.pluggy.ai/pluggy-connect/v2.8.2/pluggy-connect.js";
    script.dataset["jarvasPluggy"] = "true";
    script.onload = () => resolve();
    script.onerror = () => reject(new Error("Falha ao carregar Pluggy Connect."));
    document.body.appendChild(script);
  });
}

function OpenFinancePanel({ data }: { data: FinanceData }) {
  const refresh = useRefreshFinance();
  const getStatus = useServerFn(getOpenFinanceCredentialStatus);
  const saveCredentials = useServerFn(updateOpenFinanceCredentials);
  const getToken = useServerFn(createOpenFinanceConnectToken);
  const saveItem = useServerFn(saveOpenFinanceItem);
  const removeItem = useServerFn(removeOpenFinanceItem);
  const sync = useServerFn(syncOpenFinanceWorkspace);
  const getUnmatched = useServerFn(getUnreconciledProviderTransactions);
  const reconcile = useServerFn(reconcileFinanceMovement);
  const [slot, setSlot] = useState<"primary" | "secondary">("primary");
  const [clientId, setClientId] = useState("");
  const [clientSecret, setClientSecret] = useState("");
  const [connecting, setConnecting] = useState(false);
  const [syncing, setSyncing] = useState(false);
  const [saving, setSaving] = useState(false);
  const [busyItem, setBusyItem] = useState("");
  const [matchMovement, setMatchMovement] = useState<Record<string, string>>({});
  const [matchAmount, setMatchAmount] = useState<Record<string, string>>({});
  const status = useQuery({ queryKey: ["finance-pluggy-status", slot], queryFn: () => getStatus({ data: { slot } }) });
  const unmatched = useQuery({ queryKey: ["finance-unmatched-provider"], queryFn: () => getUnmatched({ data: {} }) });
  const submitCredentials = async (event: FormEvent) => {
    event.preventDefault(); setSaving(true);
    try {
      await saveCredentials({ data: { slot, clientId: clientId || status.data?.clientId || "", clientSecret } });
      setClientSecret(""); await status.refetch();
      toast.success("Credenciais Pluggy validadas e armazenadas no servidor.");
    } catch (error) { toast.error(error instanceof Error ? error.message : "Falha ao salvar credenciais."); }
    finally { setSaving(false); }
  };
  const connect = async () => {
    setConnecting(true);
    try {
      const [token] = await Promise.all([getToken({ data: { slot } }), loadPluggyConnect()]);
      const widget = new window.PluggyConnect!({
        connectToken: token.connectToken,
        includeSandbox: true,
        onSuccess: async (result: { item: { id: string; connector?: { name?: string } } }) => {
          try {
            await saveItem({ data: { itemId: result.item.id, connectorName: result.item.connector?.name ?? "", slot } });
            await refresh(); toast.success("Instituição conectada ao workspace.");
          } catch (error) { toast.error(error instanceof Error ? error.message : "Falha ao salvar conexão."); }
        },
        onError: () => toast.error("A conexão não foi concluída."),
      });
      widget.init();
    } catch (error) { toast.error(error instanceof Error ? error.message : "Não foi possível iniciar Pluggy Connect."); }
    finally { setConnecting(false); }
  };
  const runSync = async () => {
    setSyncing(true);
    try {
      const result = await sync();
      await Promise.all([refresh(), unmatched.refetch()]);
      if (result.errors.length) toast.warning(`Sincronização parcial: ${result.accounts} contas, ${result.transactions} transações. ${result.errors.join(" · ")}`);
      else toast.success(`Sincronização concluída: ${result.accounts} contas, ${result.transactions} transações e ${result.invoices} faturas.`);
    } catch (error) { toast.error(error instanceof Error ? error.message : "Falha na sincronização."); }
    finally { setSyncing(false); }
  };
  const match = async (tx: AnyRow) => {
    const movementId = matchMovement[tx.id];
    if (!movementId) { toast.error("Selecione o lançamento correspondente."); return; }
    const amountCents = matchAmount[tx.id] ? cents(matchAmount[tx.id]) : tx.openCents;
    try {
      await reconcile({ data: { movement_id: movementId, provider_transaction_id: tx.id, allocated_cents: amountCents } });
      await Promise.all([unmatched.refetch(), refresh()]);
      toast.success("Lançamento conciliado por conta, direção e valor.");
    } catch (error) { toast.error(error instanceof Error ? error.message : "Falha na conciliação."); }
  };
  return <div className="space-y-5">
    <Card><CardHeader><CardTitle>Conexões Open Finance</CardTitle><CardDescription>O JARVAS mantém as instituições vinculadas ao workspace e sincroniza saldos, extratos, faturas e parcelas de cartão.</CardDescription></CardHeader><CardContent className="space-y-4">
      <div className="flex flex-wrap gap-2">{(["primary", "secondary"] as const).map(value => <Button key={value} type="button" variant={slot === value ? "default" : "outline"} onClick={() => { setSlot(value); setClientId(""); setClientSecret(""); }}>{value === "primary" ? "Meu Pluggy 01" : "Meu Pluggy 02"}</Button>)}</div>
      <div className="rounded-xl border p-4">
        <div className="flex flex-wrap items-center justify-between gap-2"><div><p className="font-semibold">{status.data?.configured ? "Credenciais configuradas" : "Credenciais não configuradas"}</p><p className="text-xs text-muted-foreground">{status.data?.clientId || "Client ID ausente"} · segredo {status.data?.secretHint || "não cadastrado"}</p></div><ShieldCheck className="size-5 text-primary" /></div>
        <form className="mt-4 grid gap-3 md:grid-cols-2" onSubmit={event => void submitCredentials(event)}>
          <Field label="Client ID"><Input required value={clientId || status.data?.clientId || ""} onChange={event => setClientId(event.target.value)} /></Field>
          <Field label="Novo Client Secret"><Input required type="password" value={clientSecret} onChange={event => setClientSecret(event.target.value)} autoComplete="new-password" /></Field>
          <div className="md:col-span-2"><Button type="submit" disabled={saving || !clientSecret.trim() || !(clientId || status.data?.clientId)?.trim()}>{saving ? "Validando..." : "Validar e salvar credenciais"}</Button></div>
        </form>
        <div className="mt-4 flex flex-wrap gap-2">
          <Button type="button" variant="outline" disabled={connecting || !status.data?.configured} onClick={() => void connect()}><Plus className="mr-2 size-4" />{connecting ? "Abrindo..." : "Conectar banco ou cartão"}</Button>
          <Button type="button" disabled={syncing || data.providerItems.length === 0} onClick={() => void runSync()}><RefreshCw className={`mr-2 size-4 ${syncing ? "animate-spin" : ""}`} />{syncing ? "Sincronizando..." : "Sincronizar agora"}</Button>
        </div>
      </div>
      <div className="space-y-2">{data.providerItems.map(item => <div key={item.id} className="flex flex-wrap items-center justify-between gap-3 rounded-lg border p-3 text-sm"><div><p className="font-semibold">{item.connection_name || "Instituição"}</p><p className="text-xs text-muted-foreground">{item.connection_slot === "primary" ? "Meu Pluggy 01" : "Meu Pluggy 02"} · {item.status} · {item.last_sync_at ? new Date(item.last_sync_at).toLocaleString("pt-BR") : "Nunca sincronizado"}</p>{item.last_error && <p className="text-xs text-destructive">{item.last_error}</p>}</div><Button size="sm" variant="ghost" disabled={busyItem === item.external_item_id} onClick={async () => { setBusyItem(item.external_item_id); try { await removeItem({ data: { itemId: item.external_item_id } }); await refresh(); toast.success("Conexão desativada; histórico preservado."); } catch (error) { toast.error(error instanceof Error ? error.message : "Falha ao desconectar."); } finally { setBusyItem(""); } }}>Desconectar</Button></div>)}</div>
    </CardContent></Card>
    <Card><CardHeader><CardTitle>Conciliação de lançamentos</CardTitle><CardDescription>As transações Pluggy são evidências externas. Só são vinculadas aos lançamentos próprios após conferência; não criam receitas/despesas duplicadas.</CardDescription></CardHeader><CardContent className="space-y-3">
      {(unmatched.data ?? []).map((tx: AnyRow) => <div key={tx.id} className="grid gap-3 rounded-xl border p-3 lg:grid-cols-[1fr_1fr_auto] lg:items-center">
        <div className="min-w-0"><p className="truncate font-semibold">{tx.description || tx.merchant_name || "Movimento bancário"}</p><p className="text-xs text-muted-foreground">{new Date(tx.transaction_date).toLocaleDateString("pt-BR")} · {tx.direction === "credit" ? "Crédito" : "Débito"} · {tx.provider_status}</p><p className="font-semibold">{currency(tx.openCents)} pendentes de conciliação</p></div>
        <div className="grid gap-2"><select className="h-9 w-full rounded-md border bg-background px-3 text-sm" value={matchMovement[tx.id] ?? ""} onChange={event => setMatchMovement(old => ({ ...old, [tx.id]: event.target.value }))}><option value="">Selecione lançamento próprio</option>{data.movements.filter(row => row.status !== "cancelled").map(row => <option key={row.id} value={row.id}>{row.description || movementLabel[row.movement_type]} · {currency(row.amount_cents)}</option>)}</select><Input placeholder="Valor a conciliar (opcional)" value={matchAmount[tx.id] ?? ""} onChange={event => setMatchAmount(old => ({ ...old, [tx.id]: event.target.value }))} /></div>
        <Button size="sm" disabled={!matchMovement[tx.id]} onClick={() => void match(tx)}>Conciliar</Button>
      </div>)}
      {unmatched.isLoading && <p className="text-sm text-muted-foreground">Carregando extratos importados...</p>}
      {!unmatched.isLoading && (unmatched.data ?? []).length === 0 && <p className="text-sm text-muted-foreground">Nenhuma transação importada pendente de conciliação.</p>}
    </CardContent></Card>
  </div>;
}

function OverviewPanel({ data }: { data: FinanceData }) {
  const generate = useServerFn(generateFinanceRecurringSchedules);
  const refresh = useRefreshFinance();
  const [refreshing, setRefreshing] = useState(false);
  const refreshSchedules = async () => {
    setRefreshing(true);
    try {
      const result = await generate();
      await refresh();
      toast.success(`${result.created} novas previsões recorrentes geradas.`);
    } catch (error) { toast.error(error instanceof Error ? error.message : "Falha ao atualizar previsões."); }
    finally { setRefreshing(false); }
  };
  const currentPeriod = monthNow();
  const currentCommitment = data.monthlyCommitments.find(row => row.period === currentPeriod);
  const currentReceivable = data.monthlyReceivables.find(row => row.period === currentPeriod);
  const balanceMap = new Map(data.balances.map(row => [row.account_id, Number(row.ledger_balance_cents)]));
  const liquid = data.accounts.filter(row => row.account_kind !== "credit_card").reduce((sum, row) => sum + (balanceMap.get(row.id) ?? Number(row.opening_balance_cents)), 0);
  const cardDebt = data.accounts.filter(row => row.account_kind === "credit_card").reduce((sum, row) => sum + Math.max(0, balanceMap.get(row.id) ?? 0), 0);
  const totalOpenReceivables = data.receivableRows.reduce((sum, row) => sum + Number(row.open_cents ?? 0), 0);
  const totalOpenObligations = data.obligationRows.reduce((sum, row) => sum + Number(row.open_cents ?? 0), 0);
  return <div className="space-y-5">
    <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
      <Metric title="Saldo das contas e carteiras" value={currency(liquid)} icon={<Wallet className="size-5" />} />
      <Metric title="Dívida atual nos cartões" value={currency(cardDebt)} icon={<CreditCard className="size-5" />} />
      <Metric title="Recebíveis em aberto" value={currency(totalOpenReceivables)} icon={<ArrowDownLeft className="size-5" />} />
      <Metric title="Obrigações em aberto" value={currency(totalOpenObligations)} icon={<ArrowUpRight className="size-5" />} />
    </div>
    <div className="grid gap-5 xl:grid-cols-2">
      <Card><CardHeader><div className="flex flex-wrap items-center justify-between gap-2"><div><CardTitle>Previsão do mês · {periodLabel(currentPeriod)}</CardTitle><CardDescription>Recebíveis e compromissos previstos, sem confundir projeção com caixa realizado.</CardDescription></div><Button size="sm" variant="outline" disabled={refreshing} onClick={() => void refreshSchedules()}><RefreshCw className={`mr-2 size-4 ${refreshing ? "animate-spin" : ""}`} />Atualizar previsões</Button></div></CardHeader><CardContent className="grid grid-cols-2 gap-4">
        <div><p className="text-xs text-muted-foreground">Recebíveis previstos</p><p className="text-2xl font-bold">{currency(currentReceivable?.expected_cents ?? 0)}</p><p className="text-xs text-muted-foreground">Em aberto {currency(currentReceivable?.open_cents ?? 0)}</p></div>
        <div><p className="text-xs text-muted-foreground">Compromissos previstos</p><p className="text-2xl font-bold">{currency(currentCommitment?.total_commitments_cents ?? 0)}</p><p className="text-xs text-muted-foreground">Obrigações {currency(currentCommitment?.obligations_cents ?? 0)} · Cartões {currency(currentCommitment?.cards_cents ?? 0)} · Empréstimos {currency(currentCommitment?.loan_repayments_cents ?? 0)}</p></div>
      </CardContent></Card>
      <Card><CardHeader><CardTitle>Rastreabilidade</CardTitle><CardDescription>Todo movimento próprio registra origem, destino, conta e vínculo com o módulo de origem.</CardDescription></CardHeader><CardContent className="space-y-3 text-sm">
        <div className="flex items-center gap-3"><ArrowDownLeft className="size-4 text-primary" /><span>Receitas: fonte, contrato, parcela e conta de entrada.</span></div>
        <div className="flex items-center gap-3"><ArrowUpRight className="size-4 text-primary" /><span>Despesas: obrigação, credor, categoria e conta de saída.</span></div>
        <div className="flex items-center gap-3"><ArrowLeftRight className="size-4 text-primary" /><span>Transferências internas não são classificadas como receita ou despesa.</span></div>
        <div className="flex items-center gap-3"><Activity className="size-4 text-primary" /><span>Open Finance é evidência conciliável, não um segundo lançamento automático.</span></div>
      </CardContent></Card>
    </div>
    <Card><CardHeader><CardTitle>Movimentos recentes</CardTitle></CardHeader><CardContent className="space-y-2">
      {data.movements.slice(0, 12).map(row => <div key={row.id} className="flex flex-wrap items-center justify-between gap-3 border-b pb-2 text-sm last:border-0"><div><p className="font-medium">{row.description || movementLabel[row.movement_type]}</p><p className="text-xs text-muted-foreground">{row.source_label || "Conta"} → {row.destination_label || "Conta"} · {new Date(row.occurred_at).toLocaleDateString("pt-BR")}</p></div><p className="font-semibold tabular-nums">{currency(row.amount_cents)}</p></div>)}
      {data.movements.length === 0 && <p className="text-sm text-muted-foreground">Nenhum movimento registrado ainda.</p>}
    </CardContent></Card>
  </div>;
}

function Metric({ title, value, icon }: { title: string; value: string; icon: ReactNode }) {
  return <Card><CardContent className="flex items-start justify-between gap-3 p-4"><div><p className="text-xs text-muted-foreground">{title}</p><p className="mt-2 text-xl font-bold tabular-nums">{value}</p></div><div className="rounded-xl bg-primary/10 p-2 text-primary">{icon}</div></CardContent></Card>;
}

export function JarvasFinanceWorkspace() {
  const getDashboard = useServerFn(getFinanceDashboard);
  const query = useQuery({ queryKey: ["finance-dashboard"], queryFn: () => getDashboard({ data: {} }), retry: false });
  if (query.isLoading) return <div className="p-8 text-sm text-muted-foreground">Carregando módulo financeiro...</div>;
  if (query.error) return <div className="p-5"><Card><CardHeader><CardTitle>Financeiro ainda não ativado</CardTitle><CardDescription>{query.error instanceof Error ? query.error.message : "O workspace ainda não está disponível."}</CardDescription></CardHeader><CardContent><p className="text-sm text-muted-foreground">Após o provisionamento do primeiro Owner, as contas, carteiras, contratos e lançamentos poderão ser registrados neste espaço.</p></CardContent></Card></div>;
  const data = query.data as FinanceData;
  return <div className="mx-auto max-w-[1500px] space-y-5 p-4 sm:p-6 lg:p-8">
    <div className="flex flex-wrap items-end justify-between gap-3"><div><p className="text-xs font-semibold uppercase tracking-[0.15em] text-muted-foreground">JARVAS · Gestão financeira</p><h1 className="mt-1 text-3xl font-bold tracking-tight">Financeiro Geral</h1><p className="mt-1 text-sm text-muted-foreground">Origem e destino de cada valor, com receitas, despesas, contratos, cartões, carteiras e conciliação.</p></div><div className="rounded-xl border bg-card px-3 py-2 text-xs text-muted-foreground"><span className="font-semibold text-foreground">{data.workspaceId.slice(0, 8)}</span> · Workspace ativo</div></div>
    <Tabs defaultValue="overview" className="space-y-4">
      <TabsList className="h-auto max-w-full justify-start gap-1 overflow-x-auto">
        <TabsTrigger value="overview">Visão geral</TabsTrigger>
        <TabsTrigger value="accounts">Contas e carteiras</TabsTrigger>
        <TabsTrigger value="movements">Lançamentos</TabsTrigger>
        <TabsTrigger value="receivables">Receitas e contratos</TabsTrigger>
        <TabsTrigger value="obligations">Despesas</TabsTrigger>
        <TabsTrigger value="cards">Cartões e faturas</TabsTrigger>
        <TabsTrigger value="loans">Empréstimos</TabsTrigger>
        <TabsTrigger value="openfinance">Open Finance</TabsTrigger>
      </TabsList>
      <TabsContent value="overview"><OverviewPanel data={data} /></TabsContent>
      <TabsContent value="accounts"><AccountPanel data={data} /></TabsContent>
      <TabsContent value="movements"><MovementPanel data={data} /></TabsContent>
      <TabsContent value="receivables"><ReceivablesPanel data={data} /></TabsContent>
      <TabsContent value="obligations"><ObligationsPanel data={data} /></TabsContent>
      <TabsContent value="cards"><CardsPanel data={data} /></TabsContent>
      <TabsContent value="loans"><LoansPanel data={data} /></TabsContent>
      <TabsContent value="openfinance"><OpenFinancePanel data={data} /></TabsContent>
    </Tabs>
  </div>;
}
