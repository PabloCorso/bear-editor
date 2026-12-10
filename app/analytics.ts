export const analyticsWebsiteId = import.meta.env.VITE_UMAMI_WEBSITE_ID;
export const analyticsScriptUrl =
  import.meta.env.VITE_UMAMI_SCRIPT_URL || "https://cloud.umami.is/script.js";
export const analyticsPlatform =
  import.meta.env.VITE_BEAR_DESKTOP === "1" ? "desktop" : "web";
export const analyticsDomains =
  analyticsPlatform === "desktop"
    ? "bear-editor.invalid"
    : "beareditor.com,www.beareditor.com";
export const analyticsEnabled =
  import.meta.env.PROD && Boolean(analyticsWebsiteId);

// Umami resolves the named hook before sending automatic pageviews and events.
export const analyticsBeforeSendScript = `
window.bearEditorAnalyticsBeforeSend = (_type, payload) => {
  const redactInvite = (value) => {
    if (!value) return value;
    const match = value.match(/^(https?:\\/\\/(?:www\\.)?beareditor\\.com)?\\/room\\//i);
    return match ? (match[1] || '') + '/room' : value;
  };
  return {
    ...payload,
    url: redactInvite(payload.url),
    referrer: redactInvite(payload.referrer),
  };
};`;

type AnalyticsEvent =
  | "first_edit"
  | "playtest_started"
  | "level_saved"
  | "level_opened"
  | "level_created"
  | "level_folder_set"
  | "collaboration_room_opened"
  | "collaboration_room_shared"
  | "collaboration_shared_edit";

declare global {
  interface Window {
    umami?: { track: (event: AnalyticsEvent) => Promise<unknown> | void };
  }
}

let hasTrackedFirstEdit = false;

export function trackEvent(event: AnalyticsEvent): boolean {
  if (
    !analyticsEnabled ||
    typeof window === "undefined" ||
    !analyticsDomains.split(",").includes(window.location.hostname) ||
    !window.umami
  ) {
    return false;
  }

  try {
    // Analytics must never interrupt editing, even if a request fails.
    void Promise.resolve(window.umami.track(event)).catch(() => {});
    return true;
  } catch {
    return false;
  }
}

export function trackFirstEdit() {
  if (!hasTrackedFirstEdit) {
    hasTrackedFirstEdit = trackEvent("first_edit");
  }
}
