export const WALLPAPER_PRESETS = ["aurora", "midnight", "champagne", "silver", "dawn", "plain"] as const;
export type WallpaperPreset = (typeof WALLPAPER_PRESETS)[number];

/** Max stored size of a custom wallpaper after client-side resize (bytes). */
export const MAX_WALLPAPER_BYTES = 1_200_000;
