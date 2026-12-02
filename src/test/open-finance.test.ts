import { describe, expect, it } from "vitest";
import { isInstallmentProviderTransaction } from "@/lib/finance/open-finance";

describe("Open Finance movement filtering", () => {
  it("filters installments identified by structured metadata", () => {
    expect(isInstallmentProviderTransaction({ description: "Compra", total_installments: 6, installment_number: 1 })).toBe(true);
    expect(isInstallmentProviderTransaction({ description: "Compra", metadata: { creditCardMetadata: { totalInstallments: 3, installmentNumber: 1 } } })).toBe(true);
    expect(isInstallmentProviderTransaction({ description: "Compra", metadata: { totalInstallments: 8, installmentNumber: 2 } })).toBe(true);
  });

  it("filters explicit installment descriptions", () => {
    expect(isInstallmentProviderTransaction({ description: "LOJA EXEMPLO 01/06" })).toBe(true);
    expect(isInstallmentProviderTransaction({ description: "PARCELA 2 DE 10" })).toBe(true);
    expect(isInstallmentProviderTransaction({ description: "Parcelamento fatura" })).toBe(true);
  });

  it("keeps PIX, transfers, cash purchases and bill payments", () => {
    expect(isInstallmentProviderTransaction({ description: "PIX RECEBIDO" })).toBe(false);
    expect(isInstallmentProviderTransaction({ description: "TRANSFERÊNCIA RECEBIDA" })).toBe(false);
    expect(isInstallmentProviderTransaction({ description: "SUPERMERCADO À VISTA" })).toBe(false);
    expect(isInstallmentProviderTransaction({ description: "PAGAMENTO BOLETO" })).toBe(false);
    expect(isInstallmentProviderTransaction({ description: null, metadata: "malformed" })).toBe(false);
  });
});
