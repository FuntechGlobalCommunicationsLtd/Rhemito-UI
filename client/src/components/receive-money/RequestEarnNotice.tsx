import { Info } from "lucide-react";

interface RequestEarnNoticeProps {
  text?: string | null;
}

/** Compact Request & Earn note — shown when a request qualifies for an active REQUEST_MONEY scheme. */
export function RequestEarnNotice({ text }: RequestEarnNoticeProps) {
  const copy = String(text || "").trim();
  if (!copy) return null;

  return (
    <div
      className="flex items-start gap-2.5 rounded-xl border border-primary/25 bg-primary/5 px-3.5 py-2.5 text-xs text-foreground"
      data-testid="request-earn-notice"
      title="This reward is paid only after the money reaches the receiving account."
    >
      <Info className="mt-0.5 h-4 w-4 shrink-0 text-primary" aria-hidden="true" />
      <p className="leading-relaxed">{copy}</p>
    </div>
  );
}
