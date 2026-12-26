import { describe, expect, test } from "bun:test";
import { mergeHistoryImport, parseHistoryImport } from "../src/lib/storage/history-import";

const valid = [
  { id: "read", type: "read", timestamp: 1, serialNumber: "FAKE-UID", records: [
    { recordType: "text", size: 6, display: "Sample", lang: "en", raw: "53616d706c65" },
  ] },
  { id: "write", type: "write", timestamp: 2, drafts: [
    { id: "draft1", kind: "text", text: "Example", lang: "ar" },
    { id: "draft2", kind: "wifi", ssid: "Synthetic wifi", password: "fake", authType: "WPA", hidden: false },
  ], note: "test", pinned: true, updatedAt: 3 },
  { id: "erase", type: "erase", timestamp: 3 },
  { id: "lock", type: "lock", timestamp: 4 },
];

describe("history backup validation", () => {
  test("accepts all existing export operation types and legacy optional fields", () => {
    expect(parseHistoryImport(JSON.stringify(valid))).toEqual(valid);
    expect(parseHistoryImport("[]")).toEqual([]);
  });

  test("rejects malformed operation, nested record and draft before merge", () => {
    const invalid = [
      { id: "invalid", type: "unknown-operation", timestamp: 1 },
      { id: "invalid", type: "read", timestamp: 1, records: [{ recordType: "text", size: 1, display: null }] },
      { id: "invalid", type: "write", timestamp: 1, drafts: [{ id: "draft", kind: "text", text: {} }] },
      { id: "invalid", type: "read", timestamp: "not-a-date" },
      { id: "invalid", type: "read", timestamp: 1, records: {} },
      null,
    ];
    for (const entry of invalid) {
      expect(() => parseHistoryImport(JSON.stringify([...valid, entry]))).toThrow();
    }
    expect(() => parseHistoryImport("{}")).toThrow();
    expect(() => parseHistoryImport("not-json")).toThrow();
  });

  test("keeps original data immutable and existing merge ordering / duplicate precedence", () => {
    const existing = parseHistoryImport(JSON.stringify(valid));
    const imported = parseHistoryImport(JSON.stringify([{ id: "read", type: "read", timestamp: 9 }]));
    const copy = JSON.stringify(existing);
    expect(mergeHistoryImport(imported, existing).map((entry) => entry.id)).toEqual(["read", "write", "erase", "lock"]);
    expect(mergeHistoryImport(imported, existing)[0]?.timestamp).toBe(9);
    expect(JSON.stringify(existing)).toBe(copy);
  });
});
