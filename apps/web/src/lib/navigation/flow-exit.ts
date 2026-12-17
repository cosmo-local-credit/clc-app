import type { RouterHistory } from "@tanstack/react-router";

export type FlowHistory = Pick<
  RouterHistory,
  "location" | "go" | "flush" | "subscribe" | "push" | "replace"
>;

const RECOVERY_DELAY_MS = 6_000;
type PendingExit = { recover?: () => void };

function readHistoryIndex(history: FlowHistory): number | null {
  const index = history.location.state.__TSR_index;
  return Number.isSafeInteger(index) && index >= 0 ? index : null;
}

/**
 * Discard pushed steps on completion. A receipt may exit a second time, while
 * onboarding must ignore duplicate authenticated renders until the visit ends.
 */
export function createFlowExit({ reentrant }: { reentrant: boolean }) {
  let rootIndex: number | null = null;
  let exitInProgress = false;
  let cancelPending: (() => void) | undefined;
  let pending: PendingExit | null = null;
  const listeners = new Set<() => void>();
  const setPending = (next: PendingExit | null) => {
    pending = next;
    for (const listener of listeners) listener();
  };

  const reset = () => {
    cancelPending?.();
    rootIndex = null;
    exitInProgress = false;
    if (pending) setPending(null);
  };

  return {
    subscribe(listener: () => void) {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    getPending: () => pending,
    noteRoot: (history: FlowHistory): void => {
      rootIndex ??= readHistoryIndex(history);
    },
    getRootIndex: (): number | null => rootIndex,
    isExitInProgress: (): boolean => exitInProgress,
    reset,

    exit: ({
      history,
      destination,
      replaceOnly = false,
    }: {
      history: FlowHistory;
      destination: string;
      replaceOnly?: boolean;
    }): void => {
      if (exitInProgress) return;

      const start = history.location;
      const currentIndex = readHistoryIndex(history);
      const flowRootIndex = rootIndex;
      exitInProgress = true;

      const land = (mode: "push-after-root" | "replace-from-root" | "replace-only") => {
        cancelPending?.();
        // Keep a submitted form out of the tree while the receipt route loads.
        if (pending?.recover) setPending({});
        rootIndex = null;
        if (mode !== "push-after-root") {
          history.replace(destination);
          history.flush();
        }
        // A push truncates Forward, even when the destination matches the root.
        if (mode !== "replace-only") {
          history.push(destination);
          history.flush();
        }
        if (reentrant) exitInProgress = false;
      };

      if (
        replaceOnly ||
        flowRootIndex === null ||
        currentIndex === null ||
        currentIndex < flowRootIndex
      ) {
        land("replace-only");
        return;
      }

      const targetIndex = Math.max(0, flowRootIndex - 1);
      const mode = flowRootIndex === 0 ? "replace-from-root" : "push-after-root";
      if (currentIndex === targetIndex) {
        land(mode);
        return;
      }

      // Browser traversal is asynchronous. Repeating go() before popstate can
      // queue multiple Back operations and take the tab outside the app.
      const unsubscribe = history.subscribe(({ action }) => {
        if (action.type !== "GO" || readHistoryIndex(history) !== targetIndex) {
          reset();
          return;
        }
        land(mode);
      });
      // A timeout cannot tell a slow traversal from a blocked one. Offer a
      // way forward on the original entry, never a second automatic navigation.
      const recover = () => {
        if (pending?.recover !== recover) return;
        if (history.location !== start) return reset();
        land("replace-only");
      };
      const timeout = setTimeout(() => {
        if (history.location === start) setPending({ recover });
        else reset();
      }, RECOVERY_DELAY_MS);
      cancelPending = () => {
        unsubscribe();
        clearTimeout(timeout);
        cancelPending = undefined;
      };
      setPending({});
      history.go(targetIndex - currentIndex);
      history.flush();
    },
  };
}
