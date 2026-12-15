/**
 * Staging Mito Receive Money — shared types, status mapping, and quote helpers.
 *
 * Mirrors the Staging Mito (`furp02-staging` + `mito-admin` + `Rhemito-web`)
 * Receive Money contract while remaining 100% additive and backward-compatible
 * with Rhemito-UI's existing local `money_requests` lifecycle.
 */

export const STAGING_RECEIVE_MONEY_STATUSES = [
  "SENT",
  "EMAIL_CONFIRMED",
  "PAYER_DETAILS",
  "PAYMENT_PENDING",
  "PENDING_REVIEW",
  "PAID",
  "CANCELLED",
  "FAILED",
  "EXPIRED",
] as const;

export type StagingReceiveMoneyStatus = (typeof STAGING_RECEIVE_MONEY_STATUSES)[number];

export const STAGING_STATUS_LABELS: Record<StagingReceiveMoneyStatus, string> = {
  SENT: "Sent",
  EMAIL_CONFIRMED: "Payment Processing (email)",
  PAYER_DETAILS: "Payment Processing (details)",
  PAYMENT_PENDING: "Payment Processing (pending)",
  PENDING_REVIEW: "Paying Out",
  PAID: "Paid Out",
  CANCELLED: "Cancelled",
  FAILED: "Failed",
  EXPIRED: "Expired",
};

export const RECEIVE_MONEY_STATUS_OPTIONS = [
  { value: "", label: "All statuses" },
  ...STAGING_RECEIVE_MONEY_STATUSES.map((value) => ({
    value,
    label: STAGING_STATUS_LABELS[value],
  })),
];

export type AmountLockMode = "receive" | "send";

export interface InvoiceLineItem {
  description: string;
  quantity: number;
  unitPrice: number;
  amount: number;
}

export interface ReceiveMoneyInvoiceSnapshot {
  source?: string;
  lockMode: AmountLockMode;
  amountDriver: "receive" | "payer";
  billCurrency: string;
  payerCountryIso3?: string;
  quotedRate?: number | null;
  absorbFee: boolean;
  taxPercent?: number | null;
  invoiceDiscountType?: "FIXED" | "PERCENT" | null;
  invoiceDiscountValue?: number | null;
  itemsSubtotal?: number | null;
  fee: number;
  clientPays: number;
  youReceive: number;
  notes?: string | null;
  clientType?: "individual" | "business";
  businessName?: string | null;
  items?: InvoiceLineItem[];
  settlementBank?: string;
  settlementMasked?: string;
  settlementHolder?: string;
  settlementCountryIso3?: string;
  settlementCurrency?: string;
  settlementCollectionMode?: string;
  settlementProviderId?: string | null;
  settlementBeneficiaryId?: string | null;
  settlementUserBankAccountId?: string | null;
  settlementIsInternational?: boolean;
}

export interface PayerProfileSnapshot {
  firstName?: string | null;
  lastName?: string | null;
  email?: string | null;
  phoneE164?: string | null;
  dateOfBirth?: string | null;
  gender?: string | null;
  buildingNumber?: string | null;
  addressLine1?: string | null;
  city?: string | null;
  postCode?: string | null;
  countryIso3?: string | null;
}

export interface RequestEarnQuote {
  eligible: boolean;
  requesterReward: number;
  requesterCurrency: string;
  senderReward: number;
  senderCurrency: string;
  potentialTotal: number;
  requesterText: string;
  senderText: string;
  schemeId?: string | number | null;
  schemeName?: string | null;
}

export type PayerMappingStatus =
  | "auto_mapped"
  | "mapped"
  | "unmapped"
  | "mismatch"
  | "not_applicable";

export interface MappedSenderSnapshot {
  id: string;
  senderType: "individual" | "business";
  displayName: string;
  firstName?: string;
  middleName?: string;
  lastName?: string;
  businessName?: string;
  email?: string;
  country?: string;
  currency?: string;
  relationship?: string;
  bankName?: string;
  accountNumberMasked?: string;
}

export interface AdminReceiveMoneyListItem {
  id: string;
  referenceNumber: string;
  status: StagingReceiveMoneyStatus;
  statusLabel: string;
  tun: string | null;
  furpTransactionId: string | null;
  retailTransactionId: string | null;
  dateCreated: string;
  platform: string;
  receiverName: string;
  payerEmail: string | null;
  amount: number;
  currency: string;
  description: string | null;
  mappingStatus?: PayerMappingStatus | null;
  mappedSenderName?: string | null;
  mappingMatchScore?: number | null;
}

export interface AdminReceiveMoneyDetail extends AdminReceiveMoneyListItem {
  dateModified: string | null;
  expireAtUtc: string;
  paidAtUtc: string | null;
  isExpired: boolean;
  canShareLink: boolean;
  emailConfirmed: boolean;
  pendingReviewReason: string | null;
  invoiceReference: string | null;
  invoiceFileName: string | null;
  receiverEmail: string | null;
  receiverPhone: string | null;
  receiverUserId: string;
  payerPhoneE164: string | null;
  payerUserId: string | null;
  payerProfile: PayerProfileSnapshot | null;
  invoice: ReceiveMoneyInvoiceSnapshot | null;
  localStatus: string;
  mappedSenderId?: string | null;
  mappedSenderSnapshot?: MappedSenderSnapshot | null;
  mappedAt?: string | null;
  mappingReason?: string | null;
  mappingEscalated?: boolean;
}

/**
 * Maps Rhemito-UI's local `money_requests` status (+ optional explicit `stagingStatus`)
 * to the Staging Mito status enum and human-readable label.
 */
export function toStagingReceiveMoneyStatus(
  localStatus: string,
  stagingStatusOverride?: string | null,
): { status: StagingReceiveMoneyStatus; statusLabel: string } {
  const override = String(stagingStatusOverride || "").toUpperCase() as StagingReceiveMoneyStatus;

  // Terminal local statuses always win over intermediate overrides.
  switch (localStatus) {
    case "paid_out":
      return { status: "PAID", statusLabel: STAGING_STATUS_LABELS.PAID };
    case "awaiting_sender_mapping":
      return { status: "PENDING_REVIEW", statusLabel: "Awaiting Sender Mapping" };
    case "funded":
    case "payout_pending":
      return { status: "PENDING_REVIEW", statusLabel: STAGING_STATUS_LABELS.PENDING_REVIEW };
    case "cancelled":
      return { status: "CANCELLED", statusLabel: STAGING_STATUS_LABELS.CANCELLED };
    case "failed":
      return { status: "FAILED", statusLabel: STAGING_STATUS_LABELS.FAILED };
    case "expired":
      return { status: "EXPIRED", statusLabel: STAGING_STATUS_LABELS.EXPIRED };
    case "payment_processing":
    case "payment_pending":
    case "authorisation_in_progress":
      return { status: "PAYMENT_PENDING", statusLabel: STAGING_STATUS_LABELS.PAYMENT_PENDING };
    default:
      break;
  }

  if (override && STAGING_RECEIVE_MONEY_STATUSES.includes(override)) {
    return { status: override, statusLabel: STAGING_STATUS_LABELS[override] };
  }

  return { status: "SENT", statusLabel: STAGING_STATUS_LABELS.SENT };
}

export const RATE_LOCK_RECEIVE_NOTE =
  "The amount the receiver gets in their bank is locked. The final amount you pay adjusts with the live exchange rate when you complete payment.";

export const RATE_LOCK_SEND_NOTE =
  "The amount you pay is locked. The final amount received adjusts with the live exchange rate when you complete payment.";

export function safeJsonParse<T>(raw: string | null | undefined): T | null {
  if (!raw) return null;
  try {
    return JSON.parse(raw) as T;
  } catch {
    return null;
  }
}
