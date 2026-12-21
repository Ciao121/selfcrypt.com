const THEME_STORAGE_KEY = "selfcrypt-theme";

export function initializeThemePreference(switchControl, root, storage) {
  let theme = "dark";

  try {
    theme = storage.getItem(THEME_STORAGE_KEY) === "light" ? "light" : "dark";
  } catch {
    theme = "dark";
  }

  applyTheme(theme);

  switchControl.addEventListener("click", () => {
    const nextTheme =
      switchControl.getAttribute("aria-checked") === "true" ? "dark" : "light";
    applyTheme(nextTheme);

    try {
      storage.setItem(THEME_STORAGE_KEY, nextTheme);
    } catch {
      // The selected theme still applies for this page session.
    }
  });

  function applyTheme(nextTheme) {
    root.dataset.theme = nextTheme;
    switchControl.setAttribute(
      "aria-checked",
      nextTheme === "light" ? "true" : "false",
    );
  }
}
