const THEME_STORAGE_KEY = "selfcrypt-theme";

export function initializeThemePreference(selector, root, storage) {
  let theme = "dark";

  try {
    theme = storage.getItem(THEME_STORAGE_KEY) === "light" ? "light" : "dark";
  } catch {
    theme = "dark";
  }

  root.dataset.theme = theme;
  selector.value = theme;
  selector.addEventListener("change", () => {
    const nextTheme = selector.value === "light" ? "light" : "dark";
    root.dataset.theme = nextTheme;

    try {
      storage.setItem(THEME_STORAGE_KEY, nextTheme);
    } catch {
      // The selected theme still applies for this page session.
    }
  });
}
