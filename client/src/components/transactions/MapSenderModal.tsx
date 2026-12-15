import { useEffect, useMemo, useState } from "react";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { AlertTriangle, Building2, CheckCircle2, Loader2, ShieldAlert, UserCheck, UserPlus, Users } from "lucide-react";
import { CURRENCY_SYMBOLS } from "@shared/currencies";
import { useToast } from "@/hooks/use-toast";
import {
  getRequestMappingCandidates,
  mapRequestToSender,
  type MoneyRequestView,
} from "@/lib/requests";

interface MapSenderModalProps {
  request: MoneyRequestView | null;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onMapped?: (updated: MoneyRequestView) => void;
}

function normalizeClientName(raw: string): string {
  return raw
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[^a-zA-Z0-9\s]/g, " ")
    .toLowerCase()
    .replace(/\s+/g, " ")
    .trim();
}

function extractClientFirstLast(raw: string): string {
  const norm = normalizeClientName(raw);
  const parts = norm.split(" ").filter(Boolean);
  if (parts.length <= 2) return parts.join(" ");
  return `${parts[0]} ${parts[parts.length - 1]}`;
}

function levenshteinClient(a: string, b: string): number {
  if (a === b) return 0;
  if (!a.length) return b.length;
  if (!b.length) return a.length;
  const prev = Array.from({ length: b.length + 1 }, (_, i) => i);
  const curr = new Array<number>(b.length + 1);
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

function computeClientMatchPercent(
  actualType: "individual" | "business",
  actualName: string,
  candType: "individual" | "business",
  candName: string,
): { score: number; typeMismatch: boolean } {
  if (actualType !== candType) return { score: 0, typeMismatch: true };
  const a = actualType === "business" ? normalizeClientName(actualName) : extractClientFirstLast(actualName);
  const b = candType === "business" ? normalizeClientName(candName) : extractClientFirstLast(candName);
  if (!a || !b) return { score: 0, typeMismatch: false };
  if (a === b) return { score: 100, typeMismatch: false };
  const maxLen = Math.max(a.length, b.length);
  const score = Math.max(0, Math.min(100, Math.round(((maxLen - levenshteinClient(a, b)) / maxLen) * 100)));
  return { score, typeMismatch: false };
}

export function MapSenderModal({ request, open, onOpenChange, onMapped }: MapSenderModalProps) {
  const { toast } = useToast();
  const queryClient = useQueryClient();

  const [activeTab, setActiveTab] = useState<"existing" | "new">("existing");
  const [selectedSenderId, setSelectedSenderId] = useState<string>("");

  // Add New Sender fields (mandatory fields on top per CLAUDE.md)
  const [senderType, setSenderType] = useState<"individual" | "business">("individual");
  const [firstName, setFirstName] = useState("");
  const [lastName, setLastName] = useState("");
  const [businessName, setBusinessName] = useState("");
  const [email, setEmail] = useState("");
  const [country, setCountry] = useState("United Kingdom");
  const [currency, setCurrency] = useState("GBP");
  const [relationship, setRelationship] = useState("Personal");
  // Optional fields below
  const [middleName, setMiddleName] = useState("");
  const [phone, setPhone] = useState("");
  const [bankName, setBankName] = useState("");
  const [accountNumber, setAccountNumber] = useState("");

  const { data, isLoading, error } = useQuery({
    queryKey: ["/api/request-money/requests", request?.id, "mapping-candidates"],
    enabled: open && Boolean(request?.id),
    queryFn: () => getRequestMappingCandidates(request!.id),
    staleTime: 0,
  });

  useEffect(() => {
    if (!data) return;
    const ap = data.actualPayer;
    setSenderType(ap.senderType);
    if (ap.senderType === "business") {
      setBusinessName(ap.businessName || ap.displayName || "");
      setFirstName("");
      setLastName("");
    } else {
      const parts = (ap.displayName || "").trim().split(/\s+/);
      setFirstName(ap.firstName || parts[0] || "");
      setLastName(ap.lastName || (parts.length > 1 ? parts.slice(1).join(" ") : ""));
      setBusinessName("");
    }
    setEmail(ap.email || "");
    setCurrency(data.request.payInCurrency || "GBP");
    setMiddleName("");
    setPhone("");
    setBankName("");
    setAccountNumber("");

    if (data.matchingSenders.length > 0) {
      setActiveTab("existing");
      setSelectedSenderId(data.matchingSenders[0].sender.id);
    } else {
      setActiveTab("new");
      setSelectedSenderId("");
    }
  }, [data]);

  const liveMatch = useMemo(() => {
    if (!data) return { score: 0, typeMismatch: false };
    const candName =
      senderType === "business" ? businessName.trim() : `${firstName.trim()} ${lastName.trim()}`.trim();
    return computeClientMatchPercent(
      data.actualPayer.senderType,
      data.actualPayer.displayName,
      senderType,
      candName,
    );
  }, [data, senderType, firstName, lastName, businessName]);

  const minMatch = data?.minMatchPercent ?? 60;
  const isNewSenderValid =
    !liveMatch.typeMismatch &&
    liveMatch.score >= minMatch &&
    Boolean(email.trim()) &&
    Boolean(country.trim()) &&
    Boolean(currency.trim()) &&
    Boolean(relationship.trim()) &&
    (senderType === "business" ? Boolean(businessName.trim()) : Boolean(firstName.trim() && lastName.trim()));

  const mutation = useMutation({
    mutationFn: async () => {
      if (!request) throw new Error("No payment request selected.");
      if (activeTab === "existing") {
        if (!selectedSenderId) throw new Error("Please select a matching sender.");
        return mapRequestToSender(request.id, { senderId: selectedSenderId });
      }
      return mapRequestToSender(request.id, {
        newSender: {
          senderType,
          firstName: firstName.trim(),
          middleName: middleName.trim() || undefined,
          lastName: lastName.trim(),
          businessName: businessName.trim() || undefined,
          email: email.trim(),
          country: country.trim(),
          currency: currency.trim(),
          relationship: relationship.trim(),
          phone: phone.trim() || undefined,
          bankName: bankName.trim() || undefined,
          accountNumber: accountNumber.trim() || undefined,
        },
      });
    },
    onSuccess: (res) => {
      queryClient.invalidateQueries({ queryKey: ["/api/request-money/requests"] });
      queryClient.invalidateQueries({ queryKey: ["/api/senders"] });
      toast({
        title: res.payoutReleased ? "Sender mapped & payout released" : "Mapped sender updated",
        description: res.payoutReleased
          ? `Mapped to ${res.mappedSender.displayName} (${res.matchScore}% match). Your payout is now being released.`
          : `Updated sender mapping to ${res.mappedSender.displayName} (${res.matchScore}% match).`,
      });
      onMapped?.(res.request);
      onOpenChange(false);
    },
    onError: (err: Error) => {
      toast({
        title: "Could not map sender",
        description: err.message,
        variant: "destructive",
      });
    },
  });

  if (!request) return null;

  const paySymbol = CURRENCY_SYMBOLS[request.payInCurrency] ?? "";
  const isRemap = request.status !== "awaiting_sender_mapping";

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-xl max-h-[90vh] overflow-y-auto" data-testid="map-sender-modal">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2 text-lg">
            <UserCheck className="w-5 h-5 text-primary" />
            {isRemap ? "Change Mapped Sender" : "Map Payment to Sender"}
          </DialogTitle>
          <DialogDescription>
            {isRemap
              ? "Select another matching sender (≥ 60% name match) to update this payment's sender record."
              : "Match this payment to the actual payer to release your payout."}
          </DialogDescription>
        </DialogHeader>

        {isLoading ? (
          <div className="py-10 flex items-center justify-center gap-2 text-sm text-muted-foreground">
            <Loader2 className="w-4 h-4 animate-spin" />
            Loading actual payer details and matching senders…
          </div>
        ) : error ? (
          <div className="rounded-lg border border-red-200 bg-red-50 p-4 text-sm text-red-700">
            {(error as Error).message}
          </div>
        ) : data ? (
          <div className="space-y-4">
            {/* Top Context Banner (Read-Only Actual Payer) */}
            <div className="rounded-xl border border-amber-200 bg-amber-50/70 p-3.5 space-y-1.5">
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-semibold uppercase tracking-wider text-amber-900">
                  Actual Payer Verified
                </span>
                <span className="font-mono text-xs font-semibold text-slate-700">
                  {request.requestNumber} · {paySymbol}{request.payInAmount} {request.payInCurrency}
                </span>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <span className="text-base font-bold text-slate-900" data-testid="actual-payer-name">
                  {data.actualPayer.displayName}
                </span>
                <span className="inline-flex items-center gap-1 rounded-full bg-white border border-amber-200 px-2 py-0.5 text-xs font-medium text-amber-900 capitalize">
                  {data.actualPayer.senderType === "business" ? <Building2 className="w-3 h-3" /> : null}
                  {data.actualPayer.senderType}
                </span>
                {data.actualPayer.email && (
                  <span className="text-xs text-slate-600">{data.actualPayer.email}</span>
                )}
              </div>
              {request.mappingReason && (
                <p className="text-xs text-amber-900/90 flex items-start gap-1.5 pt-0.5">
                  <AlertTriangle className="w-3.5 h-3.5 mt-0.5 shrink-0" />
                  <span>{request.mappingReason}</span>
                </p>
              )}
              {data.escalated && (
                <p className="text-xs font-semibold text-red-700 flex items-center gap-1.5 pt-0.5">
                  <ShieldAlert className="w-3.5 h-3.5 shrink-0" />
                  Unmapped for more than 7 days — flagged for compliance/refund review.
                </p>
              )}
            </div>

            <Tabs value={activeTab} onValueChange={(v) => setActiveTab(v as "existing" | "new")}>
              <TabsList className="grid w-full grid-cols-2">
                <TabsTrigger value="existing" className="gap-1.5" data-testid="tab-existing-senders">
                  <Users className="w-4 h-4" />
                  Existing Senders ({data.matchingSenders.length})
                </TabsTrigger>
                <TabsTrigger value="new" className="gap-1.5" data-testid="tab-add-sender">
                  <UserPlus className="w-4 h-4" />
                  Add New Sender
                </TabsTrigger>
              </TabsList>

              {/* Tab 1: Select Existing Sender (>= 60% match) */}
              <TabsContent value="existing" className="space-y-3 pt-2">
                {data.matchingSenders.length === 0 ? (
                  <div className="rounded-lg border border-dashed border-slate-300 p-5 text-center space-y-2">
                    <p className="text-sm font-medium text-slate-800">
                      No existing sender matches "{data.actualPayer.displayName}" (≥ {minMatch}% required)
                    </p>
                    <p className="text-xs text-muted-foreground">
                      Add them as a new sender so this payment can be mapped and released.
                    </p>
                    <Button size="sm" variant="outline" onClick={() => setActiveTab("new")}>
                      <UserPlus className="w-4 h-4 mr-1.5" />
                      Switch to Add New Sender
                    </Button>
                  </div>
                ) : (
                  <div className="space-y-2">
                    <p className="text-xs text-muted-foreground">
                      Matching senders (≥ {minMatch}% match with <strong>{data.actualPayer.displayName}</strong>):
                    </p>
                    {data.matchingSenders.map((item) => {
                      const selected = selectedSenderId === item.sender.id;
                      return (
                        <button
                          key={item.sender.id}
                          type="button"
                          onClick={() => setSelectedSenderId(item.sender.id)}
                          data-testid={`sender-option-${item.sender.id}`}
                          className={`w-full text-left rounded-xl border p-3 transition-all ${
                            selected
                              ? "border-primary bg-primary/5 ring-2 ring-primary/20"
                              : "border-border hover:border-primary/40 bg-white"
                          }`}
                        >
                          <div className="flex items-center justify-between gap-2">
                            <span className="font-semibold text-sm text-slate-900">
                              {item.sender.displayName}
                            </span>
                            <span className="inline-flex items-center gap-1 rounded-full bg-emerald-50 border border-emerald-200 px-2 py-0.5 text-xs font-semibold text-emerald-700">
                              <CheckCircle2 className="w-3 h-3" />
                              {item.matchScore}% match
                            </span>
                          </div>
                          <div className="mt-1 flex flex-wrap gap-x-3 gap-y-0.5 text-xs text-muted-foreground">
                            {item.sender.email && <span>{item.sender.email}</span>}
                            {item.sender.country && <span>· {item.sender.country}</span>}
                            {item.sender.bankName && (
                              <span>
                                · {item.sender.bankName}
                                {item.sender.accountNumberMasked ? ` (${item.sender.accountNumberMasked})` : ""}
                              </span>
                            )}
                          </div>
                        </button>
                      );
                    })}
                  </div>
                )}

                {data.otherSenders.length > 0 && (
                  <div className="pt-2 border-t border-border space-y-1.5">
                    <p className="text-xs font-medium text-muted-foreground">
                      Other senders (name mismatch — cannot map)
                    </p>
                    <div className="space-y-1 max-h-28 overflow-y-auto">
                      {data.otherSenders.map((item) => (
                        <div
                          key={item.sender.id}
                          className="flex items-center justify-between rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-xs text-slate-400 cursor-not-allowed"
                          title={`Cannot map: ${item.matchScore}% match (minimum ${minMatch}% required)`}
                        >
                          <span>
                            {item.sender.displayName} {item.sender.email ? `(${item.sender.email})` : ""}
                          </span>
                          <span className="text-red-500/80 font-medium">
                            {item.mismatchReason === "TYPE_MISMATCH" ? "Type mismatch" : `${item.matchScore}% match`}
                          </span>
                        </div>
                      ))}
                    </div>
                  </div>
                )}
              </TabsContent>

              {/* Tab 2: Add New Sender (Mandatory fields on top per CLAUDE.md) */}
              <TabsContent value="new" className="space-y-3 pt-2">
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div className="sm:col-span-2 space-y-1">
                    <Label>Sender Type *</Label>
                    <Select
                      value={senderType}
                      onValueChange={(v) => setSenderType(v as "individual" | "business")}
                    >
                      <SelectTrigger data-testid="new-sender-type">
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent>
                        <SelectItem value="individual">Individual</SelectItem>
                        <SelectItem value="business">Business</SelectItem>
                      </SelectContent>
                    </Select>
                  </div>

                  {senderType === "business" ? (
                    <div className="sm:col-span-2 space-y-1">
                      <Label htmlFor="map-biz-name">Business Name *</Label>
                      <Input
                        id="map-biz-name"
                        value={businessName}
                        onChange={(e) => setBusinessName(e.target.value)}
                        placeholder="e.g. Acme Ltd"
                        data-testid="input-new-sender-business"
                      />
                    </div>
                  ) : (
                    <>
                      <div className="space-y-1">
                        <Label htmlFor="map-first-name">First Name *</Label>
                        <Input
                          id="map-first-name"
                          value={firstName}
                          onChange={(e) => setFirstName(e.target.value)}
                          placeholder="First name"
                          data-testid="input-new-sender-first"
                        />
                      </div>
                      <div className="space-y-1">
                        <Label htmlFor="map-last-name">Last Name *</Label>
                        <Input
                          id="map-last-name"
                          value={lastName}
                          onChange={(e) => setLastName(e.target.value)}
                          placeholder="Last name"
                          data-testid="input-new-sender-last"
                        />
                      </div>
                    </>
                  )}

                  {/* Live 60% match feedback */}
                  <div className="sm:col-span-2">
                    {liveMatch.typeMismatch ? (
                      <p className="text-xs font-medium text-red-600">
                        Sender type must match the actual payer ({data.actualPayer.senderType}: "{data.actualPayer.displayName}").
                      </p>
                    ) : liveMatch.score >= minMatch ? (
                      <p className="text-xs font-medium text-emerald-700 flex items-center gap-1">
                        <CheckCircle2 className="w-3.5 h-3.5" />
                        {liveMatch.score}% match with actual payer "{data.actualPayer.displayName}"
                      </p>
                    ) : (
                      <p className="text-xs font-medium text-red-600">
                        Sender name must match at least {minMatch}% with actual payer "{data.actualPayer.displayName}" (currently {liveMatch.score}%).
                      </p>
                    )}
                  </div>

                  <div className="sm:col-span-2 space-y-1">
                    <Label htmlFor="map-email">Email *</Label>
                    <Input
                      id="map-email"
                      type="email"
                      value={email}
                      onChange={(e) => setEmail(e.target.value)}
                      placeholder="sender@example.com"
                      data-testid="input-new-sender-email"
                    />
                  </div>

                  <div className="space-y-1">
                    <Label htmlFor="map-country">Country *</Label>
                    <Input
                      id="map-country"
                      value={country}
                      onChange={(e) => setCountry(e.target.value)}
                      placeholder="United Kingdom"
                    />
                  </div>

                  <div className="space-y-1">
                    <Label htmlFor="map-currency">Currency *</Label>
                    <Input
                      id="map-currency"
                      value={currency}
                      onChange={(e) => setCurrency(e.target.value.toUpperCase())}
                      placeholder="GBP"
                    />
                  </div>

                  <div className="sm:col-span-2 space-y-1">
                    <Label>Relationship *</Label>
                    <Select value={relationship} onValueChange={setRelationship}>
                      <SelectTrigger>
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent>
                        <SelectItem value="Personal">Personal</SelectItem>
                        <SelectItem value="Family">Family</SelectItem>
                        <SelectItem value="Friend">Friend</SelectItem>
                        <SelectItem value="Business">Business</SelectItem>
                        <SelectItem value="Client">Client</SelectItem>
                      </SelectContent>
                    </Select>
                  </div>

                  {/* Optional fields below mandatory fields */}
                  {senderType === "individual" && (
                    <div className="space-y-1">
                      <Label htmlFor="map-middle-name">Middle Name (optional)</Label>
                      <Input
                        id="map-middle-name"
                        value={middleName}
                        onChange={(e) => setMiddleName(e.target.value)}
                        placeholder="Optional"
                      />
                    </div>
                  )}
                  <div className="space-y-1">
                    <Label htmlFor="map-phone">Phone (optional)</Label>
                    <Input
                      id="map-phone"
                      value={phone}
                      onChange={(e) => setPhone(e.target.value)}
                      placeholder="Optional"
                    />
                  </div>
                  <div className="space-y-1">
                    <Label htmlFor="map-bank">Bank Name (optional)</Label>
                    <Input
                      id="map-bank"
                      value={bankName}
                      onChange={(e) => setBankName(e.target.value)}
                      placeholder="Optional"
                    />
                  </div>
                  <div className="space-y-1">
                    <Label htmlFor="map-acct">Account Number (optional)</Label>
                    <Input
                      id="map-acct"
                      value={accountNumber}
                      onChange={(e) => setAccountNumber(e.target.value)}
                      placeholder="Optional"
                    />
                  </div>
                </div>
              </TabsContent>
            </Tabs>

            <div className="flex items-center justify-end gap-2 pt-2 border-t border-border">
              <Button type="button" variant="outline" onClick={() => onOpenChange(false)} disabled={mutation.isPending}>
                Cancel
              </Button>
              <Button
                type="button"
                data-testid="button-confirm-map-sender"
                disabled={
                  mutation.isPending ||
                  (activeTab === "existing" ? !selectedSenderId : !isNewSenderValid)
                }
                onClick={() => mutation.mutate()}
              >
                {mutation.isPending && <Loader2 className="w-4 h-4 mr-1.5 animate-spin" />}
                {activeTab === "existing"
                  ? isRemap
                    ? "Update Mapped Sender"
                    : "Confirm Mapping & Release Payout"
                  : isRemap
                    ? "Save Sender & Update Mapping"
                    : "Save Sender & Release Payout"}
              </Button>
            </div>
          </div>
        ) : null}
      </DialogContent>
    </Dialog>
  );
}
