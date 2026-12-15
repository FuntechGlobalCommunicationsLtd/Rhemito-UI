import { cn } from "@/lib/utils";
import {
  RATE_LOCK_RECEIVE_NOTE,
  RATE_LOCK_SEND_NOTE,
  type AmountLockMode,
} from "@shared/receiveMoneyStaging";
import { CURRENCY_SYMBOLS } from "@shared/currencies";

interface QuoteBreakdownProps {
  lockMode: AmountLockMode;
  senderPays: number;
  fee: number;
  youReceive: number;
  billCurrency: string;
  receiveCurrency: string;
  rate: number | null;
  sameCurrency: boolean;
  ready: boolean;
  settlementLabel?: string;
  receiveLabel?: string;
  payLabel?: string;
  potentialBonus?: number;
  potentialTotal?: number;
  bonusCurrency?: string;
  note?: string;
}

function fmtMoney(amount: number, currency: string): string {
  const sym = CURRENCY_SYMBOLS[currency] ?? `${currency} `;
  return `${sym}${Number(amount || 0).toLocaleString("en-GB", {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  })}`;
}

function Row({
  label,
  value,
  locked,
  muted,
  emphasize,
  valueClassName,
}: {
  label: string;
  value: string;
  locked?: boolean;
  muted?: boolean;
  emphasize?: boolean;
  valueClassName?: string;
}) {
  const hot = Boolean(locked || emphasize);
  return (
    <div className="flex items-start justify-between gap-3 py-1.5 text-sm">
      <div className="min-w-0">
        <div className={cn(hot ? "font-semibold text-primary" : "font-medium text-foreground")}>
          {label}
        </div>
        {locked ? (
          <div className="text-[11px] text-muted-foreground">Locked</div>
        ) : muted ? (
          <div className="text-[11px] text-muted-foreground">
            {value === "—" ? "When they pay" : "Indicative"}
          </div>
        ) : null}
      </div>
      <div
        className={cn(
          "shrink-0 whitespace-nowrap text-right",
          hot ? "font-bold text-primary" : "font-semibold text-foreground",
          valueClassName,
        )}
      >
        {value}
      </div>
    </div>
  );
}

export function QuoteBreakdown({
  lockMode,
  senderPays,
  fee,
  youReceive,
  billCurrency,
  receiveCurrency,
  rate,
  sameCurrency,
  ready,
  settlementLabel,
  receiveLabel = "You receive in bank",
  payLabel = "Sender pays",
  potentialBonus = 0,
  potentialTotal = 0,
  bonusCurrency,
  note,
}: QuoteBreakdownProps) {
  const receiveLocked = lockMode === "receive";
  const actualSent = ready ? Math.max(0, senderPays - fee) : 0;
  const resolvedNote =
    note ?? (receiveLocked ? RATE_LOCK_RECEIVE_NOTE : RATE_LOCK_SEND_NOTE);

  return (
    <div
      className="rounded-xl border border-border bg-card p-4 shadow-sm"
      data-testid="quote-breakdown"
    >
      <h4 className="mb-3 font-display text-sm font-bold text-foreground">
        Payment breakdown
      </h4>

      <div className="divide-y divide-border/50">
        <Row
          label={payLabel}
          value={ready ? fmtMoney(senderPays, billCurrency) : "—"}
          locked={!receiveLocked && ready}
          muted={receiveLocked || !ready}
        />

        <div className="flex items-center justify-between gap-3 py-1.5 text-sm">
          <span className="text-muted-foreground">
            Transaction fee ({billCurrency || "sender"})
          </span>
          <span className="font-semibold text-destructive">
            {ready ? fmtMoney(fee, billCurrency) : "—"}
          </span>
        </div>

        <div className="flex items-center justify-between gap-3 py-1.5 text-sm">
          <span className="text-muted-foreground">Actual sent</span>
          <span className="font-semibold text-foreground">
            {ready ? fmtMoney(actualSent, billCurrency) : "—"}
          </span>
        </div>

        <div className="flex items-center justify-between gap-3 py-1.5 text-sm">
          <span className="text-muted-foreground">Exchange rate</span>
          <span className="font-semibold text-foreground">
            {!ready
              ? "—"
              : sameCurrency
                ? "No conversion"
                : rate
                  ? `1 ${billCurrency} = ${Number(rate).toFixed(4)} ${receiveCurrency}`
                  : "Live rate at payment"}
          </span>
        </div>

        <Row
          label={receiveLabel}
          value={youReceive > 0 ? fmtMoney(youReceive, receiveCurrency) : "—"}
          locked={receiveLocked}
          muted={!receiveLocked}
          emphasize
        />

        {potentialBonus > 0 ? (
          <>
            <Row
              label="Your potential bonus"
              value={`+${fmtMoney(potentialBonus, bonusCurrency || receiveCurrency)}`}
              valueClassName="text-teal-600"
            />
            <Row
              label="Potential total payout"
              value={fmtMoney(
                potentialTotal > 0 ? potentialTotal : youReceive + potentialBonus,
                bonusCurrency || receiveCurrency,
              )}
              emphasize
            />
          </>
        ) : null}
      </div>

      {settlementLabel ? (
        <p className="mt-3 text-xs text-muted-foreground">
          Paid into <span className="font-medium text-foreground">{settlementLabel}</span>.
        </p>
      ) : null}

      <div className="mt-3 rounded-lg bg-amber-500/10 p-2.5 text-xs leading-relaxed text-muted-foreground">
        {resolvedNote}
      </div>
    </div>
  );
}
