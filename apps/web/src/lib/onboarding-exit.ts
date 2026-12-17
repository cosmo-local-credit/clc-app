import { isOnboardingPath } from "#/components/auth/redirect";
import { createFlowExit, type FlowHistory } from "#/lib/navigation/flow-exit";
import type { OnboardingStep } from "#/lib/onboarding-search";

/** Keep the signup stack and outstanding traversal local to this route visit. */
export function createOnboardingExit() {
  const flow = createFlowExit({ reentrant: false });

  return {
    ...flow,
    exit({ history, step, dest }: { history: FlowHistory; step: OnboardingStep; dest: string }) {
      // The desktop shell can remount the outgoing route after landing.
      const { pathname, state } = history.location;
      if (!isOnboardingPath(pathname)) return;

      // Only a multi-step signup has entries to discard. A returning user or
      // restored session replaces the current entry without visiting its referrer.
      const completingSignup = step === "card" || step === "save" || step === "link";
      flow.exit({
        history,
        destination: dest,
        replaceOnly: !completingSignup || state.__TSR_index === flow.getRootIndex(),
      });
    },
  };
}
