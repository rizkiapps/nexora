/**
 * Official product identity. Lives in code (not the database), so it cannot be
 * changed from the application by any user. Changing it requires a code change.
 */
export const APP_INFO = Object.freeze({
  name: "NEXORA",
  fullName: "Retail Intelligence & Management System",
  tagline: "See Performance. Build Excellence.",
  creator: "Rizki Ardiansyah",
  copyrightYear: 2026,
});

/**
 * Version of the running build: package.json version, injected at build time by
 * next.config.ts, plus the deployed commit when the host provides it (Vercel).
 */
export function appVersion() {
  const version = process.env.NEXT_PUBLIC_APP_VERSION ?? "0.0.0";
  const commit = process.env.NEXT_PUBLIC_APP_COMMIT || "";
  const builtAt = process.env.NEXT_PUBLIC_APP_BUILT_AT || "";
  return { version, commit: commit.slice(0, 7), builtAt };
}
