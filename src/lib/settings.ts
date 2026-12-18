import "server-only";
import { db } from "@/lib/db";
import { DEFAULT_SETTINGS, type SettingKey } from "@/lib/settings-defaults";

export type Settings = { -readonly [K in SettingKey]: (typeof DEFAULT_SETTINGS)[K] extends number ? number : (typeof DEFAULT_SETTINGS)[K] extends boolean ? boolean : string };

/** All business settings, DB values over defaults. The single source for KPI/report rules. */
export async function getSettings(): Promise<Settings> {
  const rows = await db.appSetting.findMany();
  const out = { ...DEFAULT_SETTINGS } as Record<string, unknown>;
  for (const r of rows) if (r.key in out) out[r.key] = r.value;
  return out as Settings;
}
