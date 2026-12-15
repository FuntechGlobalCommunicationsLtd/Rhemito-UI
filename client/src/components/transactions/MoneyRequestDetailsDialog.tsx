/**
 * Money Request details dialog — opened from the Dashboard transactions
 * table's View button. Carries every column of the removed /payment-requests
 * page (sender pays, you receive, payout account, created, expires, status)
 * plus its per-status actions (resend email, copy payment link, cancel).
 */

import { useState } from "react";
import { AlertTriangle, CheckCircle2, Copy, Mail, UserCheck, XCircle } from "lucide-react";
import { Button } from "@/components/ui/button";
import { MapSenderModal } from "@/components/transactions/MapSenderModal";
import { CURRENCY_SYMBOLS } from "@shared/currencies";
import { formatShortDate } from "@shared/invoice-logic";
import type { MoneyRequestView } from "@/lib/requests";
import { cn } from "@/lib/utils";
import { moneyRequestAwaiting, moneyRequestLinkShareable, moneyRequestStatusInfo } from "@/lib/unifiedTransactions";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";

interface MoneyRequestDetailsDialogProps {
  request: MoneyRequestView | null;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onResendEmail: (request: MoneyRequestView) => void;
  onCopyPaymentLink: (request: MoneyRequestView) => void;
  /** Hands the request to the cancel confirmation dialog. */
  onCancelRequest: (request: MoneyRequestView) => void;
}

function DetailRow({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="flex justify-between gap-4 py-2">
      <span className="text-muted-foreground shrink-0">{label}</span>
      <span className="text-right font-medium text-slate-800">{children}</span>
    </div>
  );
}

export function MoneyRequestDetailsDialog({
  request,
  open,
  onOpenChange,
  onResendEmail,
  onCopyPaymentLink,
  onCancelRequest,
}: MoneyRequestDetailsDialogProps) {
  const [mapModalOpen, setMapModalOpen] = useState(false);

  if (!request) return null;

  const awaiting = moneyRequestAwaiting(request.status);
  const needsMapping = request.status === "awaiting_sender_mapping";
  const canRemap = ["payout_pending", "paid_out", "funded"].includes(request.status);
  const linkShareable = moneyRequestLinkShareable(request.status);
  const status = moneyRequestStatusInfo(request.status);
  const paySymbol = CURRENCY_SYMBOLS[request.payInCurrency] ?? "";
  const payoutSymbol = CURRENCY_SYMBOLS[request.payoutCurrency] ?? "";

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-lg" data-testid="dialog-request-details">
        <DialogHeader>
          <DialogTitle className="font-display text-lg">Money request details</DialogTitle>
          <DialogDescription>
            Track this request across its lifecycle — link, email and QR all share one secure URL
          </DialogDescription>
        </DialogHeader>

        <div className="space-y-3">
          <div className="flex items-center gap-2">
            <span
              className={cn("inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-xs font-medium border", status.pill)}
              data-testid={`request-status-${request.status}`}
            >
              <span className={cn("w-1.5 h-1.5 rounded-full", status.dot)} />
              {status.label}
            </span>
            <span className="font-mono text-xs font-semibold text-slate-800">{request.requestNumber}</span>
          </div>
          {request.failureReason && (
            <p className="text-xs text-red-600" data-testid="request-failure-reason">{request.failureReason}</p>
          )}

          <div className="rounded-xl border border-border divide-y divide-border text-sm">
            <DetailRow label="Sender">
              <span>
                {request.payerName || request.senderName || request.payerEmailMasked || request.senderEmail || "Any payer"}
                {(request.payerEmailMasked || request.senderEmail) && (
                  <span className="block text-xs font-normal text-muted-foreground">
                    {request.payerEmailMasked || request.senderEmail}
                  </span>
                )}
              </span>
            </DetailRow>
            <DetailRow label="Sender Pays">
              {paySymbol}{request.senderPaysAmount} {request.payInCurrency}
            </DetailRow>
            <DetailRow label="You Receive">
              <span className="text-primary">
                {payoutSymbol}{request.payoutAmount ?? request.payInAmount} {request.payoutCurrency}
              </span>
              <span className="block text-xs font-normal text-muted-foreground">
                {request.absorbFee ? `after ${request.feeAmount} fee` : `${request.feeAmount} fee charged to sender`}
              </span>
            </DetailRow>
            <DetailRow label="Settlement Bank Account">
              <span>
                {request.payoutAccount.bankName}
                <span className="block text-xs font-normal text-muted-foreground">{request.payoutAccount.maskedNumber}</span>
              </span>
            </DetailRow>
            <DetailRow label="Created">
              {request.createdAt ? formatShortDate(request.createdAt.slice(0, 10)) : "—"}
            </DetailRow>
            <DetailRow label="Expires">
              {formatShortDate(request.expiresAt.slice(0, 10))}
            </DetailRow>
            {(needsMapping || request.mappedSenderSnapshot || request.mappingStatus) && (
              <DetailRow label="Sender Mapping">
                {request.mappedSenderSnapshot ? (
                  <span className="inline-flex flex-col items-end gap-0.5">
                    <span className="inline-flex items-center gap-1 text-emerald-700 font-semibold">
                      <CheckCircle2 className="w-3.5 h-3.5" />
                      {request.mappedSenderSnapshot.displayName}
                      {request.mappingMatchScore != null ? ` (${request.mappingMatchScore}%)` : ""}
                    </span>
                    <span className="text-[11px] font-normal text-muted-foreground">
                      {request.mappingStatus === "auto_mapped" ? "Auto-mapped" : "Mapped by requester"}
                    </span>
                  </span>
                ) : (
                  <span className="inline-flex items-center gap-1 text-amber-700 font-semibold">
                    <AlertTriangle className="w-3.5 h-3.5" />
                    {request.mappingStatus === "mismatch" ? "Mismatch — Action Required" : "Awaiting Mapping"}
                  </span>
                )}
              </DetailRow>
            )}
          </div>
          {needsMapping && request.mappingReason && (
            <div className="rounded-lg border border-amber-200 bg-amber-50 p-3 text-xs text-amber-900">
              {request.mappingReason}
            </div>
          )}
        </div>

        <div className="flex flex-wrap items-center justify-end gap-2 pt-1">
          {needsMapping && (
            <Button
              size="sm"
              className="bg-amber-600 hover:bg-amber-700 text-white"
              onClick={() => setMapModalOpen(true)}
              data-testid="button-details-map-sender"
            >
              <UserCheck className="w-4 h-4 mr-1.5" />
              Map Sender & Release Payout
            </Button>
          )}
          {canRemap && (
            <Button
              variant="outline"
              size="sm"
              onClick={() => setMapModalOpen(true)}
              data-testid="button-details-change-sender"
            >
              <UserCheck className="w-4 h-4 mr-1.5" />
              {request.mappedSenderSnapshot ? "Change Sender" : "Map Sender"}
            </Button>
          )}
          {awaiting && (
            <Button variant="outline" size="sm" onClick={() => onResendEmail(request)} data-testid="button-details-resend-email">
              <Mail className="w-4 h-4 mr-1.5" />
              Resend Email
            </Button>
          )}
          {linkShareable && (
            <Button variant="outline" size="sm" onClick={() => onCopyPaymentLink(request)} data-testid="button-details-copy-link">
              <Copy className="w-4 h-4 mr-1.5" />
              Copy Payment Link
            </Button>
          )}
          {awaiting && (
            <Button
              variant="outline"
              size="sm"
              className="text-red-600 border-red-200 hover:bg-red-50 hover:text-red-700"
              onClick={() => onCancelRequest(request)}
              data-testid="button-details-cancel-request"
            >
              <XCircle className="w-4 h-4 mr-1.5" />
              Cancel Request
            </Button>
          )}
        </div>
      </DialogContent>
      <MapSenderModal
        request={request}
        open={mapModalOpen}
        onOpenChange={setMapModalOpen}
        onMapped={() => onOpenChange(false)}
      />
    </Dialog>
  );
}
