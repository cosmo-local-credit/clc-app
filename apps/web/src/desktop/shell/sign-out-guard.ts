import { createContext, type RefObject } from "react";

// Signing out unmounts the private editor before a router blocker can ask
// whether to discard its draft. Let the mounted editor ask before teardown.
export type SignOutGuard = (signOut: () => void) => void;
export const SignOutGuardContext = createContext<RefObject<SignOutGuard | null> | null>(null);
