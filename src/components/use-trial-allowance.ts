"use client";
import { useCallback, useRef, useState } from "react";
import { ClientError, request, type DraftNamespace } from "@/lib/client";
import { isTrialUsage, type TrialUsage } from "@/lib/contracts";

type Allowance = {
  status: "checking" | "available" | "exhausted" | "unavailable";
  trials: TrialUsage | null;
  error: ClientError | null;
  lastExhausted: boolean;
};

/** The publish RPC is authoritative. A failed or stale status request cannot
 * grant publication access, and is never presented as a new exhaustion. */
export function useTrialAllowance() {
  const generation = useRef(0);
  const [state, setState] = useState<Allowance>({
    status: "checking",
    trials: null,
    error: null,
    lastExhausted: false,
  });
  const checkTrials = useCallback(async (namespace: DraftNamespace) => {
    const current = ++generation.current;
    setState((previous) => ({ ...previous, status: "checking", error: null }));
    try {
      const result = await request<unknown>(
        "/api/trials",
        "GET",
        undefined,
        namespace,
      );
      if (!isTrialUsage(result)) throw new ClientError("service_unavailable");
      if (current !== generation.current) return null;
      setState({
        status:
          result.remaining === 0 &&
          !result.access?.letters &&
          (result.credits ?? 0) < (result.letterCost ?? 1)
            ? "exhausted"
            : "available",
        trials: result,
        error: null,
        lastExhausted:
          result.remaining === 0 &&
          !result.access?.letters &&
          (result.credits ?? 0) < (result.letterCost ?? 1),
      });
      return result;
    } catch (error) {
      if (current === generation.current) {
        setState((previous) => ({
          ...previous,
          status: "unavailable",
          trials: null,
          error:
            error instanceof ClientError ? error : new ClientError("network"),
        }));
      }
      return null;
    }
  }, []);
  const markExhausted = useCallback(() => {
    generation.current++;
    setState({
      status: "exhausted",
      trials: null,
      error: null,
      lastExhausted: true,
    });
  }, []);
  return {
    ...state,
    exhausted: state.status === "exhausted",
    canSend: state.status === "available",
    // During an outage let a creator keep writing with their local preview,
    // unless the latest verified result was exhausted. Never enable sending.
    blurPreview:
      state.lastExhausted || (state.status === "checking" && !state.trials),
    checkTrials,
    markExhausted,
  };
}
