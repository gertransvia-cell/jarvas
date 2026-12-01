import { createFileRoute } from "@tanstack/react-router";
import { useEffect, useRef, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import type { KeyboardEvent } from "react";
import { Calculator, Copy, History, Trash2 } from "lucide-react";
import { AppShell, useRequireUser } from "@/components/AppShell";
import { Button } from "@/components/ui/button";
import { getPersonalToolState, savePersonalToolState } from "@/lib/finance/tool-state.functions";
import {
  evaluateMathExpression,
  formatCalculatorResult,
  type AngleUnit,
} from "@/lib/finance/calculator";

export const Route = createFileRoute("/calculadora")({
  ssr: false,
  head: () => ({ meta: [{ title: "Calculadora — Órion" }] }),
  component: CalculatorPage,
});

type CalculatorMode = "normal" | "scientific";
type HistoryEntry = {
  id: string;
  expression: string;
  result: string;
  mode: CalculatorMode;
  angleUnit: AngleUnit;
  createdAtIso: string;
};

const BASIC_KEYS = ["(", ")", "%", "÷", "7", "8", "9", "×", "4", "5", "6", "-", "1", "2", "3", "+", "0", ",", "±", "="];
const SCIENTIFIC_KEYS = ["sin(", "cos(", "tan(", "sqrt(", "log(", "ln(", "asin(", "acos(", "atan(", "cbrt(", "abs(", "exp(", "pi", "e", "^", "!"];

function normalizeExpression(value: string) {
  return value
    .replace(/(\d|\))\s*[xX]\s*(?=\d|\()/g, "$1×")
    .replace(/\*/g, "×")
    .replace(/\//g, "÷")
    .replace(/\./g, ",")
    .replace(/[^0-9a-zA-Z+\-×÷(),%^!π√\s]/g, "");
}

function CalculatorPage() {
  const user = useRequireUser();
  const inputRef = useRef<HTMLInputElement>(null);
  const [expression, setExpression] = useState("");
  const [mode, setMode] = useState<CalculatorMode>("normal");
  const [angleUnit, setAngleUnit] = useState<AngleUnit>("DEG");
  const [history, setHistory] = useState<HistoryEntry[]>([]);
  const [error, setError] = useState("");

  const storageKey = `orion-calculator-history:${user?.email ?? "guest"}`;
  const fetchToolState = useServerFn(getPersonalToolState);
  const persistToolState = useServerFn(savePersonalToolState);
  const historyState = useQuery({ queryKey: ["personal-tool-state", user?.email, "calculator_history"], enabled: !!user, queryFn: () => fetchToolState({ data: { key: "calculator_history" } }) });
  const [historyLoaded, setHistoryLoaded] = useState(false);

  useEffect(() => {
    if (!user?.email || !historyState.isSuccess) return;
    const cloudHistory = historyState.data.payload?.history;
    if (Array.isArray(cloudHistory)) {
      setHistory(cloudHistory.filter((entry): entry is HistoryEntry =>
        !!entry && typeof entry === "object" && !Array.isArray(entry) && typeof entry.id === "string" &&
        typeof entry.expression === "string" && typeof entry.result === "string"
      ).slice(0, 100));
      const savedMode = historyState.data.payload?.mode;
      const savedAngle = historyState.data.payload?.angleUnit;
      if (savedMode === "normal" || savedMode === "scientific") setMode(savedMode);
      if (savedAngle === "DEG" || savedAngle === "RAD") setAngleUnit(savedAngle);
    } else if (!localStorage.getItem("orion:calculator-cloud-migrated:" + user.email)) {
      try {
        const raw = JSON.parse(localStorage.getItem(storageKey) ?? "[]");
        if (Array.isArray(raw)) setHistory(raw.filter((entry): entry is HistoryEntry =>
          !!entry && typeof entry.id === "string" && typeof entry.expression === "string" && typeof entry.result === "string"
        ).slice(0, 100));
      } catch { setHistory([]); }
    }
    localStorage.setItem("orion:calculator-cloud-migrated:" + user.email, "1");
    setHistoryLoaded(true);
  }, [historyState.data, historyState.isSuccess, storageKey, user?.email]);

  useEffect(() => {
    if (!historyLoaded || !user?.email) return;
    const timeout = window.setTimeout(() => {
      void persistToolState({ data: { key: "calculator_history", payload: { history: history.slice(0, 100), mode, angleUnit } } }).catch(() => setError("Não foi possível sincronizar o histórico com sua conta."));
    }, 400);
    return () => window.clearTimeout(timeout);
  }, [history, historyLoaded, mode, angleUnit, persistToolState, user?.email]);

  function saveHistory(next: HistoryEntry[]) {
    setHistory(next.slice(0, 100));
  }

  function clear() {
    setExpression("");
    setError("");
    inputRef.current?.focus();
  }

  function calculate() {
    setError("");
    try {
      const raw = expression.trim();
      if (!raw) return;
      const result = formatCalculatorResult(evaluateMathExpression(raw, angleUnit));
      const entry: HistoryEntry = {
        id: crypto.randomUUID(),
        expression: raw,
        result,
        mode,
        angleUnit,
        createdAtIso: new Date().toISOString(),
      };
      saveHistory([entry, ...history]);
      setExpression(result);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Não foi possível calcular.");
    }
    inputRef.current?.focus();
  }

  function insertAtCursor(value: string, erase = false) {
    const input = inputRef.current;
    const start = input?.selectionStart ?? expression.length;
    const end = input?.selectionEnd ?? expression.length;
    const from = erase && start === end ? Math.max(0, start - 1) : start;
    const next = expression.slice(0, from) + (erase ? "" : value) + expression.slice(end);
    setExpression(next);
    setError("");
    input?.focus();
    queueMicrotask(() => input?.setSelectionRange(from + (erase ? 0 : value.length), from + (erase ? 0 : value.length)));
  }

  function press(key: string) {
    if (key === "=") { calculate(); return; }
    if (key === "⌫") { insertAtCursor("", true); return; }
    if (key === "C") { clear(); return; }
    if (key === "±") {
      setExpression(previous => previous.startsWith("-(") && previous.endsWith(")")
        ? previous.slice(2, -1)
        : previous.startsWith("-") ? previous.slice(1) : previous ? `-(${previous})` : "-");
      setError("");
      return;
    }
    insertAtCursor(key);
  }

  function onInputChange(value: string, caret: number | null) {
    const normalized = normalizeExpression(value);
    const beforeCaret = normalizeExpression(value.slice(0, caret ?? value.length)).length;
    setExpression(normalized);
    setError("");
    queueMicrotask(() => inputRef.current?.setSelectionRange(beforeCaret, beforeCaret));
  }

  function onInputKeyDown(event: KeyboardEvent<HTMLInputElement>) {
    if (event.key === "Enter" || event.code === "NumpadEnter" || event.key === "=") {
      event.preventDefault();
      calculate();
    } else if (event.key === "Escape") {
      event.preventDefault();
      clear();
    }
  }

  async function copyResult(value: string) {
    try { await navigator.clipboard.writeText(value); }
    catch { setError("Não foi possível copiar neste navegador."); }
  }

  return (
    <AppShell active="calculadora" user={user}>
      <div className="mx-auto max-w-6xl p-4 md:p-6 lg:p-8">
        <div className="mb-6 flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <span className="grid size-11 place-items-center rounded-xl bg-primary/10 text-primary"><Calculator className="size-5" /></span>
            <div><h1 className="text-2xl font-bold">Calculadora</h1><p className="text-sm text-muted-foreground">Cálculos básicos e científicos com histórico.</p></div>
          </div>
          <div className="flex gap-2">
            <Button size="sm" variant={mode === "normal" ? "default" : "outline"} onClick={() => setMode("normal")}>Normal</Button>
            <Button size="sm" variant={mode === "scientific" ? "default" : "outline"} onClick={() => setMode("scientific")}>Científica</Button>
            {mode === "scientific" && <Button size="sm" variant="outline" onClick={() => setAngleUnit(unit => unit === "DEG" ? "RAD" : "DEG")}>{angleUnit}</Button>}
          </div>
        </div>

        <div className="grid gap-5 lg:grid-cols-[minmax(300px,440px)_minmax(0,1fr)]">
          <section className="rounded-2xl border bg-card p-4 md:p-5">
            <input
              ref={inputRef}
              aria-label="Expressão da calculadora"
              aria-describedby="calculator-keyboard-help"
              type="text"
              autoComplete="off"
              spellCheck={false}
              value={expression}
              placeholder="0"
              onChange={event => onInputChange(event.target.value, event.target.selectionStart)}
              onKeyDown={onInputKeyDown}
              className="mb-2 block min-h-16 w-full rounded-xl bg-muted p-4 text-right text-2xl text-foreground outline-none transition-shadow focus-visible:ring-2 focus-visible:ring-primary/50"
            />
            <p id="calculator-keyboard-help" className="sr-only">Use o teclado físico. Enter calcula e Escape limpa. As teclas não são capturadas fora do campo da calculadora.</p>
            <p role="alert" className="mb-3 min-h-5 text-right text-sm text-destructive">{error}</p>
            <div className={mode === "scientific" ? "mb-2 grid grid-cols-4 gap-2" : "hidden"}>
              {SCIENTIFIC_KEYS.map(key => <Button key={key} variant="outline" className="h-10 text-xs" onClick={() => press(key)}>{key}</Button>)}
            </div>
            <div className="grid grid-cols-4 gap-2">
              <Button variant="outline" className="col-span-2" onClick={clear}>Limpar</Button>
              <Button variant="outline" onClick={() => press("⌫")}>Apagar</Button>
              <Button variant="outline" onClick={() => press("±")}>±</Button>
              {BASIC_KEYS.filter(key => key !== "±").map(key => (
                <Button key={key} className="h-12 text-lg" variant={key === "=" ? "default" : "outline"} onClick={() => press(key)}>{key}</Button>
              ))}
            </div>
            <p className="mt-3 text-xs text-muted-foreground">Parser matemático seguro, sem eval. A calculadora não altera lançamentos financeiros.</p>
          </section>

          <section className="rounded-2xl border bg-card p-4 md:p-5">
            <div className="mb-4 flex items-center justify-between gap-2">
              <h2 className="flex items-center gap-2 font-semibold"><History className="size-4" /> Histórico de cálculos</h2>
              <Button size="sm" variant="ghost" onClick={() => saveHistory([])} disabled={history.length === 0}><Trash2 className="mr-1 size-3.5" /> Limpar</Button>
            </div>
            {history.length === 0 ? <p className="py-10 text-center text-sm text-muted-foreground">Nenhum cálculo registrado.</p> : (
              <div className="max-h-[620px] divide-y overflow-y-auto">
                {history.map(entry => (
                  <div key={entry.id} className="group flex items-center gap-2 py-3">
                    <button type="button" onClick={() => { setExpression(entry.expression); setMode(entry.mode); setAngleUnit(entry.angleUnit); setError(""); inputRef.current?.focus(); }} className="min-w-0 flex-1 rounded-lg px-2 py-1 text-left hover:bg-muted">
                      <span className="block break-all text-sm text-muted-foreground">{entry.expression}</span>
                      <span className="mt-1 block break-all text-lg font-semibold tabular-nums">{entry.result}</span>
                      <span className="text-[10px] text-muted-foreground">{new Date(entry.createdAtIso).toLocaleString("pt-BR")} · {entry.mode === "scientific" ? `Científica · ${entry.angleUnit}` : "Normal"}</span>
                    </button>
                    <Button size="icon" variant="ghost" aria-label="Copiar resultado" onClick={() => void copyResult(entry.result)}><Copy className="size-4" /></Button>
                    <Button size="icon" variant="ghost" aria-label="Excluir cálculo" onClick={() => saveHistory(history.filter(item => item.id !== entry.id))}><Trash2 className="size-4" /></Button>
                  </div>
                ))}
              </div>
            )}
          </section>
        </div>
      </div>
    </AppShell>
  );
}
