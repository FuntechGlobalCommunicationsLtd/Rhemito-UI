import { Badge } from "@/components/ui/badge";
import { cn } from "@/lib/utils";
import {
  STAGING_STATUS_LABELS,
  type StagingReceiveMoneyStatus,
} from "@shared/receiveMoneyStaging";

const STATUS_DOT: Record<StagingReceiveMoneyStatus, string> = {
  SENT: "bg-blue-500",
  EMAIL_CONFIRMED: "bg-amber-500",
  PAYER_DETAILS: "bg-amber-500",
  PAYMENT_PENDING: "bg-amber-500",
  PENDING_REVIEW: "bg-purple-500",
  PAID: "bg-emerald-500",
  CANCELLED: "bg-slate-400",
  FAILED: "bg-red-500",
  EXPIRED: "bg-slate-400",
};

export function StagingStatusBadge({
  status,
  label,
  className,
}: {
  status?: StagingReceiveMoneyStatus | string | null;
  label?: string | null;
  className?: string;
}) {
  const key = (String(status || "SENT").toUpperCase() as StagingReceiveMoneyStatus);
  const dot = STATUS_DOT[key] ?? "bg-slate-400";
  const text = label || STAGING_STATUS_LABELS[key] || String(status || "Sent");

  return (
    <Badge
      variant="outline"
      className={cn("inline-flex items-center gap-1.5 font-medium", className)}
      data-testid="staging-status-badge"
    >
      <span className={cn("h-2 w-2 rounded-full", dot)} aria-hidden="true" />
      <span>{text}</span>
    </Badge>
  );
}
