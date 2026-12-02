import { describe, expect, it } from "vitest";
import { contractDeadlineState, contractLifecycleIssues, formatContractCode, shouldRemind } from "@/lib/contracts/domain";
describe("contract domain", () => {
  it("requires signature date before activation", () => expect(contractLifecycleIssues({status:"active",autoRenew:false})).toContain("Contrato ativo precisa ter data de assinatura."));
  it("requires reason and date for termination", () => expect(contractLifecycleIssues({status:"terminated",autoRenew:false})).toContain("Rescisão exige data e motivo."));
  it("validates renewal period", () => expect(contractLifecycleIssues({status:"draft",autoRenew:true,renewalPeriodMonths:null})).toContain("Renovação automática exige período entre 1 e 120 meses."));
  it("classifies due dates without timezone drift", () => {
    expect(contractDeadlineState("2026-12-01","2026-12-02")).toBe("overdue");
    expect(contractDeadlineState("2026-12-02","2026-12-02")).toBe("today");
    expect(contractDeadlineState("2026-12-03","2026-12-02")).toBe("upcoming");
  });
  it("matches reminder offsets", () => {
    expect(shouldRemind("2026-12-07","2026-12-02",[5,3,1])).toBe(true);
    expect(shouldRemind("2026-12-07","2026-12-02",[3,1])).toBe(false);
  });
  it("formats stable contract identifiers", () => {
    expect(formatContractCode(9,2026)).toBe("CTR-2026-00009");
    expect(() => formatContractCode(0,2026)).toThrow();
  });
});
