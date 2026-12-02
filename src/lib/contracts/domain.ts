export const CONTRACT_STATUSES = ["draft","review","pending_signature","active","suspended","fulfilled","terminated","expired","archived"] as const;
export type ContractStatus = typeof CONTRACT_STATUSES[number];

export function contractLifecycleIssues(input: { status: ContractStatus; signedOn?: string | null; startsOn?: string | null; endsOn?: string | null; terminatedOn?: string | null; terminationReason?: string; autoRenew: boolean; renewalPeriodMonths?: number | null }): string[] {
  const issues: string[] = [];
  if (input.startsOn && input.endsOn && input.endsOn < input.startsOn) issues.push("A data final não pode anteceder o início.");
  if (input.status === "active" && !input.signedOn) issues.push("Contrato ativo precisa ter data de assinatura.");
  if (input.status === "terminated" && (!input.terminatedOn || !input.terminationReason?.trim())) issues.push("Rescisão exige data e motivo.");
  if (input.autoRenew && (!input.renewalPeriodMonths || input.renewalPeriodMonths < 1 || input.renewalPeriodMonths > 120)) issues.push("Renovação automática exige período entre 1 e 120 meses.");
  return issues;
}
export function contractDeadlineState(dueOn: string, today: string): "overdue" | "today" | "upcoming" {
  if (dueOn < today) return "overdue";
  if (dueOn === today) return "today";
  return "upcoming";
}
export function shouldRemind(dueOn: string, today: string, reminderDays: number[]): boolean {
  const due = new Date(`${dueOn}T12:00:00.000Z`), now = new Date(`${today}T12:00:00.000Z`);
  return reminderDays.includes(Math.round((due.getTime() - now.getTime()) / 86_400_000));
}
export function formatContractCode(sequence: number, year: number): string {
  if (!Number.isInteger(sequence) || sequence < 1 || !Number.isInteger(year) || year < 2000) throw new Error("Sequência ou ano inválido.");
  return `CTR-${year}-${String(sequence).padStart(5, "0")}`;
}

export function resolveContractWorkspaceId(memberships: string[], requestedWorkspaceId?: string): string {
  const unique = [...new Set(memberships)];
  if (!unique.length) throw new Error("Nenhum workspace ativo encontrado.");
  if (requestedWorkspaceId) {
    if (!unique.includes(requestedWorkspaceId)) throw new Error("Workspace não autorizado para este usuário.");
    return requestedWorkspaceId;
  }
  if (unique.length !== 1) throw new Error("Selecione explicitamente um workspace.");
  return unique[0];
}
