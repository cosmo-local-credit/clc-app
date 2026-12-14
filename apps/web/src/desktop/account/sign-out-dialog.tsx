import { Trans } from "@lingui/react/macro";
import { Button } from "#/components/ui/button";
import {
  DialogBackdrop,
  DialogContent,
  DialogPortal,
  DialogRoot,
  DialogTitle,
} from "#/components/ui/dialog";

export function SignOutDialog({
  confirming,
  setConfirming,
  signOut,
}: {
  confirming: boolean;
  setConfirming: (open: boolean) => void;
  signOut: () => void;
}) {
  return (
    <DialogRoot open={confirming} onOpenChange={setConfirming}>
      <DialogPortal>
        <DialogBackdrop />
        <DialogContent className="rounded-none border border-border bg-card shadow-none">
          <DialogTitle>
            <Trans>Sign out?</Trans>
          </DialogTitle>
          <p className="mt-3 text-sm">
            <Trans>You’ll need your sign-in card or passkey to sign back in.</Trans>
          </p>
          <div className="mt-6 flex gap-2">
            <Button variant="outline" className="flex-1" onClick={() => setConfirming(false)}>
              <Trans>Cancel</Trans>
            </Button>
            <Button
              variant="destructive"
              className="flex-1"
              onClick={() => {
                setConfirming(false);
                signOut();
              }}
            >
              <Trans>Sign out</Trans>
            </Button>
          </div>
        </DialogContent>
      </DialogPortal>
    </DialogRoot>
  );
}
