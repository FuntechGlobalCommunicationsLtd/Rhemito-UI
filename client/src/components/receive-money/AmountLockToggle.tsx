import { cn } from "@/lib/utils";
import type { AmountLockMode } from "@shared/receiveMoneyStaging";

interface AmountLockToggleProps {
  value: AmountLockMode;
  onChange: (next: AmountLockMode) => void;
  receiveCurrency: string;
  sendCurrency: string;
  label?: string;
}

export function AmountLockToggle({
  value,
  onChange,
  receiveCurrency,
  sendCurrency,
  label = "How should the amount be locked?",
}: AmountLockToggleProps) {
  const options: Array<{
    id: AmountLockMode;
    title: string;
    hint: string;
    note: string;
  }> = [
    {
      id: "receive",
      title: "You receive this exact amount",
      hint: `Locks your ${receiveCurrency} bank payout.`,
      note: `Payer's ${sendCurrency} total adjusts with the live rate at payment.`,
    },
    {
      id: "send",
      title: "Ask them to pay this amount",
      hint: `Locks what the payer sends in ${sendCurrency}.`,
      note: `Your ${receiveCurrency} payout adjusts with the live rate at payment.`,
    },
  ];

  return (
    <div className="space-y-2" data-testid="amount-lock-toggle">
      {label ? (
        <p className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">
          {label}
        </p>
      ) : null}
      <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
        {options.map((option) => {
          const active = value === option.id;
          return (
            <button
              key={option.id}
              type="button"
              onClick={() => onChange(option.id)}
              data-testid={`lock-mode-${option.id}`}
              className={cn(
                "rounded-xl border-2 p-3.5 text-left transition-all",
                active
                  ? "border-primary bg-primary/5 shadow-sm"
                  : "border-border bg-card hover:border-muted-foreground/40",
              )}
            >
              <div
                className={cn(
                  "text-sm font-semibold",
                  active ? "text-primary" : "text-foreground",
                )}
              >
                {option.title}
              </div>
              <div className="mt-1 text-xs text-muted-foreground">{option.hint}</div>
              <div className="mt-0.5 text-[11px] text-muted-foreground/80">
                {option.note}
              </div>
            </button>
          );
        })}
      </div>
    </div>
  );
}
