/**
 * The design-system values a chat card uses. A card runs in its own frame and loads nothing from the network, so it
 * cannot use the app's style sheet: these are copied from design-system/build/tokens.css, and a test checks that
 * every one still matches it.
 */
export const CARD_TOKENS = {
  light: {
    "color-surface-default": "#FFFFFF",
    "color-surface-sunken": "#EEF1F5",
    "color-text-primary": "#161B23",
    "color-text-secondary": "#3D4655",
    "color-text-link": "#152D4E",
    "color-border-default": "#DDE2EA",
    "color-border-strong": "#6B7585",
    "color-status-success-subtle": "#D8F5DB",
    "color-status-warning-subtle": "#FDE4CA",
    "color-status-info-subtle": "#CDE0FF",
    "color-text-success-on-light": "#004017",
    "color-text-warning-on-light": "#4A2C00",
    "color-text-info-on-light": "#001F59",
    "color-action-primary": "#1E3A5F",
    "color-text-on-action": "#FFFFFF",
  },
  dark: {
    "color-surface-default": "#161B23",
    "color-surface-sunken": "#06090E",
    "color-text-primary": "#F7F8FA",
    "color-text-secondary": "#DDE2EA",
    "color-text-link": "#C8D5E5",
    "color-border-default": "#3D4655",
    "color-border-strong": "#969FAD",
    "color-status-success-subtle": "#013218",
    "color-status-warning-subtle": "#3B2800",
    "color-status-info-subtle": "#14294B",
    "color-text-success-on-dark": "#D8F5DB",
    "color-text-warning-on-dark": "#FDE4CA",
    "color-text-info-on-dark": "#CDE0FF",
    "color-action-primary": "#ACBDD5",
    "color-text-on-action": "#161B23",
  },
} as const;

export const CARD_FONT = "Inter, system-ui, sans-serif";
