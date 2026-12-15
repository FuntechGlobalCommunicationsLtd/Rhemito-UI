import { useState, useMemo, useEffect } from "react";
import { useLocation, useSearch } from "wouter";
import { apiRequest, queryClient } from "@/lib/queryClient";
import { useQuery } from "@tanstack/react-query";
import { motion, AnimatePresence } from "framer-motion";
import {
  Search,
  ArrowUpRight,
  ArrowDownLeft,
  ChevronLeft,
  ChevronRight,
  Mail,
  XCircle,
  Copy,
  FilePlus2,
  Receipt,
  MoreVertical,
  X,
} from "lucide-react";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { CancelTransactionModal, type TransactionDetails } from "@/components/CancelTransactionModal";
import { SendMoneyReceiptDialog } from "@/components/transactions/SendMoneyReceiptDialog";
import type { SendMoneyTransactionView } from "@shared/sendMoney";
import { CancelMoneyRequestDialog } from "@/components/transactions/CancelMoneyRequestDialog";
import { MoneyRequestDetailsDialog } from "@/components/transactions/MoneyRequestDetailsDialog";
import { MapSenderModal } from "@/components/transactions/MapSenderModal";
import { CancelInvoiceDialog } from "@/components/invoices/CancelInvoiceDialog";
import { cancelRequest, getRequests, resendEmail, type MoneyRequestView } from "@/lib/requests";
import { invoiceListUrl, resendInvoiceNotificationRequest, type InvoiceListItem, type InvoiceListResponse } from "@/lib/invoices";
import { fetchCampaigns } from "@/lib/groupPay";
import { cancelSendMoneyTransaction, getSendMoneyTransactions, toSendMoneyRow } from "@/lib/sendMoney";
import { CURRENCY_SYMBOLS } from "@shared/currencies";
import { formatAccountAmount } from "@/data/collectionAccounts";
import {
  TYPE_BADGES,
  fromCampaign,
  fromInvoice,
  fromMoneyRequest,
  invoiceActionable,
  moneyRequestAwaiting,
  moneyRequestLinkShareable,
  sendMoneyDateSort,
  type TransactionType,
  type UnifiedTransactionRow,
} from "@/lib/unifiedTransactions";
import { useToast } from "@/hooks/use-toast";
import { useIsMobile } from "@/hooks/use-mobile";
import { useAuth } from "@/hooks/use-auth";
import { cn } from "@/lib/utils";
import { DashboardLayout } from "@/components/layout/DashboardLayout";
import { Card, CardContent } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { Input } from "@/components/ui/input";
import { Skeleton } from "@/components/ui/skeleton";
import {
  Tooltip,
  TooltipContent,
  TooltipTrigger,
} from "@/components/ui/tooltip";

const scheduledTransactions = [
  {
    id: "SCH001",
    recipient: "Monthly Rent",
    service: "Bank Transfer",
    date: "01 Nov 2025",
    amount: "GBP 800.00",
    status: "scheduled",
  },
];

interface SendMoneyTx {
  id: string;
  recipient: string;
  service: string;
  date: string;
  amount: string;
  status: string;
  receipt?: SendMoneyTransactionView;
}

type TypeFilter = "all" | TransactionType;

const TRANSACTIONS_PAGE_SIZE = 20;

const TYPE_FILTERS: { value: TypeFilter; label: string }[] = [
  { value: "all", label: "All" },
  { value: "send_money", label: "Send money" },
  { value: "receive_money", label: "Receive money" },
  { value: "invoice", label: "Invoices" },
  { value: "campaign", label: "Campaigns" },
];

type MergedRow =
  | { kind: "send_money"; scheduled: boolean; dateSort: number; tx: SendMoneyTx }
  | { kind: "receive_money" | "invoice" | "campaign"; dateSort: number; row: UnifiedTransactionRow };

function formatGmtTime24(timestampMs: number, dateLabel: string): string | null {
  if (!dateLabel || dateLabel === "—") return null;
  const ms = timestampMs > 0 ? timestampMs : Date.parse(`${dateLabel} 00:00:00 GMT`);
  if (!Number.isFinite(ms) || ms <= 0) return null;
  const d = new Date(ms);
  const hh = String(d.getUTCHours()).padStart(2, "0");
  const mm = String(d.getUTCMinutes()).padStart(2, "0");
  return `${hh}:${mm} GMT`;
}

function formatDashboardAmount(rawAmount: string): string {
  const codeMatch = rawAmount.match(/\b([A-Z]{3})\b/);
  const code = codeMatch?.[1];
  let symbol = code ? CURRENCY_SYMBOLS[code] : undefined;
  if (!symbol && code) {
    try {
      const parts = new Intl.NumberFormat("en-GB", {
        style: "currency",
        currency: code,
        currencyDisplay: "narrowSymbol",
      }).formatToParts(0);
      symbol = parts.find((p) => p.type === "currency")?.value;
    } catch {
      symbol = undefined;
    }
  }
  const numMatch = rawAmount.replace(/,/g, "").match(/-?\d+(?:\.\d+)?/);
  if (!numMatch) return rawAmount;
  const formattedNum = formatAccountAmount(Number(numMatch[0]));
  return symbol ? `${symbol} ${formattedNum}` : formattedNum;
}

function DateCellWithGmtTooltip({ dateLabel, timestampMs }: { dateLabel: string; timestampMs: number }) {
  const gmtTime = formatGmtTime24(timestampMs, dateLabel);
  if (!gmtTime) {
    return <span>{dateLabel}</span>;
  }
  return (
    <Tooltip delayDuration={150}>
      <TooltipTrigger asChild>
        <span
          tabIndex={0}
          className="cursor-default border-b border-dotted border-transparent hover:border-slate-400 transition-colors focus-visible:outline-none"
        >
          {dateLabel}
        </span>
      </TooltipTrigger>
      <TooltipContent
        side="top"
        className="bg-foreground text-background px-2.5 py-1 text-xs font-medium shadow-sm tabular-nums"
      >
        {gmtTime}
      </TooltipContent>
    </Tooltip>
  );
}

function OrderNoCell({ orderNo }: { orderNo: string }) {
  const compact = orderNo.length > 2 ? `${orderNo.slice(0, 2)}...` : orderNo;
  return (
    <>
      <span className="hidden @4xl:inline tracking-tight whitespace-nowrap">
        {orderNo}
      </span>
      <Tooltip delayDuration={150}>
        <TooltipTrigger asChild>
          <span
            tabIndex={0}
            className="inline @4xl:hidden tracking-tight whitespace-nowrap cursor-default border-b border-dotted border-transparent hover:border-slate-400 transition-colors focus-visible:outline-none"
          >
            {compact}
          </span>
        </TooltipTrigger>
        <TooltipContent
          side="top"
          className="bg-foreground text-background px-2.5 py-1 text-xs font-medium shadow-sm tabular-nums"
        >
          {orderNo}
        </TooltipContent>
      </Tooltip>
    </>
  );
}

function SendMoneyRow({
  tx,
  dateSort,
  scheduled,
  onCancel,
  onReceipt,
}: {
  tx: SendMoneyTx;
  dateSort: number;
  scheduled: boolean;
  onCancel: (tx: SendMoneyTx) => void;
  onReceipt: (tx: SendMoneyTx) => void;
}) {
  const TERMINAL_STATUSES = ["completed", "failed", "cancelled"] as const;
  const isTerminal = (TERMINAL_STATUSES as readonly string[]).includes(tx.status);
  const canCancel = tx.status === "awaiting_payment";

  return (
    <TableRow
      data-testid={scheduled ? `row-scheduled-${tx.id}` : `row-transaction-${tx.id}`}
      className={cn(
        "hover:bg-slate-50/80 transition-colors duration-150 group border-b border-slate-100 last:border-b-0",
        tx.status === "awaiting_payment" && "border-l-2 border-l-amber-400 bg-amber-50/15"
      )}
    >
      <TableCell className="text-[13px] font-medium text-slate-700 py-4 pl-4 sm:pl-6">
        <div className="flex items-center gap-2.5">
          <span className="w-5 h-5 rounded-full border border-blue-500 text-blue-600 flex items-center justify-center shrink-0">
            <ArrowUpRight className="w-3 h-3" aria-hidden />
          </span>
          <OrderNoCell orderNo={tx.id} />
        </div>
        <div className="text-xs font-bold text-gray-900 mt-0.5 sm:hidden pl-7 tabular-nums">
          {formatDashboardAmount(tx.amount)}
        </div>
      </TableCell>
      <TableCell className="text-slate-500 text-[13px] hidden sm:table-cell py-4">
        <DateCellWithGmtTooltip dateLabel={tx.date} timestampMs={dateSort} />
      </TableCell>
      <TableCell className="text-[13px] font-medium text-slate-700 py-4">
        <div>{tx.recipient}</div>
      </TableCell>
      <TableCell className="text-slate-500 text-[13px] hidden md:table-cell py-4">
        <span>{tx.service}</span>
      </TableCell>
      <TableCell className="text-slate-600 text-[13px] font-normal py-4 hidden sm:table-cell">
        <span className="tabular-nums whitespace-nowrap">{formatDashboardAmount(tx.amount)}</span>
      </TableCell>
      <TableCell className="text-center py-4">
        {scheduled ? (
          <div className="flex items-center justify-center gap-2">
            <span title="Scheduled" className="status-light inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-xs font-medium bg-amber-50 text-[#a79032] border border-amber-200 shadow-2xs">
              <span className="w-2 h-2 rounded-full bg-[#a79032] animate-pulse" />
              Scheduled
            </span>
          </div>
        ) : (
          <div className="flex items-center justify-center gap-2">
            <AnimatePresence mode="wait">
              {tx.status === "cancelled" ? (
                <motion.span
                  title="Cancelled"
                  key="cancelled"
                  initial={{ opacity: 0, scale: 0.95 }}
                  animate={{ opacity: 1, scale: 1 }}
                  exit={{ opacity: 0, scale: 0.95 }}
                  transition={{ duration: 0.2 }}
                  className="status-light inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-xs font-medium bg-red-50 text-[#850707] border border-red-200 shadow-2xs"
                >
                  <span className="w-2 h-2 rounded-full bg-[#850707]" />
                  Cancelled
                </motion.span>
              ) : tx.status === "failed" ? (
                <motion.span
                  title="Failed"
                  key="failed"
                  initial={{ opacity: 0, scale: 0.95 }}
                  animate={{ opacity: 1, scale: 1 }}
                  exit={{ opacity: 0, scale: 0.95 }}
                  transition={{ duration: 0.2 }}
                  className="status-light inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-xs font-medium bg-red-50 text-[#850707] border border-red-200 shadow-2xs"
                >
                  <span className="w-2 h-2 rounded-full bg-[#850707]" />
                  Failed
                </motion.span>
              ) : tx.status === "completed" ? (
                <motion.span
                  title="Completed"
                  key="completed"
                  initial={{ opacity: 0, scale: 0.95 }}
                  animate={{ opacity: 1, scale: 1 }}
                  exit={{ opacity: 0, scale: 0.95 }}
                  transition={{ duration: 0.2 }}
                  className="status-light inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-xs font-medium bg-emerald-50 text-[#019b3e] border border-emerald-200 shadow-2xs"
                >
                  <span className="w-2 h-2 rounded-full bg-[#019b3e]" />
                  Completed
                </motion.span>
              ) : tx.status === "awaiting_payment" ? (
                <motion.span
                  title="Awaiting Payment"
                  key="awaiting_payment"
                  initial={{ opacity: 0, scale: 0.95 }}
                  animate={{ opacity: 1, scale: 1 }}
                  exit={{ opacity: 0, scale: 0.95 }}
                  transition={{ duration: 0.2 }}
                  className="status-light inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-xs font-semibold bg-orange-50 text-[#ff7013] border border-orange-200 shadow-2xs"
                >
                  <span className="w-2 h-2 rounded-full bg-[#ff7013]" />
                  Awaiting Payment
                </motion.span>
              ) : (
                <motion.span
                  title="Pending"
                  key="pending"
                  initial={{ opacity: 0, scale: 0.95 }}
                  animate={{ opacity: 1, scale: 1 }}
                  exit={{ opacity: 0, scale: 0.95 }}
                  transition={{ duration: 0.2 }}
                  className="status-light inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-xs font-medium bg-amber-50 text-[#a79032] border border-amber-200 shadow-2xs"
                >
                  <span className="w-2 h-2 rounded-full bg-[#a79032]" />
                  Pending
                </motion.span>
              )}
            </AnimatePresence>
          </div>
        )}
      </TableCell>
      <TableCell className="text-center py-4 px-8 sm:px-10">
        <div className="relative inline-flex items-center justify-center">
          {scheduled ? (
            <Button
              size="sm"
              variant="outline"
              className="h-7 w-[88px] px-0 text-xs font-semibold rounded-full border-[#b10909] text-[#b10909] hover:bg-red-50 hover:text-[#b10909] transition-all active:scale-95"
              data-testid={`button-cancel-${tx.id}`}
            >
              Cancel
            </Button>
          ) : !isTerminal && !canCancel ? (
            <span className="inline-flex h-7 w-[88px] items-center justify-center text-gray-300 text-sm">—</span>
          ) : isTerminal ? (
            <Button
              size="sm"
              className="bg-[#2e5bff] hover:bg-blue-700 text-white h-7 w-[88px] px-0 text-xs font-semibold rounded-full shadow-2xs transition-all active:scale-95"
              data-testid={`button-resend-${tx.id}`}
            >
              Resend
            </Button>
          ) : (
            <AnimatePresence>
              {canCancel && (
                <motion.div
                  key={`cancel-btn-${tx.id}`}
                  initial={{ opacity: 0, scale: 0.9 }}
                  animate={{ opacity: 1, scale: 1 }}
                  exit={{ opacity: 0, scale: 0.9 }}
                  transition={{ duration: 0.15 }}
                >
                  <Button
                    size="sm"
                    variant="outline"
                    className={cn(
                      "h-7 w-[88px] px-0 text-xs font-semibold rounded-full",
                      "text-[#b10909] border border-[#b10909] bg-white",
                      "hover:bg-red-50 hover:border-red-700 hover:text-red-700",
                      "active:bg-red-100 active:border-red-800",
                      "focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-red-400",
                      "transition-colors duration-150"
                    )}
                    aria-label={`Cancel transaction ${tx.id}`}
                    data-testid={`button-cancel-${tx.id}`}
                    onClick={() => onCancel(tx)}
                  >
                    Cancel
                  </Button>
                </motion.div>
              )}
            </AnimatePresence>
          )}
          {tx.receipt && (
            <div className="absolute left-full ml-1.5 flex items-center">
              <DropdownMenu>
                <DropdownMenuTrigger asChild>
                  <Button
                    variant="ghost"
                    size="sm"
                    className="h-8 w-8 p-0 rounded-full text-slate-500 hover:bg-slate-100 hover:text-slate-900 data-[state=open]:bg-slate-100 data-[state=open]:text-slate-900 transition-colors cursor-pointer"
                    aria-label={`More actions for ${tx.id}`}
                    data-testid={`button-actions-more-${tx.id}`}
                  >
                    <MoreVertical className="w-4 h-4" />
                  </Button>
                </DropdownMenuTrigger>
                <DropdownMenuContent align="end" className="w-48 rounded-xl p-1.5 shadow-lg border-slate-200/90">
                  <DropdownMenuItem
                    data-testid={`button-receipt-${tx.id}`}
                    onClick={() => onReceipt(tx)}
                    className="flex items-center gap-2.5 rounded-lg px-2.5 py-2 text-xs font-medium text-slate-700 cursor-pointer"
                  >
                    <Receipt className="w-4 h-4 text-slate-500" />
                    <span>View receipt</span>
                  </DropdownMenuItem>
                </DropdownMenuContent>
              </DropdownMenu>
            </div>
          )}
        </div>
      </TableCell>
    </TableRow>
  );
}

interface UnifiedRowProps {
  row: UnifiedTransactionRow;
  onView: (href: string) => void;
  onRequestDetails: (req: MoneyRequestView) => void;
  onRequestMapSender?: (req: MoneyRequestView) => void;
  onRequestResend: (req: MoneyRequestView) => void;
  onRequestCopyLink: (req: MoneyRequestView) => void;
  onRequestCancel: (req: MoneyRequestView) => void;
  onInvoiceResend: (invoice: InvoiceListItem) => void;
  onInvoiceCancel: (invoice: InvoiceListItem) => void;
  resendingInvoiceId: string | null;
}

function UnifiedRow({
  row,
  onView,
  onRequestDetails,
  onRequestMapSender,
  onRequestResend,
  onRequestCopyLink,
  onRequestCancel,
  onInvoiceResend,
  onInvoiceCancel,
  resendingInvoiceId,
}: UnifiedRowProps) {
  const req = row.moneyRequest;
  const invoice = row.invoice;

  return (
    <TableRow
      data-testid={`row-${row.type}-${row.ref}`}
      className="hover:bg-slate-50/80 transition-colors duration-150 group border-b border-slate-100 last:border-b-0"
    >
      <TableCell className="text-[13px] font-medium text-slate-700 py-4 pl-4 sm:pl-6">
        <div className="flex items-center gap-2.5">
          <span className="w-5 h-5 rounded-full border border-blue-500 text-blue-600 flex items-center justify-center shrink-0">
            <ArrowDownLeft className="w-3 h-3" aria-hidden />
          </span>
          <OrderNoCell orderNo={row.ref} />
        </div>
        <div className="text-xs font-bold text-gray-900 mt-0.5 sm:hidden pl-7 tabular-nums">
          {formatDashboardAmount(row.amountLabel)}
        </div>
      </TableCell>
      <TableCell className="text-slate-500 text-[13px] hidden sm:table-cell py-4">
        <DateCellWithGmtTooltip dateLabel={row.dateLabel} timestampMs={row.dateSort} />
      </TableCell>
      <TableCell className="text-[13px] font-medium text-slate-700 py-4">
        <div>{row.name}</div>
      </TableCell>
      <TableCell className="text-slate-500 text-[13px] hidden md:table-cell py-4">
        <span>{row.service}</span>
      </TableCell>
      <TableCell className="text-slate-600 text-[13px] font-normal py-4 hidden sm:table-cell">
        <span className="tabular-nums whitespace-nowrap">{formatDashboardAmount(row.amountLabel)}</span>
      </TableCell>
      <TableCell className="text-center py-4">
        <div className="flex items-center justify-center gap-2">
          <span
            title={row.statusLabel}
            className={cn(
              "status-light inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-xs font-medium border shadow-2xs",
              row.statusClass
            )}
          >
            <span className={cn("w-1.5 h-1.5 rounded-full", row.dotClass)} />
            {row.statusLabel}
          </span>
        </div>
      </TableCell>
      <TableCell className="text-center py-4 px-8 sm:px-10">
        <div className="relative inline-flex items-center justify-center">
          {req?.status === "awaiting_sender_mapping" && onRequestMapSender ? (
            <Button
              size="sm"
              className="bg-amber-600 hover:bg-amber-700 text-white h-8 px-3 text-xs font-medium rounded-full shadow-2xs transition-all active:scale-95 whitespace-nowrap"
              data-testid={`button-map-sender-${row.ref}`}
              onClick={() => onRequestMapSender(req)}
            >
              Map Sender
            </Button>
          ) : (
            <Button
              size="sm"
              className="bg-blue-600 hover:bg-blue-700 text-white h-8 w-[88px] px-0 text-xs font-medium rounded-full shadow-2xs transition-all active:scale-95"
              data-testid={`button-view-${row.ref}`}
              onClick={() => (req ? onRequestDetails(req) : onView(row.viewHref))}
            >
              View
            </Button>
          )}
          {((req && (moneyRequestAwaiting(req.status) || moneyRequestLinkShareable(req.status))) ||
            (invoice && (invoiceActionable(invoice.status) || invoice.status === "expired"))) && (
            <div className="absolute left-full ml-1.5 flex items-center">
              <DropdownMenu>
                <DropdownMenuTrigger asChild>
                  <Button
                    variant="ghost"
                    size="sm"
                    className="h-8 w-8 p-0 rounded-full text-slate-500 hover:bg-slate-100 hover:text-slate-900 data-[state=open]:bg-slate-100 data-[state=open]:text-slate-900 transition-colors cursor-pointer"
                    aria-label={`More actions for ${row.ref}`}
                    data-testid={`button-actions-more-${row.ref}`}
                  >
                    <MoreVertical className="w-4 h-4" />
                  </Button>
                </DropdownMenuTrigger>
                <DropdownMenuContent align="end" className="w-48 rounded-xl p-1.5 shadow-lg border-slate-200/90">
                  {req && moneyRequestAwaiting(req.status) && (
                    <DropdownMenuItem
                      data-testid={`button-resend-${row.ref}`}
                      onClick={() => onRequestResend(req)}
                      className="flex items-center gap-2.5 rounded-lg px-2.5 py-2 text-xs font-medium text-slate-700 cursor-pointer"
                    >
                      <Mail className="w-4 h-4 text-slate-500" />
                      <span>Resend email</span>
                    </DropdownMenuItem>
                  )}
                  {req && moneyRequestLinkShareable(req.status) && (
                    <DropdownMenuItem
                      data-testid={`button-copy-link-${row.ref}`}
                      onClick={() => onRequestCopyLink(req)}
                      className="flex items-center gap-2.5 rounded-lg px-2.5 py-2 text-xs font-medium text-slate-700 cursor-pointer"
                    >
                      <Copy className="w-4 h-4 text-slate-500" />
                      <span>Copy payment link</span>
                    </DropdownMenuItem>
                  )}
                  {req && moneyRequestAwaiting(req.status) && (
                    <>
                      <DropdownMenuSeparator className="my-1" />
                      <DropdownMenuItem
                        data-testid={`button-cancel-${row.ref}`}
                        onClick={() => onRequestCancel(req)}
                        className="flex items-center gap-2.5 rounded-lg px-2.5 py-2 text-xs font-medium text-red-600 focus:bg-red-50 focus:text-red-700 cursor-pointer"
                      >
                        <XCircle className="w-4 h-4 text-red-600" />
                        <span>Cancel request</span>
                      </DropdownMenuItem>
                    </>
                  )}
                  {invoice && invoiceActionable(invoice.status) && (
                    <DropdownMenuItem
                      disabled={resendingInvoiceId === invoice.id}
                      data-testid={`button-resend-${row.ref}`}
                      onClick={() => onInvoiceResend(invoice)}
                      className="flex items-center gap-2.5 rounded-lg px-2.5 py-2 text-xs font-medium text-slate-700 cursor-pointer"
                    >
                      <Mail className="w-4 h-4 text-slate-500" />
                      <span>Resend notification</span>
                    </DropdownMenuItem>
                  )}
                  {invoice && invoiceActionable(invoice.status) && (
                    <>
                      <DropdownMenuSeparator className="my-1" />
                      <DropdownMenuItem
                        data-testid={`button-cancel-${row.ref}`}
                        onClick={() => onInvoiceCancel(invoice)}
                        className="flex items-center gap-2.5 rounded-lg px-2.5 py-2 text-xs font-medium text-red-600 focus:bg-red-50 focus:text-red-700 cursor-pointer"
                      >
                        <XCircle className="w-4 h-4 text-red-600" />
                        <span>Cancel invoice</span>
                      </DropdownMenuItem>
                    </>
                  )}
                  {invoice?.status === "expired" && (
                    <DropdownMenuItem
                      data-testid={`button-create-new-${row.ref}`}
                      onClick={() => onView("/send-invoice")}
                      className="flex items-center gap-2.5 rounded-lg px-2.5 py-2 text-xs font-medium text-blue-600 focus:bg-blue-50 focus:text-blue-700 cursor-pointer"
                    >
                      <FilePlus2 className="w-4 h-4 text-blue-600" />
                      <span>Create New Invoice</span>
                    </DropdownMenuItem>
                  )}
                </DropdownMenuContent>
              </DropdownMenu>
            </div>
          )}
        </div>
      </TableCell>
    </TableRow>
  );
}

function MobileSendMoneyCard({
  tx,
  scheduled,
  onCancel,
  onReceipt,
}: {
  tx: SendMoneyTx;
  scheduled?: boolean;
  onCancel: (tx: SendMoneyTx) => void;
  onReceipt: (tx: SendMoneyTx) => void;
}) {
  const TERMINAL_STATUSES = ["completed", "failed", "cancelled"] as const;
  const isTerminal = (TERMINAL_STATUSES as readonly string[]).includes(tx.status);
  const canCancel = tx.status === "awaiting_payment";

  return (
    <div
      data-testid={scheduled ? `row-scheduled-${tx.id}` : `row-transaction-${tx.id}`}
      className={cn(
        "p-4 rounded-2xl bg-white transition-all my-2 border border-slate-200/80 shadow-2xs hover:shadow-xs space-y-3",
        tx.status === "awaiting_payment" && "border-l-4 border-l-amber-400 bg-amber-50/10"
      )}
    >
      <div className="flex items-start justify-between gap-3">
        <div className="flex items-center gap-3 min-w-0 flex-1">
          <div className="w-10 h-10 rounded-full bg-blue-100/80 text-blue-700 font-bold text-xs flex items-center justify-center shrink-0 shadow-2xs">
            {tx.recipient.slice(0, 2).toUpperCase()}
          </div>
          <div className="min-w-0 flex-1">
            <div className="font-bold text-slate-900 text-sm truncate">{tx.recipient}</div>
            <div className="mt-0.5 flex items-center gap-1.5 text-xs text-slate-500 flex-wrap">
              <span className="inline-flex items-center gap-1 font-medium text-slate-600">
                <span className={cn("w-1.5 h-1.5 rounded-full", TYPE_BADGES.send_money.dot)} />
                {TYPE_BADGES.send_money.label}
              </span>
              <span className="text-slate-300">•</span>
              <span className="font-mono text-[11px] text-blue-600 font-semibold">{tx.id}</span>
              {tx.date && (
                <>
                  <span className="text-slate-300">•</span>
                  <span className="text-[11px] text-slate-400">{tx.date}</span>
                </>
              )}
            </div>
          </div>
        </div>

        <div className="text-right shrink-0 flex flex-col items-end gap-1">
          <span className="font-bold text-base text-slate-900 tracking-tight whitespace-nowrap tabular-nums">
            {formatDashboardAmount(tx.amount)}
          </span>
          {scheduled ? (
            <span title="Scheduled" className="status-light inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[11px] font-medium bg-amber-50 text-[#a79032] border border-amber-200">
              <span className="w-1.5 h-1.5 rounded-full bg-[#a79032] animate-pulse" />
              Scheduled
            </span>
          ) : tx.status === "cancelled" ? (
            <span title="Cancelled" className="status-light inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[11px] font-medium bg-red-50 text-[#850707] border border-red-200">
              <span className="w-1.5 h-1.5 rounded-full bg-[#850707]" />
              Cancelled
            </span>
          ) : tx.status === "failed" ? (
            <span title="Failed" className="status-light inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[11px] font-medium bg-red-50 text-[#850707] border border-red-200">
              <span className="w-1.5 h-1.5 rounded-full bg-[#850707]" />
              Failed
            </span>
          ) : tx.status === "completed" ? (
            <span title="Completed" className="status-light inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[11px] font-medium bg-emerald-50 text-[#019b3e] border border-emerald-200">
              <span className="w-1.5 h-1.5 rounded-full bg-[#019b3e]" />
              Completed
            </span>
          ) : tx.status === "awaiting_payment" ? (
            <span title="Awaiting Payment" className="status-light inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[11px] font-semibold bg-orange-50 text-[#ff7013] border border-orange-200">
              <span className="w-1.5 h-1.5 rounded-full bg-[#ff7013]" />
              Awaiting Payment
            </span>
          ) : (
            <span title="Pending" className="status-light inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[11px] font-medium bg-amber-50 text-[#a79032] border border-amber-200">
              <span className="w-1.5 h-1.5 rounded-full bg-[#a79032]" />
              Pending
            </span>
          )}
        </div>
      </div>

      {(scheduled || isTerminal || canCancel || tx.receipt) && (
        <div className="pt-2.5 border-t border-slate-100 flex items-center gap-2 justify-end">
          {scheduled ? (
            <Button
              size="sm"
              variant="outline"
              className="h-8 px-4 text-xs font-semibold rounded-full border-[#b10909] text-[#b10909] hover:bg-red-50 hover:text-[#b10909] active:scale-95 transition-all w-full"
              data-testid={`button-cancel-${tx.id}`}
            >
              Cancel
            </Button>
          ) : (
            <>
              {tx.receipt && (
                <Button
                  size="sm"
                  variant="outline"
                  className="h-8 flex-1 text-xs font-medium rounded-full border-slate-200 text-slate-700 hover:bg-slate-50 active:scale-95"
                  data-testid={`button-receipt-${tx.id}`}
                  onClick={() => onReceipt(tx)}
                >
                  <Receipt className="w-3.5 h-3.5 mr-1" />
                  Receipt
                </Button>
              )}
              {isTerminal && (
                <Button
                  size="sm"
                  className="bg-[#2e5bff] hover:bg-blue-700 text-white h-8 flex-1 text-xs font-semibold rounded-full shadow-2xs transition-all active:scale-95"
                  data-testid={`button-resend-${tx.id}`}
                >
                  Resend
                </Button>
              )}
              {canCancel && (
                <Button
                  size="sm"
                  variant="outline"
                  className="h-8 flex-1 text-xs font-semibold rounded-full text-[#b10909] border border-[#b10909] bg-white hover:bg-red-50 hover:border-red-700 hover:text-red-700 active:scale-95 transition-all"
                  data-testid={`button-cancel-${tx.id}`}
                  onClick={() => onCancel(tx)}
                >
                  Cancel
                </Button>
              )}
            </>
          )}
        </div>
      )}
    </div>
  );
}

function MobileUnifiedCard({
  row,
  onView,
  onRequestDetails,
  onRequestMapSender,
  onRequestResend,
  onRequestCopyLink,
  onRequestCancel,
  onInvoiceResend,
  onInvoiceCancel,
  resendingInvoiceId,
}: UnifiedRowProps) {
  const badge = TYPE_BADGES[row.type];
  const req = row.moneyRequest;
  const invoice = row.invoice;

  return (
    <div
      data-testid={`row-${row.type}-${row.ref}`}
      className="p-4 rounded-2xl bg-white transition-all my-2 border border-slate-200/80 shadow-2xs hover:shadow-xs space-y-3"
    >
      <div className="flex items-start justify-between gap-3">
        <div className="flex items-center gap-3 min-w-0 flex-1">
          <div className="w-10 h-10 rounded-full bg-teal/10 text-teal font-bold text-xs flex items-center justify-center shrink-0 shadow-2xs">
            {row.name.slice(0, 2).toUpperCase()}
          </div>
          <div className="min-w-0 flex-1">
            <div className="font-bold text-slate-900 text-sm truncate">{row.name}</div>
            {row.email ? <div className="text-xs text-slate-400 truncate">{row.email}</div> : null}
            <div className="mt-0.5 flex items-center gap-1.5 text-xs text-slate-500 flex-wrap">
              <span className="inline-flex items-center gap-1 font-medium text-slate-600">
                <span className={cn("w-1.5 h-1.5 rounded-full", badge.dot)} />
                {badge.label}
              </span>
              <span className="text-slate-300">•</span>
              <span className="font-mono text-[11px] text-blue-600 font-semibold">{row.ref}</span>
              {row.dateLabel && (
                <>
                  <span className="text-slate-300">•</span>
                  <span className="text-[11px] text-slate-400">{row.dateLabel}</span>
                </>
              )}
            </div>
          </div>
        </div>

        <div className="text-right shrink-0 flex flex-col items-end gap-1">
          <span className="font-bold text-base text-slate-900 tracking-tight whitespace-nowrap tabular-nums">
            {formatDashboardAmount(row.amountLabel)}
          </span>
          <span
            title={row.statusLabel}
            className={cn(
              "status-light inline-flex items-center gap-1.5 px-2 py-0.5 rounded-full text-[11px] font-medium border shadow-2xs",
              row.statusClass
            )}
          >
            <span className={cn("w-1.5 h-1.5 rounded-full", row.dotClass)} />
            {row.statusLabel}
          </span>
        </div>
      </div>

      <div className="pt-2.5 border-t border-slate-100 flex items-center gap-2 flex-wrap justify-end">
        <Button
          size="sm"
          className="bg-blue-600 hover:bg-blue-700 text-white h-8 px-4 text-xs font-medium rounded-full shadow-2xs transition-all active:scale-95"
          data-testid={`button-view-${row.ref}`}
          onClick={() => (req ? onRequestDetails(req) : onView(row.viewHref))}
        >
          View
        </Button>

        {req && moneyRequestAwaiting(req.status) && (
          <Button
            size="sm"
            variant="outline"
            className="h-8 px-3 text-xs font-medium rounded-full text-slate-700 hover:bg-slate-50 border-slate-200 active:scale-95"
            data-testid={`button-resend-${row.ref}`}
            onClick={() => onRequestResend(req)}
          >
            <Mail className="w-3.5 h-3.5 mr-1" />
            Resend
          </Button>
        )}

        {req && moneyRequestLinkShareable(req.status) && (
          <Button
            size="sm"
            variant="outline"
            className="h-8 px-3 text-xs font-medium rounded-full text-blue-600 hover:bg-blue-50 border-blue-200 active:scale-95"
            data-testid={`button-copy-link-${row.ref}`}
            onClick={() => onRequestCopyLink(req)}
          >
            <Copy className="w-3.5 h-3.5 mr-1" />
            Copy Link
          </Button>
        )}

        {req && moneyRequestAwaiting(req.status) && (
          <Button
            size="sm"
            variant="outline"
            className="h-8 px-3 text-xs font-medium rounded-full text-red-600 hover:bg-red-50 border-red-200 active:scale-95"
            data-testid={`button-cancel-${row.ref}`}
            onClick={() => onRequestCancel(req)}
          >
            <XCircle className="w-3.5 h-3.5 mr-1" />
            Cancel
          </Button>
        )}

        {invoice && invoiceActionable(invoice.status) && (
          <Button
            size="sm"
            variant="outline"
            className="h-8 px-3 text-xs font-medium rounded-full text-slate-700 hover:bg-slate-50 border-slate-200 active:scale-95"
            data-testid={`button-resend-${row.ref}`}
            disabled={resendingInvoiceId === invoice.id}
            onClick={() => onInvoiceResend(invoice)}
          >
            <Mail className="w-3.5 h-3.5 mr-1" />
            Resend
          </Button>
        )}

        {invoice && invoiceActionable(invoice.status) && (
          <Button
            size="sm"
            variant="outline"
            className="h-8 px-3 text-xs font-medium rounded-full text-red-600 hover:bg-red-50 border-red-200 active:scale-95"
            data-testid={`button-cancel-${row.ref}`}
            onClick={() => onInvoiceCancel(invoice)}
          >
            <XCircle className="w-3.5 h-3.5 mr-1" />
            Cancel
          </Button>
        )}

        {invoice?.status === "expired" && (
          <Button
            variant="outline"
            size="sm"
            className="h-8 px-3 text-xs font-medium rounded-full border-gray-200 hover:border-blue-300 hover:text-blue-600 active:scale-95"
            data-testid={`button-create-new-${row.ref}`}
            onClick={() => onView("/send-invoice")}
          >
            <FilePlus2 className="w-3.5 h-3.5 mr-1.5" />
            Create New Invoice
          </Button>
        )}
      </div>
    </div>
  );
}

export default function Transactions() {
  const [, setLocation] = useLocation();
  const searchParams = useSearch();
  const { toast } = useToast();
  const isMobile = useIsMobile();
  const { user, isLoading: isAuthLoading } = useAuth();
  const isDemoUser = !isAuthLoading && (!user || user.id === "user_123");

  const [typeFilter, setTypeFilter] = useState<TypeFilter>("all");
  const [search, setSearch] = useState("");
  const [page, setPage] = useState(1);

  const [cancelTarget, setCancelTarget] = useState<TransactionDetails | null>(null);
  const [requestDetails, setRequestDetails] = useState<MoneyRequestView | null>(null);
  const [requestToMap, setRequestToMap] = useState<MoneyRequestView | null>(null);
  const [receiptTx, setReceiptTx] = useState<SendMoneyTx | null>(null);
  const [requestToCancel, setRequestToCancel] = useState<MoneyRequestView | null>(null);
  const [invoiceToCancel, setInvoiceToCancel] = useState<InvoiceListItem | null>(null);
  const [resendingInvoiceId, setResendingInvoiceId] = useState<string | null>(null);

  const requestsQuery = useQuery({
    queryKey: ["/api/request-money/requests", user?.id ?? "demo"],
    queryFn: getRequests,
    enabled: !isAuthLoading,
    refetchOnMount: "always",
    refetchInterval: 5000,
  });
  const sendMoneyQuery = useQuery({
    queryKey: ["/api/send-money/transactions", user?.id ?? "demo"],
    queryFn: getSendMoneyTransactions,
    enabled: !isAuthLoading,
    refetchOnMount: "always",
    refetchInterval: 5000,
  });
  const invoicesQuery = useQuery({
    queryKey: ["/api/invoices", "transactions", user?.id ?? "demo"],
    queryFn: async () => {
      const res = await apiRequest("GET", invoiceListUrl({}));
      return ((await res.json()) as InvoiceListResponse).data;
    },
    enabled: !isAuthLoading,
    refetchOnMount: "always",
    refetchInterval: 5000,
  });
  const campaignsQuery = useQuery({
    queryKey: ["/api/group-pay/campaigns", user?.id ?? "demo"],
    queryFn: fetchCampaigns,
    enabled: !isAuthLoading,
    refetchOnMount: "always",
    refetchInterval: 5000,
  });

  const mergedRows = useMemo<MergedRow[]>(() => {
    const sendRows: MergedRow[] = [
      ...(sendMoneyQuery.data ?? []).map((view) => {
        const tx = toSendMoneyRow(view);
        return {
          kind: "send_money" as const,
          scheduled: false,
          dateSort: sendMoneyDateSort(view, tx.date),
          tx,
        };
      }),
      ...(isDemoUser
        ? scheduledTransactions.map((tx) => ({
            kind: "send_money" as const,
            scheduled: true,
            dateSort: Date.parse(`${tx.date} 00:00:00 GMT`) || 0,
            tx,
          }))
        : []),
    ];
    const moneyInRows: MergedRow[] = [
      ...(requestsQuery.data ?? []).map(fromMoneyRequest),
      ...(invoicesQuery.data ?? []).map(fromInvoice),
      ...(campaignsQuery.data ?? []).map(fromCampaign),
    ].map((row) => ({ kind: row.type, dateSort: row.dateSort, row }));
    return [...sendRows, ...moneyInRows].sort((a, b) => {
      if (b.dateSort !== a.dateSort) return b.dateSort - a.dateSort;
      if (a.kind === "send_money" && b.kind === "send_money") {
        return b.tx.id.localeCompare(a.tx.id);
      }
      return 0;
    });
  }, [sendMoneyQuery.data, requestsQuery.data, invoicesQuery.data, campaignsQuery.data, isDemoUser]);

  const searchLower = search.trim().toLowerCase();
  const searchedRows = useMemo(() => {
    if (!searchLower) return mergedRows;
    return mergedRows.filter((row) => {
      const fields =
        row.kind === "send_money"
          ? [row.tx.id, row.tx.recipient, row.tx.service, row.tx.amount]
          : [row.row.ref, row.row.name, row.row.email ?? "", row.row.service, row.row.amountLabel];
      return fields.some((value) => value.toLowerCase().includes(searchLower));
    });
  }, [mergedRows, searchLower]);

  const typeCounts = useMemo(() => {
    const counts: Record<TypeFilter, number> = { all: searchedRows.length, send_money: 0, receive_money: 0, invoice: 0, campaign: 0 };
    for (const row of searchedRows) counts[row.kind] += 1;
    return counts;
  }, [searchedRows]);

  const visibleRows = typeFilter === "all" ? searchedRows : searchedRows.filter((row) => row.kind === typeFilter);
  const totalPages = Math.max(1, Math.ceil(visibleRows.length / TRANSACTIONS_PAGE_SIZE));
  const safePage = Math.min(page, totalPages);
  const pageRows = visibleRows.slice((safePage - 1) * TRANSACTIONS_PAGE_SIZE, safePage * TRANSACTIONS_PAGE_SIZE);
  const anyQueryLoading = requestsQuery.isLoading || invoicesQuery.isLoading || campaignsQuery.isLoading || sendMoneyQuery.isLoading;

  useEffect(() => {
    const type = new URLSearchParams(searchParams).get("type");
    if (!TYPE_FILTERS.some((filter) => filter.value === type)) return;
    setTypeFilter(type as TypeFilter);
    setPage(1);
  }, [searchParams]);

  const handleCancelClick = (tx: SendMoneyTx): void => {
    setCancelTarget({
      id: tx.id,
      recipient: tx.recipient,
      amount: tx.amount,
      service: tx.service,
    });
  };

  const handleCancelConfirm = async (transactionId: string): Promise<void> => {
    try {
      await cancelSendMoneyTransaction(transactionId);
    } catch {
      // Non-blocking
    }
    setCancelTarget(null);
    void queryClient.invalidateQueries({ queryKey: ["/api/send-money/transactions"] });
    void queryClient.invalidateQueries({ queryKey: ["/api/notifications/unread-count"] });
    void queryClient.invalidateQueries({ queryKey: ["/api/notifications"] });
    toast({
      title: "Transaction cancelled",
      description: `Ref ${transactionId} has been cancelled successfully. A confirmation has been sent to your registered email address.`,
      duration: 6000,
    });
  };

  const handleCancelModalClose = (): void => {
    setCancelTarget(null);
  };

  const runRequestAction = async (action: string, fn: () => Promise<unknown>, successMessage: string) => {
    try {
      await fn();
      toast({ title: successMessage });
      void queryClient.invalidateQueries({ queryKey: ["/api/request-money/requests"] });
    } catch (err) {
      toast({
        title: `${action} failed`,
        description: err instanceof Error ? err.message : "Please try again.",
        variant: "destructive",
      });
    }
  };

  const handleResendRequestEmail = (req: MoneyRequestView): void => {
    void runRequestAction("Resend", () => resendEmail(req.id), "Email resent.");
  };

  const handleCopyRequestLink = (req: MoneyRequestView): void => {
    navigator.clipboard.writeText(req.checkoutUrl).then(
      () => toast({ title: "Link Copied!", description: "Payment link copied to clipboard — share it whenever you want." }),
      () => toast({ title: "Copy Failed", description: "Could not copy the link. Please try again.", variant: "destructive" })
    );
  };

  const handleRequestCancel = (req: MoneyRequestView): void => {
    setRequestDetails(null);
    setRequestToCancel(req);
  };

  const handleCancelRequestConfirm = async (req: MoneyRequestView): Promise<void> => {
    setRequestToCancel(null);
    await runRequestAction("Cancel", () => cancelRequest(req.id), "Money request cancelled successfully.");
  };

  const handleInvoiceResend = async (invoice: InvoiceListItem): Promise<void> => {
    setResendingInvoiceId(invoice.id);
    try {
      await resendInvoiceNotificationRequest(invoice.id);
      toast({
        title: "Notification resent",
        description: `The invoice email was resent to ${invoice.clientEmail} using the same payment link.`,
      });
      void queryClient.invalidateQueries({ queryKey: ["/api/invoices"] });
    } catch (err) {
      toast({
        title: "Resend failed",
        description: err instanceof Error ? err.message : "Please try again.",
        variant: "destructive",
      });
    } finally {
      setResendingInvoiceId(null);
    }
  };

  return (
    <DashboardLayout>
      <CancelTransactionModal
        open={cancelTarget !== null}
        transaction={cancelTarget}
        onConfirm={handleCancelConfirm}
        onCancel={handleCancelModalClose}
      />
      <SendMoneyReceiptDialog
        transaction={receiptTx?.receipt ?? null}
        open={receiptTx !== null}
        onOpenChange={(open) => { if (!open) setReceiptTx(null); }}
      />
      <MoneyRequestDetailsDialog
        request={requestDetails}
        open={requestDetails !== null}
        onOpenChange={(open) => { if (!open) setRequestDetails(null); }}
        onResendEmail={handleResendRequestEmail}
        onCopyPaymentLink={handleCopyRequestLink}
        onCancelRequest={handleRequestCancel}
      />
      <MapSenderModal
        request={requestToMap}
        open={requestToMap !== null}
        onOpenChange={(open) => { if (!open) setRequestToMap(null); }}
      />
      <CancelMoneyRequestDialog
        request={requestToCancel}
        open={requestToCancel !== null}
        onOpenChange={(open) => { if (!open) setRequestToCancel(null); }}
        onConfirm={handleCancelRequestConfirm}
      />
      <CancelInvoiceDialog
        invoice={invoiceToCancel}
        open={invoiceToCancel !== null}
        onOpenChange={(open) => { if (!open) setInvoiceToCancel(null); }}
      />

      <div className="space-y-5 md:space-y-6">
        <motion.div
          initial={{ opacity: 0, y: 15 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.25 }}
          data-testid="section-transactions-page"
        >
          <Card className="@container rounded-2xl border border-[#efefee] bg-white shadow-[-2px_4px_16px_0px_rgba(0,0,0,0.04)] overflow-hidden">
            <CardContent className="p-0">
              <div>
                {/* Header with Title and Search Bar */}
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 px-5 md:px-6 pt-5 pb-3">
                  <h1 className="font-display font-bold text-base md:text-lg text-[#605e5c] tracking-tight">
                    Transactions
                  </h1>
                  <div className="relative w-full sm:w-80">
                    <Search className="absolute left-3.5 top-1/2 -translate-y-1/2 w-4 h-4 text-slate-400 pointer-events-none" />
                    <Input
                      value={search}
                      onChange={(e) => {
                        setSearch(e.target.value);
                        setPage(1);
                      }}
                      placeholder="Search by ref, name, email or service…"
                      className="pl-9 pr-8 h-9 text-xs sm:text-sm rounded-full border-slate-200 bg-slate-50/60 focus:bg-white transition-all"
                      data-testid="input-search-transactions"
                    />
                    {search && (
                      <button
                        type="button"
                        onClick={() => {
                          setSearch("");
                          setPage(1);
                        }}
                        aria-label="Clear search"
                        className="absolute right-2.5 top-1/2 -translate-y-1/2 p-0.5 rounded-full text-slate-400 hover:text-slate-600 hover:bg-slate-200/60 transition-colors cursor-pointer"
                      >
                        <X className="w-3.5 h-3.5" />
                      </button>
                    )}
                  </div>
                </div>

                {/* Filter Chips */}
                <div className="flex items-center gap-2 px-4 sm:px-6 py-2.5 border-b border-slate-100 overflow-x-auto no-scrollbar scroll-smooth">
                  {TYPE_FILTERS.map((filter) => (
                    <button
                      key={filter.value}
                      type="button"
                      onClick={() => {
                        setTypeFilter(filter.value);
                        setPage(1);
                      }}
                      data-testid={`chip-type-${filter.value.replace(/_/g, "-")}`}
                      className={cn(
                        "inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-medium border transition-all active:scale-95 shrink-0 whitespace-nowrap cursor-pointer",
                        typeFilter === filter.value
                          ? "bg-blue-600 text-white border-blue-600 shadow-2xs"
                          : "bg-white text-slate-600 border-slate-200 hover:border-blue-300 hover:text-blue-600"
                      )}
                    >
                      {filter.label}
                      <span
                        className={cn(
                          "rounded-full px-1.5 py-px text-[10px] font-semibold",
                          typeFilter === filter.value
                            ? "bg-white/20 text-white"
                            : "bg-slate-100 text-slate-500"
                        )}
                      >
                        {typeCounts[filter.value]}
                      </span>
                    </button>
                  ))}
                </div>

                {/* Transactions Table */}
                <div className="overflow-x-auto" data-testid="table-transactions">
                  {isMobile ? (
                    <div className="p-3 space-y-2">
                      {visibleRows.length === 0 && !anyQueryLoading ? (
                        <div
                          className="py-12 text-center text-sm text-slate-400"
                          data-testid="empty-transactions"
                        >
                          <div className="flex flex-col items-center justify-center gap-2">
                            <div className="w-10 h-10 rounded-full bg-slate-100 flex items-center justify-center text-slate-400 mb-1">
                              <Search className="w-5 h-5" />
                            </div>
                            <span className="font-medium text-slate-600">
                              No transactions match your search or filters.
                            </span>
                            {(search || typeFilter !== "all") && (
                              <Button
                                variant="outline"
                                size="sm"
                                className="h-8 text-xs mt-1 rounded-lg"
                                onClick={() => {
                                  setSearch("");
                                  setTypeFilter("all");
                                  setPage(1);
                                }}
                              >
                                Reset filters
                              </Button>
                            )}
                          </div>
                        </div>
                      ) : (
                        pageRows.map((row) =>
                          row.kind === "send_money" ? (
                            <MobileSendMoneyCard
                              key={row.tx.id}
                              tx={row.tx}
                              scheduled={row.scheduled}
                              onCancel={handleCancelClick}
                              onReceipt={setReceiptTx}
                            />
                          ) : (
                            <MobileUnifiedCard
                              key={row.row.key}
                              row={row.row}
                              onView={setLocation}
                              onRequestDetails={setRequestDetails}
                              onRequestMapSender={setRequestToMap}
                              onRequestResend={handleResendRequestEmail}
                              onRequestCopyLink={handleCopyRequestLink}
                              onRequestCancel={handleRequestCancel}
                              onInvoiceResend={handleInvoiceResend}
                              onInvoiceCancel={setInvoiceToCancel}
                              resendingInvoiceId={resendingInvoiceId}
                            />
                          )
                        )
                      )}
                      {anyQueryLoading && (
                        <div className="py-2 space-y-2">
                          <Skeleton className="h-20 w-full rounded-2xl" />
                          <Skeleton className="h-20 w-full rounded-2xl" />
                        </div>
                      )}
                    </div>
                  ) : (
                    <Table>
                      <TableHeader>
                        <TableRow className="hover:bg-transparent border-b border-slate-100">
                          <TableHead className="text-xs font-bold text-[#323130] whitespace-nowrap py-3.5 pl-4 sm:pl-6">
                            Order no
                          </TableHead>
                          <TableHead className="text-xs font-bold text-[#323130] hidden sm:table-cell py-3.5">
                            Date
                          </TableHead>
                          <TableHead className="text-xs font-bold text-[#323130] py-3.5">
                            Name
                          </TableHead>
                          <TableHead className="text-xs font-bold text-[#323130] hidden md:table-cell py-3.5">
                            Service
                          </TableHead>
                          <TableHead className="text-xs font-bold text-[#323130] py-3.5 hidden sm:table-cell">
                            Amount
                          </TableHead>
                          <TableHead className="text-xs font-bold text-[#323130] text-center py-3.5">
                            Status
                          </TableHead>
                          <TableHead className="text-xs font-bold text-[#323130] text-center py-3.5 px-8 sm:px-10">
                            Actions
                          </TableHead>
                        </TableRow>
                      </TableHeader>
                      <TableBody>
                        {visibleRows.length === 0 && !anyQueryLoading ? (
                          <TableRow>
                            <TableCell
                              colSpan={7}
                              className="py-14 text-center text-sm text-slate-400"
                              data-testid="empty-transactions"
                            >
                              <div className="flex flex-col items-center justify-center gap-2">
                                <div className="w-10 h-10 rounded-full bg-slate-100 flex items-center justify-center text-slate-400 mb-1">
                                  <Search className="w-5 h-5" />
                                </div>
                                <span className="font-medium text-slate-600">
                                  No transactions match your search or filters.
                                </span>
                                {(search || typeFilter !== "all") && (
                                  <Button
                                    variant="outline"
                                    size="sm"
                                    className="h-8 text-xs mt-1 rounded-lg"
                                    onClick={() => {
                                      setSearch("");
                                      setTypeFilter("all");
                                      setPage(1);
                                    }}
                                  >
                                    Reset filters
                                  </Button>
                                )}
                              </div>
                            </TableCell>
                          </TableRow>
                        ) : (
                          pageRows.map((row) =>
                            row.kind === "send_money" ? (
                              <SendMoneyRow
                                key={row.tx.id}
                                tx={row.tx}
                                dateSort={row.dateSort}
                                scheduled={row.scheduled}
                                onCancel={handleCancelClick}
                                onReceipt={setReceiptTx}
                              />
                            ) : (
                              <UnifiedRow
                                key={row.row.key}
                                row={row.row}
                                onView={setLocation}
                                onRequestDetails={setRequestDetails}
                                onRequestResend={handleResendRequestEmail}
                                onRequestCopyLink={handleCopyRequestLink}
                                onRequestCancel={handleRequestCancel}
                                onInvoiceResend={handleInvoiceResend}
                                onInvoiceCancel={setInvoiceToCancel}
                                resendingInvoiceId={resendingInvoiceId}
                              />
                            )
                          )
                        )}
                        {anyQueryLoading && (
                          <TableRow>
                            <TableCell colSpan={7} className="py-4">
                              <Skeleton className="h-9 w-full rounded-lg" />
                            </TableCell>
                          </TableRow>
                        )}
                      </TableBody>
                    </Table>
                  )}
                </div>

                {/* Pagination footer */}
                {visibleRows.length > 0 && (
                  <div
                    className="flex flex-col sm:flex-row items-center justify-between gap-2 px-5 md:px-6 py-3.5 border-t border-slate-100 bg-slate-50/30"
                    data-testid="transactions-pagination"
                  >
                    <p className="text-xs text-slate-500 font-medium">
                      Showing{" "}
                      {Math.min(
                        visibleRows.length,
                        (safePage - 1) * TRANSACTIONS_PAGE_SIZE + 1
                      )}
                      –
                      {Math.min(
                        safePage * TRANSACTIONS_PAGE_SIZE,
                        visibleRows.length
                      )}{" "}
                      of {visibleRows.length} transactions • Page {safePage} of{" "}
                      {totalPages}
                    </p>
                    <div className="flex gap-2">
                      <Button
                        variant="outline"
                        size="sm"
                        disabled={safePage <= 1}
                        onClick={() => setPage((p) => Math.max(1, p - 1))}
                        className="h-8 px-3 text-xs rounded-full border-slate-200 hover:bg-white active:scale-95"
                        data-testid="button-prev-page"
                      >
                        <ChevronLeft className="w-4 h-4 mr-1" />
                        Previous
                      </Button>
                      <Button
                        variant="outline"
                        size="sm"
                        disabled={safePage >= totalPages}
                        onClick={() =>
                          setPage((p) => Math.min(totalPages, p + 1))
                        }
                        className="h-8 px-3 text-xs rounded-full border-slate-200 hover:bg-white active:scale-95"
                        data-testid="button-next-page"
                      >
                        Next
                        <ChevronRight className="w-4 h-4 ml-1" />
                      </Button>
                    </div>
                  </div>
                )}
              </div>
            </CardContent>
          </Card>
        </motion.div>

        {/* Regulatory Footer Note matching Overview */}
        <footer className="pt-2 pb-4 text-[11px] leading-relaxed text-slate-400">
          Mito.money is a trademark owned by Funtech Global Communications Ltd.
          Devonshire House, Manor way, Borehamwood, Herts. WD6 1QQ, United
          Kingdom. A registered Payment institution in the UK with registration
          details FRN: 815146 MLR NO: 12803115
        </footer>
      </div>
    </DashboardLayout>
  );
}
