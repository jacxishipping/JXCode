import { useEffect, useState } from "react";
import { connectBase, connectProviderInfo, serviceStatus, type ProviderInfo } from "../integrations/oneclick.ts";

/** What this Connect server has switched on (null until it answers). */
export function useProviderInfo(): ProviderInfo | null {
  const [info, setInfo] = useState<ProviderInfo | null>(null);
  useEffect(() => { let live = true; void connectProviderInfo(connectBase()).then((m) => { if (live) setInfo(m); }); return () => { live = false; }; }, []);
  return info;
}
/** "on" | "soon" | null (unknown) for one one-click service. */
export const useServiceStatus = (service: string | undefined) => serviceStatus(useProviderInfo(), service);

/** The badge for things that are on the way. */
export const ComingSoon = ({ title }: { title?: string }) => <em className="pill pill--soon" data-coming-soon title={title ?? "Not yet available in JXCode"}>Coming soon</em>;
