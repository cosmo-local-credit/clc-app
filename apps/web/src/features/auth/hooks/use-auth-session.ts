import { useMutation } from "@tanstack/react-query";
import { authClient } from "#/lib/api/auth";

export function useBackendLogout() {
  return useMutation({ networkMode: "always", mutationFn: (id?: string) => authClient.logout(id) });
}
