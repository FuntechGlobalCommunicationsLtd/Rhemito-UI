import { useEffect, useState } from "react";
import { useLocation, useParams } from "wouter";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import {
  ArrowLeft,
  CalendarClock,
  Check,
  Copy,
  Loader2,
  Mail,
  RefreshCw,
  XCircle,
} from "lucide-react";
import { DashboardLayout } from "@/components/layout/DashboardLayout";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { QuoteBreakdown } from "@/components/receive-money/QuoteBreakdown";
import { RequestEarnNotice } from "@/components/receive-money/RequestEarnNotice";
import { StagingStatusBadge } from "@/components/receive-money/StagingStatusBadge";
import {
  cancelRequest,
  extendExpiry,
  getRequest,
  getRequestEarnQuote,
  resendEmail,
  type MoneyRequestView,
} from "@/lib/requests";
import type { RequestEarnQuote } from "@shared/receiveMoneyStaging";
import { useToast } from "@/hooks/use-toast";

export default function ReceiveMoneyDetail() {
  const params = useParams<{ id: string }>();
  const [, setLocation] = useLocation();
  const { toast } = useToast();
  const queryClient = useQueryClient();

  const [copied, setCopied] = useState(false);
  const [busyAction, setBusyAction] = useState<string | null>(null);
  const [earnQuote, setEarnQuote] = useState<RequestEarnQuote | null>(null);

  const { data, isLoading, error } = useQuery({
    queryKey: ["receive-money-detail", params.id],
    queryFn: () => getRequest(params.id),
    enabled: Boolean(params.id),
  });

  const req: MoneyRequestView | undefined = data?.request;

  useEffect(() => {
    if (!req) return;
    let cancelled = false;
    const payoutNum = Number(req.payoutAmount ?? req.payInAmount ?? 0);
    getRequestEarnQuote(req.payoutCurrency, payoutNum).then((q) => {
      if (!cancelled) setEarnQuote(q.eligible ? q : null);
    });
    return () => {
      cancelled = true;
    };
  }, [req?.id, req?.payoutCurrency, req?.payoutAmount, req?.payInAmount]);

  const handleCopy = async () => {
    if (!req?.checkoutUrl) return;
    try {
      await navigator.clipboard.writeText(req.checkoutUrl);
      setCopied(true);
      toast({ title: "Payment link copied", description: req.requestNumber });
      setTimeout(() => setCopied(false), 2000);
    } catch {
      toast({ title: "Could not copy link", variant: "destructive" });
    }
  };

  const handleResend = async () => {
    if (!req) return;
    setBusyAction("resend");
    try {
      await resendEmail(req.id);
      toast({ title: "Email resent", description: "Payment request email has been queued." });
    } catch (err: any) {
      toast({ title: "Could not resend email", description: err?.message, variant: "destructive" });
    } finally {
      setBusyAction(null);
    }
  };

  const handleExtend = async () => {
    if (!req) return;
    setBusyAction("extend");
    try {
      await extendExpiry(req.id);
      await queryClient.invalidateQueries({ queryKey: ["receive-money-detail", params.id] });
      toast({ title: "Expiry extended", description: "Payment link expiry has been extended." });
    } catch (err: any) {
      toast({ title: "Could not extend expiry", description: err?.message, variant: "destructive" });
    } finally {
      setBusyAction(null);
    }
  };

  const handleCancel = async () => {
    if (!req) return;
    setBusyAction("cancel");
    try {
      await cancelRequest(req.id);
      await queryClient.invalidateQueries({ queryKey: ["receive-money-detail", params.id] });
      await queryClient.invalidateQueries({ queryKey: ["/api/payments-received"] });
      toast({ title: "Request cancelled", description: `${req.requestNumber} has been cancelled.` });
    } catch (err: any) {
      toast({ title: "Could not cancel request", description: err?.message, variant: "destructive" });
    } finally {
      setBusyAction(null);
    }
  };

  const isOpen = req ? ["active", "viewed"].includes(req.status) : false;
  const snap = req?.invoiceSnapshot;
  const senderPays = Number(req?.senderPaysAmount ?? req?.payInAmount ?? 0);
  const fee = Number(req?.feeAmount ?? 0);
  const youReceive = Number(req?.payoutAmount ?? req?.payInAmount ?? 0);

  return (
    <DashboardLayout>
      <div className="mx-auto max-w-4xl space-y-6 pb-10">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div className="flex items-center gap-3">
            <Button
              variant="outline"
              size="icon"
              onClick={() => setLocation("/transactions")}
              aria-label="Back to transactions"
            >
              <ArrowLeft className="h-4 w-4" />
            </Button>
            <div>
              <h1 className="font-display text-xl font-bold text-foreground">
                {req?.requestNumber ?? "Receive Money Request"}
              </h1>
              {req ? (
                <div className="mt-1 flex items-center gap-2">
                  <StagingStatusBadge
                    status={req.stagingStatus}
                    label={req.stagingStatusLabel}
                  />
                  {req.tun ? (
                    <span className="text-xs text-muted-foreground">TUN: {req.tun}</span>
                  ) : null}
                </div>
              ) : null}
            </div>
          </div>

          {req ? (
            <div className="flex flex-wrap gap-2">
              {isOpen ? (
                <>
                  <Button variant="outline" size="sm" onClick={handleCopy} className="gap-1.5">
                    {copied ? <Check className="h-4 w-4" /> : <Copy className="h-4 w-4" />}
                    {copied ? "Copied" : "Copy link"}
                  </Button>
                  {req.senderEmail ? (
                    <Button
                      variant="outline"
                      size="sm"
                      onClick={handleResend}
                      disabled={busyAction !== null}
                      className="gap-1.5"
                    >
                      {busyAction === "resend" ? (
                        <Loader2 className="h-4 w-4 animate-spin" />
                      ) : (
                        <Mail className="h-4 w-4" />
                      )}
                      Resend email
                    </Button>
                  ) : null}
                  {!req.expiryExtendedOnce ? (
                    <Button
                      variant="outline"
                      size="sm"
                      onClick={handleExtend}
                      disabled={busyAction !== null}
                      className="gap-1.5"
                    >
                      <CalendarClock className="h-4 w-4" />
                      Extend expiry
                    </Button>
                  ) : null}
                  <Button
                    variant="destructive"
                    size="sm"
                    onClick={handleCancel}
                    disabled={busyAction !== null}
                    className="gap-1.5"
                  >
                    <XCircle className="h-4 w-4" />
                    Cancel
                  </Button>
                </>
              ) : (
                <Button
                  variant="outline"
                  size="sm"
                  onClick={() => setLocation("/request-payment")}
                  className="gap-1.5"
                >
                  <RefreshCw className="h-4 w-4" />
                  Request again
                </Button>
              )}
            </div>
          ) : null}
        </div>

        {isLoading ? (
          <Card>
            <CardContent className="flex items-center justify-center py-12 text-muted-foreground">
              <Loader2 className="mr-2 h-5 w-5 animate-spin" />
              Loading request details…
            </CardContent>
          </Card>
        ) : error || !req ? (
          <Card>
            <CardContent className="py-10 text-center text-sm text-muted-foreground">
              Payment request not found.
            </CardContent>
          </Card>
        ) : (
          <div className="grid grid-cols-1 gap-6 lg:grid-cols-3">
            <div className="space-y-6 lg:col-span-2">
              {earnQuote?.requesterText ? (
                <RequestEarnNotice text={earnQuote.requesterText} />
              ) : null}

              <QuoteBreakdown
                lockMode={req.lockMode ?? "receive"}
                senderPays={senderPays}
                fee={fee}
                youReceive={youReceive}
                billCurrency={req.payInCurrency}
                receiveCurrency={req.payoutCurrency}
                rate={req.fxRate}
                sameCurrency={req.payInCurrency === req.payoutCurrency}
                ready={senderPays > 0 || youReceive > 0}
                settlementLabel={`${req.payoutAccount.bankName} · ${req.payoutAccount.maskedNumber}`}
                potentialBonus={earnQuote?.requesterReward ?? 0}
                potentialTotal={earnQuote?.potentialTotal ?? 0}
                bonusCurrency={earnQuote?.requesterCurrency}
              />

              {Array.isArray(snap?.items) && snap.items.length > 0 ? (
                <Card>
                  <CardHeader>
                    <CardTitle className="text-base">Invoice lines</CardTitle>
                  </CardHeader>
                  <CardContent>
                    <div className="overflow-x-auto">
                      <table className="w-full text-left text-sm">
                        <thead>
                          <tr className="border-b text-xs text-muted-foreground">
                            <th className="py-2 pr-3">Description</th>
                            <th className="py-2 pr-3">Qty</th>
                            <th className="py-2 pr-3">Unit</th>
                            <th className="py-2 text-right">Amount</th>
                          </tr>
                        </thead>
                        <tbody>
                          {snap.items.map((item, idx) => (
                            <tr key={idx} className="border-b border-border/50">
                              <td className="py-2 pr-3 font-medium">{item.description}</td>
                              <td className="py-2 pr-3">{item.quantity}</td>
                              <td className="py-2 pr-3">{Number(item.unitPrice).toFixed(2)}</td>
                              <td className="py-2 text-right font-semibold">
                                {Number(item.amount).toFixed(2)}
                              </td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  </CardContent>
                </Card>
              ) : null}
            </div>

            <div className="space-y-4">
              <Card>
                <CardHeader>
                  <CardTitle className="text-base">Request details</CardTitle>
                </CardHeader>
                <CardContent className="space-y-2.5 text-sm">
                  <div className="flex justify-between gap-2">
                    <span className="text-muted-foreground">Reference</span>
                    <span className="font-medium">{req.reference || "—"}</span>
                  </div>
                  <div className="flex justify-between gap-2">
                    <span className="text-muted-foreground">Purpose</span>
                    <span className="font-medium">{req.purpose || "—"}</span>
                  </div>
                  <div className="flex justify-between gap-2">
                    <span className="text-muted-foreground">Payer</span>
                    <span className="font-medium">
                      {req.payerName || req.senderName || req.senderEmail || "Open link"}
                    </span>
                  </div>
                  <div className="flex justify-between gap-2">
                    <span className="text-muted-foreground">Expires</span>
                    <span className="font-medium">
                      {new Date(req.expiresAt).toLocaleDateString("en-GB")}
                    </span>
                  </div>
                  {req.paidOutAt ? (
                    <div className="flex justify-between gap-2">
                      <span className="text-muted-foreground">Paid out</span>
                      <span className="font-medium">
                        {new Date(req.paidOutAt).toLocaleString("en-GB")}
                      </span>
                    </div>
                  ) : null}
                </CardContent>
              </Card>

              <Card>
                <CardHeader>
                  <CardTitle className="text-base">Settlement account</CardTitle>
                </CardHeader>
                <CardContent className="space-y-2 text-sm">
                  <div className="font-semibold text-foreground">
                    {req.payoutAccount.bankName}
                  </div>
                  <div className="text-muted-foreground">
                    {req.payoutAccount.maskedNumber} · {req.payoutCurrency}
                  </div>
                  <div className="text-xs text-muted-foreground">
                    {req.payoutAccount.holderName} ({req.payoutAccount.country})
                  </div>
                </CardContent>
              </Card>
            </div>
          </div>
        )}
      </div>
    </DashboardLayout>
  );
}
