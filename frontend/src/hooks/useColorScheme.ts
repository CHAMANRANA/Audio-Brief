import { useSyncExternalStore } from "react";
import { getAppliedTheme, subscribeTheme, type AppliedTheme } from "../utils/theme";

// Current Bootstrap theme ("light" | "dark") as applied to <html data-bs-theme>.
export function useColorScheme(): AppliedTheme {
    return useSyncExternalStore(subscribeTheme, getAppliedTheme);
}
