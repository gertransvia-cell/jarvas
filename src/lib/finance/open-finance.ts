export type ProviderTransactionInstallmentInfo = {
  description?: string | null;
  installment_number?: number | null;
  total_installments?: number | null;
  metadata?: unknown;
};

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

export function isInstallmentProviderTransaction(tx: ProviderTransactionInstallmentInfo): boolean {
  const metadata = isRecord(tx.metadata) ? tx.metadata : {};
  const creditCardMetadata = isRecord(metadata.creditCardMetadata) ? metadata.creditCardMetadata : {};
  const installmentNumber = tx.installment_number ?? (typeof metadata.installmentNumber === "number" ? metadata.installmentNumber : null);
  const totalInstallments = tx.total_installments ??
    (typeof creditCardMetadata.totalInstallments === "number" ? creditCardMetadata.totalInstallments : null) ??
    (typeof metadata.totalInstallments === "number" ? metadata.totalInstallments : null);
  if ((totalInstallments ?? 0) > 1 || (installmentNumber ?? 0) > 1) return true;
  return /(?:parc(?:ela)?\.?\s*\d{1,3}\s*(?:\/|de)\s*\d{1,3}|\b\d{1,3}\s*\/\s*\d{1,3}\s*(?:parc(?:ela)?)?\b|parcelamento\s+(?:de\s+)?(?:fatura|compra))/i.test(tx.description ?? "");
}
