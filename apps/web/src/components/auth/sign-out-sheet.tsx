import { Trans, useLingui } from "@lingui/react/macro";
import { RiLogoutBoxRLine } from "react-icons/ri";
import { Button } from "#/components/ui/button";
import { SettingsSheet } from "#/components/ui/settings-sheet";

export function SignOutSheet({
  open,
  setOpen,
  onSignOut,
}: {
  open: boolean;
  setOpen: (open: boolean) => void;
  onSignOut: () => void;
}) {
  const { t } = useLingui();
  return (
    <SettingsSheet
      open={open}
      onOpenChange={setOpen}
      title={t`Sign out?`}
      footer={
        <>
          <Button
            variant="destructive"
            tap
            className="w-full"
            onClick={() => {
              setOpen(false);
              onSignOut();
            }}
          >
            <RiLogoutBoxRLine aria-hidden="true" />
            <Trans>Sign out</Trans>
          </Button>
          <Button variant="outline" tap className="w-full" onClick={() => setOpen(false)}>
            <Trans>Cancel</Trans>
          </Button>
        </>
      }
    >
      <p className="text-sm">
        <Trans>You’ll need your sign-in card or passkey to sign back in.</Trans>
      </p>
    </SettingsSheet>
  );
}
