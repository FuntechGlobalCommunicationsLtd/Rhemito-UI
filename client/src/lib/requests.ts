/**
 * Request Money API client.
 */

import { apiRequest } from "@/lib/queryClient";
import type { InvoiceExpiry, PaymentPurpose } from "@shared/schema";
import type {
  AmountLockMode,
  InvoiceLineItem,
  MappedSenderSnapshot,
  PayerMappingStatus,
  PayerProfileSnapshot,
  ReceiveMoneyInvoiceSnapshot,
  RequestEarnQuote,
  StagingReceiveMoneyStatus,
} from "@shared/receiveMoneyStaging";

export interface Eligibility {
  authenticated: true;
  accountStatus: string;
  kycStatus: string;
  country: string;
  eligible: boolean;
  reasons: string[];
}

export interface Corridor {
  id: string;
  senderCountry: string;
  requesterCountry: string;
  payInCurrency: string;
  payoutCurrency: string;
  methods: string[];
  minAmountMinor: number;
  maxAmountMinor: number;
  estimatedDeliveryTime: string;
  enabled: boolean;
  unavailabilityReason: string | null;
  devOnly: boolean;
}

export interface PayoutAccountView {
  id: string;
  holderName: string;
  country: string;
  bankName: string;
  maskedNumber: string;
  currency: string;
  verificationStatus: string;
  isDefault: boolean;
}

export interface Quote {
  feeMinor: number;
  senderPaysMinor: number;
  payoutAmountMinor: number | null;
  fxRate: number | null;
  fxRateIsIndicative: boolean;
  fxMarkupApplied: number;
  feeRate: number;
  fxMarkup: number;
  indicative: true;
}

export interface MoneyRequestView {
  id: string;
  requestNumber: string;
  status: string;
  senderName: string | null;
  senderEmail: string | null;
  payInAmount: string;
  payInCurrency: string;
  senderPaysAmount: string;
  feeAmount: string | null;
  absorbFee: boolean;
  payoutAmount: string | null;
  payoutCurrency: string;
  fxRate: number | null;
  fxRateIsIndicative: boolean;
  fxMarkupApplied: number | null;
  payoutAccount: { bankName: string; maskedNumber: string; holderName: string; country: string };
  purpose: string | null;
  reference: string | null;
  corridorId: string;
  paymentMethod: string | null;
  checkoutUrl: string;
  emailCheckoutUrl?: string;
  payerName?: string | null;
  payerEmailMasked?: string | null;
  dueDate: string | null;
  expiresAt: string;
  expiryExtendedOnce: boolean;
  failureReason: string | null;
  createdAt: string | null;
  fundedAt: string | null;
  paidOutAt: string | null;
  lockMode?: AmountLockMode;
  stagingStatus?: StagingReceiveMoneyStatus;
  stagingStatusLabel?: string;
  invoiceSnapshot?: ReceiveMoneyInvoiceSnapshot | null;
  tun?: string | null;
  pendingReviewReason?: string | null;
  payerProfile?: PayerProfileSnapshot | null;
  mappingStatus?: PayerMappingStatus | null;
  mappedSenderId?: string | null;
  mappedSenderSnapshot?: MappedSenderSnapshot | null;
  mappedAt?: string | null;
  mappingMatchScore?: number | null;
  mappingReason?: string | null;
  mappingEscalated?: boolean;
}

export interface PayerSavedBankAccount {
  id: string;
  bankName: string;
  accountNumber: string;
  accountName: string;
}

export interface PublicRequestView {
  requestNumber: string | null;
  requesterName: string;
  requesterIdentity: string;
  /** Total charged to the sender: requested amount, plus the fee when the requester does not absorb it. */
  amount: string;
  requestedAmount: string;
  feeAmount: string;
  currency: string;
  payoutCurrency?: string | null;
  absorbFee?: boolean | null;
  payoutAmount?: string | null;
  fxRate?: number | null;
  fxRateIsIndicative?: boolean | null;
  payoutBankName?: string | null;
  payoutAccountMasked?: string | null;
  purpose: string | null;
  reference: string | null;
  dueDate: string | null;
  expiresAt: string;
  expiryDate: string;
  methods: string[];
  availableMethods?: string[];
  estimatedDeliveryTime: string;
  senderFeeNote: string;
  status: string;
  failureReason: string | null;
  isEmailLink?: boolean;
  recipientEmailMasked?: string;
  activeSessionId?: string | null;
  sessionExpiresAt?: string | null;
  isReservedByOther?: boolean;
  isPaidByCurrentUser?: boolean;
  legalEntity: {
    displayName: string;
    legalName: string;
    registrationNumber: string;
    safeguardingStatement: string;
    supportUrl: string;
  };
  /** Prototype-only: the sender email the requester provided (registered demo payer). */
  demoPayerEmail?: string;
  senderName?: string | null;
  senderType?: "individual" | "business" | string;
  isKnownSender?: boolean;
  payerSourceBankName?: string | null;
  payerSourceAccountMasked?: string | null;
  payerSourceAccountNumber?: string | null;
  payerSavedAccounts?: PayerSavedBankAccount[];
  collectionAccount?: {
    accountName: string;
    bankName: string;
    accountNumber: string;
    paymentReference: string;
  };
  lockMode?: AmountLockMode;
  stagingStatus?: StagingReceiveMoneyStatus;
  stagingStatusLabel?: string;
  invoiceSnapshot?: ReceiveMoneyInvoiceSnapshot | null;
  payerProfile?: PayerProfileSnapshot | null;
  pendingReviewReason?: string | null;
}

export interface CreateRequestInput {
  corridorId: string;
  payoutAccountId: string;
  payInAmount: string;
  senderType: "individual" | "business";
  /** Optional: a generic payment link has no payer. */
  senderName?: string;
  senderEmail?: string;
  senderId?: string;
  payerBankName?: string;
  payerAccountNumber?: string;
  senderPhone?: string;
  senderDob?: string;
  purpose: PaymentPurpose;
  reference?: string;
  /** Default true — requester absorbs the 3% fee. */
  absorbFee?: boolean;
  /** Optional date (YYYY-MM-DD) the requester expects payment by. */
  dueDate?: string;
  /** Payment link expiry — preset day count or an explicit custom date. */
  expiry: InvoiceExpiry;
  idempotencyKey: string;
  /** Optional Receive Money promo code: the requester earns a bonus once the request is paid out. */
  promoCode?: string;
  /** Staging Mito additive fields */
  lockMode?: AmountLockMode;
  notes?: string;
  businessName?: string;
  taxPercent?: number;
  invoiceDiscountType?: "FIXED" | "PERCENT";
  invoiceDiscountValue?: number;
  invoiceLines?: InvoiceLineItem[];
}

async function getJSON<T>(url: string): Promise<T> {
  const res = await fetch(url, { credentials: "include" });
  const json = await res.json().catch(() => null);
  if (!res.ok) {
    throw Object.assign(new Error(json?.error?.message ?? "Request failed"), { status: res.status });
  }
  return json.data as T;
}

export const getEligibility = () => getJSON<Eligibility>("/api/request-money/eligibility");
export const getCorridors = () => getJSON<Corridor[]>("/api/request-money/corridors");
export const getPayoutAccounts = () => getJSON<PayoutAccountView[]>("/api/request-money/payout-accounts");

export function getQuote(corridorId: string, amount: string, absorbFee = true): Promise<Quote> {
  return getJSON<Quote>(
    `/api/request-money/quote?corridorId=${encodeURIComponent(corridorId)}&amount=${encodeURIComponent(amount)}&absorbFee=${absorbFee}`,
  );
}

export async function addPayoutAccount(input: {
  holderName: string;
  country: string;
  bankName: string;
  accountNumber: string;
  routingNumber?: string;
  currency: string;
}): Promise<PayoutAccountView> {
  const res = await apiRequest("POST", "/api/request-money/payout-accounts", input);
  const json = (await res.json()) as { data: PayoutAccountView };
  return json.data;
}

export async function deletePayoutAccount(id: string): Promise<void> {
  await apiRequest("DELETE", `/api/request-money/payout-accounts/${encodeURIComponent(id)}`);
}

export async function setDefaultPayoutAccount(id: string): Promise<void> {
  await apiRequest("PATCH", `/api/request-money/payout-accounts/${encodeURIComponent(id)}/default`);
}

/** Development-only hook that completes the stub bank verification. */
export async function devVerifyPayoutAccount(id: string): Promise<void> {
  await apiRequest("POST", `/api/dev/payout-accounts/${id}/verify`, {});
}

export async function createRequest(input: CreateRequestInput): Promise<{
  request: MoneyRequestView;
  checkoutUrl: string;
  emailCheckoutUrl?: string;
  qrUrl: string;
}> {
  const res = await apiRequest("POST", "/api/request-money/requests", input);
  const json = (await res.json()) as { data: { request: MoneyRequestView; checkoutUrl: string; emailCheckoutUrl?: string; qrUrl: string } };
  return json.data;
}

export const getRequests = () => getJSON<MoneyRequestView[]>("/api/request-money/requests");

export async function cancelRequest(id: string): Promise<void> {
  await apiRequest("POST", `/api/request-money/requests/${id}/cancel`, {});
}

export async function extendExpiry(id: string): Promise<string> {
  const res = await apiRequest("POST", `/api/request-money/requests/${id}/extend-expiry`, {});
  return ((await res.json()) as { data: { expiresAt: string } }).data.expiresAt;
}

export async function resendEmail(id: string, payer?: { email?: string; name?: string }): Promise<void> {
  await apiRequest("POST", `/api/request-money/requests/${id}/resend-email`, payer ?? {});
}

// ─── Public checkout APIs ─────────────────────────────────────────────────────

export function getPublicRequest(token: string, isEmailLink = false): Promise<PublicRequestView> {
  const prefix = isEmailLink ? "/api/public/requests/e/" : "/api/public/requests/";
  return getJSON<PublicRequestView>(`${prefix}${encodeURIComponent(token)}`);
}

export async function startPayerSession(params: {
  token: string;
  isEmailLink?: boolean;
}): Promise<{
  sessionId: string;
  sessionExpiresAt: string;
  quote: Quote;
  payerName: string;
  payerEmail: string;
}> {
  const { token, isEmailLink = false } = params;
  const prefix = isEmailLink ? "/api/public/requests/e/" : "/api/public/requests/";
  const res = await fetch(`${prefix}${encodeURIComponent(token)}/session`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    credentials: "include",
    body: JSON.stringify({}),
  });
  const json = await res.json().catch(() => null);
  if (!res.ok) {
    throw Object.assign(new Error(json?.error?.message ?? "Session could not be started."), {
      status: res.status,
      code: json?.error?.code,
    });
  }
  return json.data;
}

/** Check whether an email already belongs to a Rhemito account (identifier-first auth). */
export async function checkEmailRegistered(email: string): Promise<{ registered: boolean; status: string | null }> {
  const res = await fetch("/api/auth/check-email", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    credentials: "include",
    body: JSON.stringify({ email }),
  });
  const json = await res.json().catch(() => null);
  if (!res.ok) throw Object.assign(new Error(json?.message ?? "Could not check this email address."), { status: res.status });
  return { registered: !!json?.registered, status: json?.status ?? null };
}

/** Forgot-password: send a 6-digit reset PIN to the email's registered account (demo mode echoes devPin). */
export async function requestPasswordResetPin(email: string): Promise<{
  success: boolean;
  message: string;
  expiresInSeconds: number;
  resendAfterSeconds: number;
  devPin?: string;
}> {
  const res = await fetch("/api/auth/forgot-password", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    credentials: "include",
    body: JSON.stringify({ email }),
  });
  const json = await res.json().catch(() => null);
  if (!res.ok || !json) throw Object.assign(new Error(json?.message ?? "The reset PIN could not be sent."), { status: res.status });
  return json;
}

/** Forgot-password: verify the 6-digit PIN, set the new password and sign in. */
export async function resetPasswordWithPin(
  email: string,
  code: string,
  password: string,
  confirmPassword: string
): Promise<{ success: boolean; message: string }> {
  const res = await fetch("/api/auth/reset-password", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    credentials: "include",
    body: JSON.stringify({ email, code, password, confirmPassword }),
  });
  const json = await res.json().catch(() => null);
  if (!res.ok || !json) throw Object.assign(new Error(json?.message ?? "The password could not be reset."), { status: res.status });
  return json;
}

export async function sendPayerVerificationPin(
  token: string,
  email: string,
  isEmailLink = false,
  allowRegistered = true,
): Promise<{
  sent: boolean;
  isKnownSender?: boolean;
  senderName?: string | null;
  savedAccounts?: PayerSavedBankAccount[];
  expiresInSeconds: number;
  resendAfterSeconds: number;
  devPin?: string;
}> {
  const res = await fetch("/api/public/request-verifications/send", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    credentials: "include",
    body: JSON.stringify({ token, email, isEmailLink, allowRegistered }),
  });
  const json = await res.json().catch(() => null);
  if (!res.ok) throw Object.assign(new Error(json?.error?.message ?? "The PIN could not be sent."), { code: json?.error?.code, status: res.status });
  return json.data;
}

export async function verifyPayerVerificationPin(
  token: string,
  email: string,
  code: string,
  isEmailLink = false,
  profile?: {
    authenticatePayer?: boolean;
    accountType?: "individual" | "business";
    firstName?: string;
    lastName?: string;
    businessName?: string;
    gender?: string;
    dateOfBirth?: string;
    address?: string;
    city?: string;
    postcode?: string;
  },
): Promise<{
  verified?: boolean;
  payerName?: string;
  savedAccounts?: PayerSavedBankAccount[];
}> {
  const res = await fetch("/api/public/request-verifications/verify", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    credentials: "include",
    body: JSON.stringify({ token, email, code, isEmailLink, ...(profile ?? {}) }),
  });
  const json = await res.json().catch(() => null);
  if (!res.ok) throw Object.assign(new Error(json?.error?.message ?? "The PIN could not be verified."), { code: json?.error?.code, status: res.status });
  return json?.data ?? { verified: true };
}

export async function continueFromEmailLink(
  emailToken: string,
  params: {
    email?: string;
    accountType?: "individual" | "business";
    firstName?: string;
    lastName?: string;
    businessName?: string;
    gender?: string;
    dateOfBirth?: string;
    address?: string;
    city?: string;
    postcode?: string;
  },
): Promise<{
  verified: boolean;
  payerName: string;
  payerEmail: string;
  savedAccounts: PayerSavedBankAccount[];
}> {
  const res = await fetch(`/api/public/requests/e/${encodeURIComponent(emailToken)}/email-continue`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    credentials: "include",
    body: JSON.stringify(params),
  });
  const json = await res.json().catch(() => null);
  if (!res.ok) throw Object.assign(new Error(json?.error?.message ?? "Could not continue with this email link."), { code: json?.error?.code, status: res.status });
  return json.data;
}

export async function savePayerBankAccount(params: {
  token: string;
  isEmailLink?: boolean;
  bankName: string;
  accountNumber: string;
  accountName?: string;
  email?: string;
  saveToProfile?: boolean;
}): Promise<{
  account: PayerSavedBankAccount;
  savedAccounts: PayerSavedBankAccount[];
}> {
  const { token, isEmailLink = false, ...rest } = params;
  const prefix = isEmailLink ? "/api/public/requests/e/" : "/api/public/requests/";
  const res = await fetch(`${prefix}${encodeURIComponent(token)}/payer-bank-account`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    credentials: "include",
    body: JSON.stringify(rest),
  });
  const json = await res.json().catch(() => null);
  if (!res.ok) throw Object.assign(new Error(json?.error?.message ?? "Could not save bank account."), { code: json?.error?.code, status: res.status });
  return json.data;
}

/** GroupPay contributor identification: send a 6-digit PIN to an unregistered email (demo mode echoes devPin). */
export async function sendCampaignContributorPin(
  campaignId: string,
  email: string
): Promise<{ sent: boolean; expiresInSeconds: number; resendAfterSeconds: number; devPin?: string }> {
  const res = await fetch("/api/public/campaign-verifications/send", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    credentials: "include",
    body: JSON.stringify({ campaignId, email }),
  });
  const json = await res.json().catch(() => null);
  if (!res.ok) throw Object.assign(new Error(json?.error?.message ?? "The PIN could not be sent."), { code: json?.error?.code, status: res.status });
  return json.data;
}

/** GroupPay contributor identification: verify the 6-digit PIN for the email. */
export async function verifyCampaignContributorPin(campaignId: string, email: string, code: string): Promise<void> {
  const res = await fetch("/api/public/campaign-verifications/verify", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    credentials: "include",
    body: JSON.stringify({ campaignId, email, code }),
  });
  const json = await res.json().catch(() => null);
  if (!res.ok) throw Object.assign(new Error(json?.error?.message ?? "The PIN could not be verified."), { code: json?.error?.code, status: res.status });
}

export async function createIntent(token: string, method: string, sessionId: string, isEmailLink = false): Promise<{
  intentId: string;
  authorizationUrl: string;
  paymentReference: string;
  requestNumber: string;
}> {
  const prefix = isEmailLink ? "/api/public/requests/e/" : "/api/public/requests/";
  const res = await fetch(`${prefix}${encodeURIComponent(token)}/pay-intent`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    credentials: "include",
    body: JSON.stringify({ method, sessionId }),
  });
  const json = await res.json().catch(() => null);
  if (!res.ok) {
    throw Object.assign(new Error(json?.error?.message ?? "The payment could not be started."), {
      status: res.status,
      code: json?.error?.code,
    });
  }
  return json.data;
}

export async function releaseIntent(
  token: string,
  intentId?: string | null,
  isEmailLink = false,
): Promise<{ released: boolean; sessionId: string | null }> {
  const prefix = isEmailLink ? "/api/public/requests/e/" : "/api/public/requests/";
  const res = await fetch(`${prefix}${encodeURIComponent(token)}/release-intent`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    credentials: "include",
    body: JSON.stringify({ intentId: intentId ?? null }),
  });
  const json = await res.json().catch(() => null);
  if (!res.ok) {
    throw Object.assign(new Error(json?.error?.message ?? "Could not release payment reservation."), {
      status: res.status,
      code: json?.error?.code,
    });
  }
  return json.data;
}

export async function requestNewLink(token: string, isEmailLink = false, payerEmail?: string): Promise<{ success: boolean; message: string }> {
  const prefix = isEmailLink ? "/api/public/requests/e/" : "/api/public/requests/";
  const res = await fetch(`${prefix}${encodeURIComponent(token)}/request-new-link`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    credentials: "include",
    body: JSON.stringify({ payerEmail }),
  });
  const json = await res.json().catch(() => null);
  if (!res.ok) {
    throw Object.assign(new Error(json?.error?.message ?? "Failed to request a new payment link."), {
      status: res.status,
      code: json?.error?.code,
    });
  }
  return json.data;
}

/** Development provider simulation: completes authorisation via the signed webhook boundary. */
export async function devAuthorizeIntent(intentId: string): Promise<void> {
  const res = await fetch(`/api/dev/payin/${encodeURIComponent(intentId)}/authorize`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: "{}",
  });
  if (!res.ok) {
    const json = await res.json().catch(() => null);
    throw new Error(json?.error?.message ?? "Authorisation simulation failed.");
  }
}

export const METHOD_LABELS: Record<string, string> = {
  pay_by_bank: "Pay by Bank (open banking)",
  card: "Card (3-D Secure)",
  bank_transfer: "Local bank transfer",
  wallet: "Rhemito wallet",
};

/**
 * RM-01: the payer send amount to restore for a new Receive Money request is the
 * one from the latest SUCCESSFUL (paid out) request. Pending, cancelled, failed
 * and expired requests never replace it.
 */
export function lastSuccessfulPayerAmount(
  requests: MoneyRequestView[],
): { amount: string; currency: string } | null {
  const last = requests
    .filter((r) => r.status === "paid_out" && !!r.payInAmount && !!r.payInCurrency)
    .sort((a, b) =>
      String(b.paidOutAt ?? b.createdAt ?? "").localeCompare(String(a.paidOutAt ?? a.createdAt ?? "")),
    )[0];
  return last ? { amount: last.payInAmount, currency: last.payInCurrency } : null;
}

// ─── Staging Mito Mirror API Wrappers (Local DB Only) ─────────────────────────

export async function getRequest(id: string): Promise<{ request: MoneyRequestView }> {
  const res = await fetch(`/api/request-money/requests/${encodeURIComponent(id)}`, {
    credentials: "include",
  });
  const json = await res.json().catch(() => null);
  if (!res.ok) {
    throw Object.assign(new Error(json?.error?.message ?? "Payment request not found."), {
      status: res.status,
    });
  }
  return json.data;
}

export async function checkReceiverKyc(): Promise<{
  allowed: boolean;
  kycRequired: boolean;
  kycStatus: string;
  message: string;
}> {
  const res = await apiRequest("POST", "/api/request-money/check-receiver-kyc", {});
  const json = await res.json();
  return json.data;
}

export async function getRequestEarnQuote(
  currency: string,
  amount: number,
): Promise<RequestEarnQuote> {
  const res = await fetch(
    `/api/request-money/reward-quote?currency=${encodeURIComponent(currency)}&amount=${encodeURIComponent(String(amount))}`,
    { credentials: "include" },
  );
  if (!res.ok) {
    return {
      eligible: false,
      requesterReward: 0,
      requesterCurrency: currency,
      senderReward: 0,
      senderCurrency: currency,
      potentialTotal: amount,
      requesterText: "",
      senderText: "",
    };
  }
  const json = await res.json();
  return json.data;
}

export async function payAsSignedIn(
  token: string,
  isEmailLink = false,
): Promise<{ request: PublicRequestView; session: { sessionId: string; expiresAt: string } }> {
  const prefix = isEmailLink ? "/api/public/requests/e/" : "/api/public/requests/";
  const res = await fetch(`${prefix}${encodeURIComponent(token)}/pay-as-signed-in`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    credentials: "include",
    body: "{}",
  });
  const json = await res.json().catch(() => null);
  if (!res.ok) {
    throw Object.assign(new Error(json?.error?.message ?? "Could not continue as signed-in user."), {
      status: res.status,
      code: json?.error?.code,
    });
  }
  return json.data;
}

export async function savePayerDetails(
  token: string,
  profile: PayerProfileSnapshot,
  isEmailLink = false,
): Promise<{ request: PublicRequestView }> {
  const prefix = isEmailLink ? "/api/public/requests/e/" : "/api/public/requests/";
  const res = await fetch(`${prefix}${encodeURIComponent(token)}/payer-details`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    credentials: "include",
    body: JSON.stringify(profile),
  });
  const json = await res.json().catch(() => null);
  if (!res.ok) {
    throw new Error(json?.error?.message ?? "Could not save payer details.");
  }
  return json.data;
}

export async function setPayerPassword(token: string, password: string): Promise<{ saved: boolean }> {
  const res = await fetch(`/api/public/requests/${encodeURIComponent(token)}/set-password`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    credentials: "include",
    body: JSON.stringify({ password }),
  });
  const json = await res.json().catch(() => null);
  if (!res.ok) {
    throw new Error(json?.error?.message ?? "Could not save password.");
  }
  return json.data;
}

// ─── Payment-to-Sender Mapping API ──────────────────────────────────────────

export interface MappingCandidateSender {
  sender: {
    id: string;
    senderType: "individual" | "business";
    displayName: string;
    firstName: string;
    middleName: string;
    lastName: string;
    businessName: string;
    email: string;
    country: string;
    currency: string;
    relationship: string;
    bankName: string;
    accountNumberMasked: string;
  };
  matchScore: number;
  matched: boolean;
  exact: boolean;
  mismatchReason: string | null;
}

export interface MappingCandidatesResponse {
  request: MoneyRequestView;
  actualPayer: {
    senderType: "individual" | "business";
    displayName: string;
    firstName?: string;
    lastName?: string;
    businessName?: string;
    email?: string | null;
  };
  minMatchPercent: number;
  matchingSenders: MappingCandidateSender[];
  otherSenders: MappingCandidateSender[];
  escalated: boolean;
}

export async function getRequestMappingCandidates(requestId: string): Promise<MappingCandidatesResponse> {
  const res = await fetch(`/api/request-money/requests/${encodeURIComponent(requestId)}/mapping-candidates`, {
    credentials: "include",
  });
  const json = await res.json().catch(() => null);
  if (!res.ok) {
    throw new Error(json?.error?.message ?? "Could not load sender mapping candidates.");
  }
  return json.data;
}

export async function mapRequestToSender(
  requestId: string,
  payload: {
    senderId?: string;
    newSender?: {
      senderType: "individual" | "business";
      firstName?: string;
      middleName?: string;
      lastName?: string;
      businessName?: string;
      email: string;
      country: string;
      currency: string;
      relationship: string;
      phone?: string;
      bankName?: string;
      accountNumber?: string;
    };
  },
): Promise<{
  request: MoneyRequestView;
  mappedSender: MappedSenderSnapshot;
  matchScore: number;
  payoutReleased: boolean;
}> {
  const res = await fetch(`/api/request-money/requests/${encodeURIComponent(requestId)}/map-sender`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    credentials: "include",
    body: JSON.stringify(payload),
  });
  const json = await res.json().catch(() => null);
  if (!res.ok) {
    throw new Error(json?.error?.message ?? "Could not map sender to this payment.");
  }
  return json.data;
}
