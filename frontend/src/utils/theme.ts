// Theme handling for Bootstrap 5.3+.
// "system" mode is delegated to bootstrap-auto-dark-mode (it follows
// prefers-color-scheme); "light" and "dark" are set directly on <html>.
import "bootstrap-auto-dark-mode/src/bootstrap-auto-dark-mode.js";

export type ThemePreference = "system" | "light" | "dark";

const STORAGE_KEY = "audiobrief-theme";
const media = window.matchMedia("(prefers-color-scheme: dark)");

function systemTheme(): "light" | "dark" {
    return media.matches ? "dark" : "light";
}

export function getThemePreference(): ThemePreference {
    const saved = localStorage.getItem(STORAGE_KEY);
    return saved === "light" || saved === "dark" ? saved : "system";
}

function applyTheme(preference: ThemePreference) {
    document.documentElement.setAttribute(
        "data-bs-theme",
        preference === "system" ? systemTheme() : preference,
    );
}

export function setThemePreference(preference: ThemePreference) {
    if (preference === "system") {
        localStorage.removeItem(STORAGE_KEY);
    } else {
        localStorage.setItem(STORAGE_KEY, preference);
    }
    applyTheme(preference);
}

// bootstrap-auto-dark-mode keeps following the system theme once it started in
// "auto" mode, so re-apply a manual light/dark choice if it gets overwritten.
new MutationObserver(() => {
    const preference = getThemePreference();
    if (
        preference !== "system" &&
        document.documentElement.getAttribute("data-bs-theme") !== preference
    ) {
        document.documentElement.setAttribute("data-bs-theme", preference);
    }
}).observe(document.documentElement, { attributes: true, attributeFilter: ["data-bs-theme"] });

media.addEventListener("change", () => {
    if (getThemePreference() === "system") applyTheme("system");
});

applyTheme(getThemePreference());
