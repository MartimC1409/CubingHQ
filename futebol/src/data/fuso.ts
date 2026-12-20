import "server-only";
import { cookies } from "next/headers";
import { APP } from "@/config/app";
import { TIME_ZONE_COOKIE } from "@/lib/tema";

/** Fuso escolhido no perfil (cookie), validado; por omissão, Portugal continental. */
export async function getTimeZone(): Promise<string> {
  const value = (await cookies()).get(TIME_ZONE_COOKIE)?.value;
  return APP.timeZones.some((t) => t.id === value) ? (value as string) : APP.defaultTimeZone;
}
