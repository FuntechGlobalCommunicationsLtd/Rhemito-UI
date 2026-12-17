import { describe, it, expect, afterEach, vi } from "vitest";
import {
  isFurpReadOnly,
  isFurpReadOnlyAllowedRequest,
  furpFetchJson,
  furpPostMultipart,
} from "../../../server/furpClient";
import { reviveSnapshot } from "../../../server/devPersistence";

describe("Staging FURP read-only guard", () => {
  const origReadOnly = process.env.FURP_READ_ONLY;
  const origAllowWrites = process.env.FURP_ALLOW_WRITES;

  afterEach(() => {
    if (origReadOnly === undefined) delete process.env.FURP_READ_ONLY;
    else process.env.FURP_READ_ONLY = origReadOnly;
    if (origAllowWrites === undefined) delete process.env.FURP_ALLOW_WRITES;
    else process.env.FURP_ALLOW_WRITES = origAllowWrites;
    vi.restoreAllMocks();
  });

  it("defaults to read-only (never writes to Staging FURP)", () => {
    delete process.env.FURP_READ_ONLY;
    delete process.env.FURP_ALLOW_WRITES;
    expect(isFurpReadOnly()).toBe(true);
  });

  it("allows read-only GET lookups and allowlisted read/auth POST queries", () => {
    delete process.env.FURP_READ_ONLY;
    delete process.env.FURP_ALLOW_WRITES;
    expect(isFurpReadOnlyAllowedRequest("GET", "/api/v1/Account/profile")).toBe(true);
    expect(isFurpReadOnlyAllowedRequest("GET", "/api/v1/mito/Users?email=a@b.com")).toBe(true);
    expect(isFurpReadOnlyAllowedRequest("POST", "/api/v1/Auth/check-email")).toBe(true);
    expect(isFurpReadOnlyAllowedRequest("POST", "/api/v1/Auth/login")).toBe(true);
    expect(isFurpReadOnlyAllowedRequest("POST", "/api/v1/Bank/GetBankingDetails")).toBe(true);
    expect(isFurpReadOnlyAllowedRequest("POST", "/api/v1/Rate/validateRate")).toBe(true);
  });

  it("blocks mutating POST/PUT/DELETE and mutating GET endpoints", () => {
    delete process.env.FURP_READ_ONLY;
    delete process.env.FURP_ALLOW_WRITES;
    expect(isFurpReadOnlyAllowedRequest("POST", "/api/v1/mito/Users")).toBe(false);
    expect(isFurpReadOnlyAllowedRequest("POST", "/api/v1/mito/Users/UpdateUser")).toBe(false);
    expect(isFurpReadOnlyAllowedRequest("POST", "/api/v1/mito/Beneficiaries")).toBe(false);
    expect(isFurpReadOnlyAllowedRequest("POST", "/api/v1/Transaction/SendMoney")).toBe(false);
    expect(isFurpReadOnlyAllowedRequest("POST", "/api/v1/Support/SupportTicket")).toBe(false);
    expect(isFurpReadOnlyAllowedRequest("DELETE", "/api/v1/mito/Beneficiaries/123")).toBe(false);
    expect(isFurpReadOnlyAllowedRequest("GET", "/api/v1/mito/Beneficiaries/DeleteBeneficiary?beneficiaryId=123")).toBe(false);
    expect(isFurpReadOnlyAllowedRequest("GET", "/api/v1/mito/Transactions/PaymentConfirmation?referenceNo=123")).toBe(false);
  });

  it("short-circuits furpFetchJson and furpPostMultipart without calling fetch for blocked writes", async () => {
    delete process.env.FURP_READ_ONLY;
    delete process.env.FURP_ALLOW_WRITES;
    const fetchSpy = vi.spyOn(globalThis, "fetch");

    const jsonRes = await furpFetchJson("/api/v1/Support/UpdateTicket", {
      method: "POST",
      auth: "customer",
      customerToken: "tok",
      body: { message: "hello" },
    });
    expect(jsonRes.ok).toBe(false);
    expect(jsonRes.status).toBe(403);
    expect((jsonRes.body as any)?.code).toBe("FURP_READ_ONLY");

    const mpRes = await furpPostMultipart("/api/v1/Support/SupportTicket", "tok", { Message: "hi" });
    expect(mpRes.ok).toBe(false);
    expect(mpRes.status).toBe(403);
    expect((mpRes.body as any)?.code).toBe("FURP_READ_ONLY");

    expect(fetchSpy).not.toHaveBeenCalled();
  });

  it("revives Date fields in persisted Postgres/file snapshots", () => {
    const snap = reviveSnapshot({
      authUsers: [{ id: "u1", email: "a@b.com", createdAt: "2026-12-17T09:00:00.000Z" }],
      moneyRequests: [{ id: "mr1", expiresAt: "2027-01-16T23:59:59.000Z", createdAt: "2026-12-17T09:00:00.000Z" }],
      sequences: { invoice: 3, moneyRequest: 5, sendMoney: 2 },
    });
    expect(snap.authUsers[0].createdAt).toBeInstanceOf(Date);
    expect(snap.moneyRequests[0].expiresAt).toBeInstanceOf(Date);
    expect(snap.sequences).toEqual({ invoice: 3, moneyRequest: 5, sendMoney: 2 });
  });
});
