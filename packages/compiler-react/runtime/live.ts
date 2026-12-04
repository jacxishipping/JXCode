import { useEffect, useSyncExternalStore } from "react";
import { dbSubscribe, dbTick, startLive } from "./db";

/** Pages that show Wren Database collections: load them, and redraw when their records change. */
export function useLive(collections: string[]): void {
  useSyncExternalStore(dbSubscribe, dbTick, dbTick);
  const key = collections.join(",");
  useEffect(() => { startLive(key.split(",")); }, [key]);
}
