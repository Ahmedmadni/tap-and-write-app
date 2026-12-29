import { AlertTriangle } from "lucide-react";
import { useEffect, useState } from "react";
import { checkNfcSupportAsync, type NfcSupport } from "@/lib/nfc/support";
import { getPlatform, type Platform } from "@/lib/nfc/adapter";

export function SupportBanner() {
  const [s, setS] = useState<NfcSupport>({ status: "ssr" });
  const [platform, setPlatform] = useState<Platform | "checking">("checking");
  useEffect(() => {
    let mounted = true;
    void (async () => {
      const p = await getPlatform();
      const status = await checkNfcSupportAsync();
      if (mounted) {
        setPlatform(p);
        setS(status);
      }
    })();
    return () => { mounted = false; };
  }, []);

  if (s.status === "ok" || s.status === "ssr") {
    return <span hidden data-nfc-platform={platform} />;
  }

  return (
    <div data-nfc-platform={platform} className="mb-4 flex gap-3 rounded-2xl border border-destructive/40 bg-destructive/10 p-4 text-sm text-foreground">
      <AlertTriangle className="mt-0.5 h-5 w-5 shrink-0 text-destructive" />
      <p className="leading-relaxed">{"message" in s ? s.message : ""}</p>
    </div>
  );
}
