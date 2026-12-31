/** Opened as an app: from the phone's home screen, or from the Android app. */
export const inApp = () => ["standalone", "minimal-ui", "fullscreen"].some(mode => window.matchMedia(`(display-mode: ${mode})`).matches) || document.referrer.startsWith("android-app://");
