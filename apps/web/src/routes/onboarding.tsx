import { createFileRoute, useRouter } from "@tanstack/react-router";
import { lazy, Suspense, useEffect, useState } from "react";

import { FlowExitBoundary } from "#/components/navigation/flow-exit-boundary";
import { LayoutSwitch } from "#/desktop/switch";
import { useAuthStatus } from "#/features/auth/hooks/use-auth-status";
import { OnboardingSessionProvider } from "#/features/onboarding/state/onboarding-session";
import { LandingPage } from "#/features/onboarding/ui/landing-page";
import { SignInPage } from "#/features/onboarding/ui/sign-in-page";
import { createOnboardingExit } from "#/lib/onboarding-exit";
import { parseOnboardingSearch } from "#/lib/onboarding-search";

const OnboardingFlow = lazy(() =>
  import("#/features/onboarding/ui/onboarding-flow").then((module) => ({
    default: module.OnboardingFlow,
  })),
);
const OnboardingDesk = lazy(() =>
  import("#/desktop/onboarding/onboarding-desk").then((module) => ({
    default: module.OnboardingDesk,
  })),
);

export const Route = createFileRoute("/onboarding")({
  validateSearch: (search: Record<string, unknown>) => parseOnboardingSearch(search),
  component: OnboardingRoutePage,
});

function OnboardingRoutePage() {
  const auth = useAuthStatus();
  const { redirect, step } = Route.useSearch();
  const { history } = useRouter();
  const [onboarding] = useState(createOnboardingExit);
  const entry = history.location;
  const signedInAddress = auth.isAuthenticated ? auth.address : undefined;

  useEffect(() => {
    onboarding.noteRoot(history);
  }, [history, onboarding]);

  // All sign-in methods finish here, after the session matches the wallet.
  useEffect(() => {
    if (!signedInAddress || history.location !== entry) return;
    onboarding.exit({ history, step, dest: redirect ?? "/" });
    return onboarding.reset;
  }, [signedInAddress, history, entry, step, redirect, onboarding]);

  const mobile =
    step === "welcome" ? (
      <LandingPage redirectTo={redirect} />
    ) : step === "signin" ? (
      <SignInPage redirectTo={redirect} />
    ) : (
      <Suspense fallback={<OnboardingFallback />}>
        <OnboardingFlow step={step} redirectTo={redirect} />
      </Suspense>
    );
  // The session sits above the switch: both views run one signup, and a layout
  // switch must not drop it.
  return (
    <FlowExitBoundary flow={onboarding}>
      {auth.isLoading || auth.isAuthenticated ? (
        <OnboardingFallback />
      ) : (
        <OnboardingSessionProvider step={step}>
          <LayoutSwitch
            mobile={mobile}
            desktop={<OnboardingDesk step={step} redirectTo={redirect} />}
          />
        </OnboardingSessionProvider>
      )}
    </FlowExitBoundary>
  );
}

function OnboardingFallback() {
  return <div className="min-h-[100svh] bg-background" />;
}
