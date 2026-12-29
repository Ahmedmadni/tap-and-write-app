import { describe, expect, test } from "bun:test";
import { normalizePlaySubscription } from "../src/lib/billing/play-state";
import { PLAY_SUBSCRIPTION_ID, PLAY_BASE_PLANS, planFromBasePlan } from "../src/lib/billing/products";

const now = Date.parse("2026-12-28T12:00:00Z");
const expires = "2027-01-28T12:00:00Z";
const providerData = () => ({
  subscriptionState: "SUBSCRIPTION_STATE_ACTIVE",
  acknowledgementState: "ACKNOWLEDGEMENT_STATE_ACKNOWLEDGED",
  lineItems: [{ productId: PLAY_SUBSCRIPTION_ID, expiryTime: expires, offerDetails: { basePlanId: PLAY_BASE_PLANS.monthly as string } }],
});

describe("provider-owned entitlement", () => {
  test("known product with valid expiry", () => {
    const receipt = normalizePlaySubscription(providerData(), now);
    expect(receipt.active).toBe(true);
    expect(planFromBasePlan(receipt.basePlanId)).toBe("monthly");
  });
  test("expired or pending receipt is inactive", () => {
    expect(normalizePlaySubscription(providerData(), Date.parse(expires)).active).toBe(false);
    expect(normalizePlaySubscription({ ...providerData(), subscriptionState: "SUBSCRIPTION_STATE_PENDING" }, now).active).toBe(false);
  });
  test("unknown product and ambiguous or unknown plan are rejected", () => {
    const d = providerData();
    expect(() => normalizePlaySubscription({ ...d, lineItems: [] }, now)).toThrow();
    expect(() => normalizePlaySubscription({ ...d, lineItems: [...d.lineItems, ...d.lineItems] }, now)).toThrow();
    d.lineItems[0].offerDetails.basePlanId = "unrecognized";
    expect(() => normalizePlaySubscription(d, now)).toThrow();
  });
  test("missing or malformed expiry cannot grant indefinite entitlement", () => {
    const d = providerData();
    expect(() => normalizePlaySubscription({ ...d, lineItems: [{ ...d.lineItems[0], expiryTime: undefined }] }, now)).toThrow();
    d.lineItems[0].expiryTime = "not-a-date";
    expect(() => normalizePlaySubscription(d, now)).toThrow();
  });
});
