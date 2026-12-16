import { Trans } from "@lingui/react/macro";
import { type ReactNode, useEffect, useSyncExternalStore } from "react";

import { Button } from "#/components/ui/button";
import { Spinner } from "#/components/ui/spinner";
import type { createFlowExit } from "#/lib/navigation/flow-exit";

type Flow = Pick<ReturnType<typeof createFlowExit>, "getPending" | "subscribe" | "reset">;

/** One visit spans the form steps and both layouts. Only navigation state is discarded. */
export function FlowExitBoundary({ flow, children }: { flow: Flow; children: ReactNode }) {
  const pending = useSyncExternalStore(flow.subscribe, flow.getPending, () => null);
  useEffect(() => flow.reset, [flow]);
  if (!pending) return children;

  return (
    <div className="flex items-center gap-3 p-6">
      {pending.recover ? (
        <Button type="button" tap onClick={pending.recover}>
          <Trans>Continue</Trans>
        </Button>
      ) : (
        <span role="status" className="flex items-center gap-2 text-sm">
          <Spinner />
          <Trans>Loading…</Trans>
        </span>
      )}
    </div>
  );
}
