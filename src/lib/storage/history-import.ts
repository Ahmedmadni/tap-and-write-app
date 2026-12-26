import type { HistoryEntry } from "./history";

const operations = new Set(["read", "write", "erase", "lock"]);
const kinds = new Set([
  "text", "url", "wifi", "vcard", "email", "sms", "tel", "geo",
  "app", "mime", "external", "empty",
]);

function object(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function strings(value: Record<string, unknown>, keys: string[]): boolean {
  return keys.every((key) => value[key] === undefined || typeof value[key] === "string");
}

function timestamp(value: unknown): boolean {
  return typeof value === "number" && Number.isFinite(new Date(value).getTime());
}

function validRecord(value: unknown): boolean {
  return object(value) &&
    typeof value.recordType === "string" &&
    typeof value.display === "string" &&
    typeof value.size === "number" &&
    Number.isFinite(value.size) &&
    value.size >= 0 &&
    strings(value, ["mediaType", "id", "lang", "encoding", "raw"]);
}

function validDraft(value: unknown): boolean {
  return object(value) &&
    typeof value.id === "string" && value.id.length > 0 &&
    typeof value.kind === "string" && kinds.has(value.kind) &&
    strings(value, [
      "text", "lang", "url", "email", "subject", "body", "phone", "message",
      "lat", "lng", "appPackage", "ssid", "password", "vName", "vPhone",
      "vEmail", "vOrg", "vAddress", "mediaType", "externalType", "payload",
    ]) &&
    (value.authType === undefined || value.authType === "WPA" ||
      value.authType === "WEP" || value.authType === "nopass") &&
    (value.hidden === undefined || typeof value.hidden === "boolean");
}

function validEntry(value: unknown): value is HistoryEntry {
  return object(value) &&
    typeof value.id === "string" && value.id.length > 0 &&
    typeof value.type === "string" && operations.has(value.type) &&
    timestamp(value.timestamp) &&
    strings(value, ["serialNumber", "note"]) &&
    (value.pinned === undefined || typeof value.pinned === "boolean") &&
    (value.updatedAt === undefined || timestamp(value.updatedAt)) &&
    (value.records === undefined || (Array.isArray(value.records) && value.records.every(validRecord))) &&
    (value.drafts === undefined || (Array.isArray(value.drafts) && value.drafts.every(validDraft)));
}

/** Validate the whole backup before any persistent history change. */
export function parseHistoryImport(text: string): HistoryEntry[] {
  const parsed: unknown = JSON.parse(text);
  if (!Array.isArray(parsed) || !parsed.every(validEntry)) {
    throw new Error("Invalid NFC history backup");
  }
  return parsed;
}

/** Preserve the existing import ordering / duplicate semantics. */
export function mergeHistoryImport(imported: HistoryEntry[], existing: HistoryEntry[]): HistoryEntry[] {
  const seen = new Set<string>();
  return [...imported, ...existing].filter((entry) => {
    if (seen.has(entry.id)) return false;
    seen.add(entry.id);
    return true;
  });
}
