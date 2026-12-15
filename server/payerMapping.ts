/**
 * Payment-to-Sender Mapping Engine (Scenarios 1–20).
 *
 * Pure, deterministic matching & evaluation logic:
 * - Normalizes casing, extra whitespace, punctuation, and accents (José -> jose).
 * - Individuals: matches First + Last name (ignoring optional middle name/initials).
 * - Businesses: matches businessName; Individual vs Business type mismatch is flagged.
 * - Threshold: >= 60% required for manual mapping / creating a mapped sender;
 *   100% (plus matching email for named requests, or unique match for returning open-link
 *   payers) qualifies for automatic mapping and immediate payout release.
 */

import type { MoneyRequest, SavedSenderRecord } from "@shared/schema";
import type { MappedSenderSnapshot, PayerMappingStatus } from "@shared/receiveMoneyStaging";
import { maskAccountNumber } from "@shared/money";

export const MAPPING_MIN_MATCH_PERCENT = 60;
export const MAPPING_ESCALATION_DAYS = 7;

export interface PayerIdentity {
  senderType: "individual" | "business";
  displayName: string;
  firstName?: string;
  lastName?: string;
  businessName?: string;
  email?: string | null;
  bankHolderName?: string | null;
}

export interface NameMatchResult {
  matched: boolean;
  exact: boolean;
  score: number; // 0..100
  reason?: "TYPE_MISMATCH" | "EMPTY_NAME" | "BELOW_THRESHOLD";
}

export function normalizeName(raw: string | null | undefined): string {
  if (!raw) return "";
  return raw
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[^a-zA-Z0-9\s]/g, " ")
    .toLowerCase()
    .replace(/\s+/g, " ")
    .trim();
}

export function extractFirstLast(raw: string | null | undefined): string {
  const norm = normalizeName(raw);
  if (!norm) return "";
  const parts = norm.split(" ").filter(Boolean);
  if (parts.length <= 2) return parts.join(" ");
  return `${parts[0]} ${parts[parts.length - 1]}`;
}

function levenshtein(a: string, b: string): number {
  if (a === b) return 0;
  if (!a.length) return b.length;
  if (!b.length) return a.length;
  const prev = new Array<number>(b.length + 1);
  const curr = new Array<number>(b.length + 1);
  for (let j = 0; j <= b.length; j++) prev[j] = j;
  for (let i = 1; i <= a.length; i++) {
    curr[0] = i;
    for (let j = 1; j <= b.length; j++) {
      const cost = a[i - 1] === b[j - 1] ? 0 : 1;
      curr[j] = Math.min(prev[j] + 1, curr[j - 1] + 1, prev[j - 1] + cost);
    }
    for (let j = 0; j <= b.length; j++) prev[j] = curr[j];
  }
  return prev[b.length];
}

export function stringSimilarityPercent(aRaw: string, bRaw: string): number {
  const a = normalizeName(aRaw);
  const b = normalizeName(bRaw);
  if (!a || !b) return 0;
  if (a === b) return 100;
  const maxLen = Math.max(a.length, b.length);
  const dist = levenshtein(a, b);
  return Math.max(0, Math.min(100, Math.round(((maxLen - dist) / maxLen) * 100)));
}

export function senderDisplayName(sender: Pick<SavedSenderRecord, "senderType" | "firstName" | "middleName" | "lastName" | "businessName">): string {
  if (sender.senderType === "business") {
    return (sender.businessName || "").trim();
  }
  return [sender.firstName, sender.middleName, sender.lastName].filter(Boolean).join(" ").trim();
}

export function computePayerNameMatch(
  actual: PayerIdentity,
  candidate: {
    senderType: "individual" | "business";
    displayName?: string;
    firstName?: string;
    lastName?: string;
    businessName?: string;
  },
): NameMatchResult {
  if (actual.senderType !== candidate.senderType) {
    return { matched: false, exact: false, score: 0, reason: "TYPE_MISMATCH" };
  }

  if (actual.senderType === "business") {
    const actualBiz = normalizeName(actual.businessName || actual.displayName);
    const candBiz = normalizeName(candidate.businessName || candidate.displayName);
    if (!actualBiz || !candBiz) {
      return { matched: false, exact: false, score: 0, reason: "EMPTY_NAME" };
    }
    const score = stringSimilarityPercent(actualBiz, candBiz);
    return {
      matched: score >= MAPPING_MIN_MATCH_PERCENT,
      exact: score === 100,
      score,
      ...(score < MAPPING_MIN_MATCH_PERCENT ? { reason: "BELOW_THRESHOLD" as const } : {}),
    };
  }

  // Individual: match First + Last (ignoring middle name/initials), also check swapped order
  const actualFirstLast = extractFirstLast(
    actual.firstName && actual.lastName ? `${actual.firstName} ${actual.lastName}` : actual.displayName,
  );
  const candFirstLast = extractFirstLast(
    candidate.firstName && candidate.lastName ? `${candidate.firstName} ${candidate.lastName}` : candidate.displayName,
  );
  if (!actualFirstLast || !candFirstLast) {
    return { matched: false, exact: false, score: 0, reason: "EMPTY_NAME" };
  }

  const directScore = stringSimilarityPercent(actualFirstLast, candFirstLast);
  const fullScore = stringSimilarityPercent(actual.displayName, candidate.displayName || candFirstLast);
  const candParts = candFirstLast.split(" ");
  const swappedScore =
    candParts.length === 2
      ? stringSimilarityPercent(actualFirstLast, `${candParts[1]} ${candParts[0]}`)
      : 0;
  const score = Math.max(directScore, fullScore, swappedScore);

  return {
    matched: score >= MAPPING_MIN_MATCH_PERCENT,
    exact: directScore === 100 || fullScore === 100,
    score,
    ...(score < MAPPING_MIN_MATCH_PERCENT ? { reason: "BELOW_THRESHOLD" as const } : {}),
  };
}

export function toMappedSenderSnapshot(sender: SavedSenderRecord): MappedSenderSnapshot {
  return {
    id: sender.id,
    senderType: sender.senderType,
    displayName: senderDisplayName(sender),
    firstName: sender.firstName || undefined,
    middleName: sender.middleName || undefined,
    lastName: sender.lastName || undefined,
    businessName: sender.businessName || undefined,
    email: sender.email || undefined,
    country: sender.country || undefined,
    currency: sender.currency || undefined,
    relationship: sender.relationship || undefined,
    bankName: sender.bankName || undefined,
    accountNumberMasked: sender.accountNumber ? maskAccountNumber(sender.accountNumber) : undefined,
  };
}

export interface FundedMappingDecision {
  autoMap: boolean;
  mappingStatus: PayerMappingStatus;
  matchScore: number;
  reason: string;
  matchedSender?: SavedSenderRecord;
  snapshot?: MappedSenderSnapshot;
}

/**
 * Evaluates a newly funded MoneyRequest against the requester's provided sender
 * details (if any) and their saved Senders list.
 */
export function evaluatePayerMappingOnFunded(
  request: MoneyRequest,
  actual: PayerIdentity,
  savedSenders: SavedSenderRecord[],
): FundedMappingDecision {
  // Scenario 14: Bank account holder differs from verified KYC/Mini-KYC name
  if (actual.bankHolderName && actual.bankHolderName.trim()) {
    const bankMatch = computePayerNameMatch(actual, {
      senderType: actual.senderType,
      displayName: actual.bankHolderName,
      businessName: actual.senderType === "business" ? actual.bankHolderName : undefined,
    });
    if (!bankMatch.matched) {
      return {
        autoMap: false,
        mappingStatus: "mismatch",
        matchScore: bankMatch.score,
        reason: `BANK_HOLDER_DIFFERS: Bank holder "${actual.bankHolderName}" differs from verified payer "${actual.displayName}".`,
      };
    }
  }

  const expectedName = (request.senderName || "").trim();
  const expectedEmail = (request.senderEmail || "").trim().toLowerCase();
  const actualEmail = (actual.email || request.payerEmail || "").trim().toLowerCase();
  const expectedType: "individual" | "business" =
    request.senderType === "business" ? "business" : "individual";

  // ── A. Named Request (Requester provided sender details upfront) ──
  if (expectedName) {
    const match = computePayerNameMatch(actual, {
      senderType: expectedType,
      displayName: expectedName,
      businessName: expectedType === "business" ? expectedName : undefined,
    });

    // Scenario 4: Business vs Individual mismatch
    if (match.reason === "TYPE_MISMATCH") {
      return {
        autoMap: false,
        mappingStatus: "mismatch",
        matchScore: 0,
        reason: `TYPE_MISMATCH: Request expected ${expectedType} "${expectedName}", paid by ${actual.senderType} "${actual.displayName}".`,
      };
    }

    // Scenario 3 & 5: Name mismatch (< 60%)
    if (!match.matched) {
      const sameEmail = Boolean(expectedEmail && actualEmail && expectedEmail === actualEmail);
      return {
        autoMap: false,
        mappingStatus: "mismatch",
        matchScore: match.score,
        reason: sameEmail
          ? `SAME_EMAIL_DIFFERENT_NAME: Expected "${expectedName}", actual verified payer is "${actual.displayName}".`
          : `NAME_MISMATCH: Expected "${expectedName}", actual payer is "${actual.displayName}" (${match.score}% match).`,
      };
    }

    // Scenario 6: Name matches, but email differs
    if (expectedEmail && actualEmail && expectedEmail !== actualEmail) {
      return {
        autoMap: false,
        mappingStatus: "mismatch",
        matchScore: match.score,
        reason: `EMAIL_MISMATCH: Payer name matches "${actual.displayName}", but paid using a different email address.`,
      };
    }

    // Scenario 2: Minor variation (60%..99%) -> ask requester to select/confirm
    if (!match.exact) {
      return {
        autoMap: false,
        mappingStatus: "unmapped",
        matchScore: match.score,
        reason: `MINOR_VARIATION: "${actual.displayName}" is a ${match.score}% match with "${expectedName}". Confirm or map sender to release payout.`,
      };
    }

    // Scenario 1: Exact match (+ email match if provided) -> Auto-map!
    const existingExact = savedSenders.find(
      (s) => computePayerNameMatch(actual, {
        senderType: s.senderType,
        displayName: senderDisplayName(s),
        firstName: s.firstName,
        lastName: s.lastName,
        businessName: s.businessName,
      }).exact,
    );
    const snapshot: MappedSenderSnapshot = existingExact
      ? toMappedSenderSnapshot(existingExact)
      : {
          id: `named_${request.id}`,
          senderType: actual.senderType,
          displayName: actual.displayName,
          email: actual.email || request.senderEmail || undefined,
          country: request.senderCountry || undefined,
          currency: request.payInCurrency,
        };
    return {
      autoMap: true,
      mappingStatus: "auto_mapped",
      matchScore: 100,
      reason: "EXACT_MATCH_NAMED_REQUEST",
      matchedSender: existingExact,
      snapshot,
    };
  }

  // ── B. Open / Shareable Link (Requester did NOT provide sender details) ──
  const exactMatches = savedSenders.filter((s) =>
    computePayerNameMatch(actual, {
      senderType: s.senderType,
      displayName: senderDisplayName(s),
      firstName: s.firstName,
      lastName: s.lastName,
      businessName: s.businessName,
    }).exact,
  );

  // Scenario 15: Returning payer with a unique exact match in saved Senders -> Auto-map!
  if (exactMatches.length === 1) {
    const matched = exactMatches[0];
    return {
      autoMap: true,
      mappingStatus: "auto_mapped",
      matchScore: 100,
      reason: "AUTO_MAPPED_RETURNING_SENDER",
      matchedSender: matched,
      snapshot: toMappedSenderSnapshot(matched),
    };
  }

  // Scenario 7, 8, 10: Hold in Awaiting Sender Mapping
  return {
    autoMap: false,
    mappingStatus: "unmapped",
    matchScore: exactMatches.length > 1 ? 100 : 0,
    reason:
      exactMatches.length > 1
        ? `MULTIPLE_SENDERS_MATCH: ${exactMatches.length} saved senders match "${actual.displayName}". Select the correct sender to release payout.`
        : `OPEN_LINK_UNMAPPED: Payment received from "${actual.displayName}". Map to an existing sender or add them to release payout.`,
  };
}

export function isMappingEscalated(request: Pick<MoneyRequest, "status" | "fundedAt">, now: Date = new Date()): boolean {
  if (request.status !== "awaiting_sender_mapping" || !request.fundedAt) return false;
  const elapsedMs = now.getTime() - request.fundedAt.getTime();
  return elapsedMs >= MAPPING_ESCALATION_DAYS * 24 * 60 * 60 * 1000;
}
