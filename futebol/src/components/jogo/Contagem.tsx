"use client";

import { useSyncExternalStore } from "react";

function subscribe(callback: () => void) {
  const timer = window.setInterval(callback, 30_000);
  return () => window.clearInterval(timer);
}

/** «Começa daqui a 2 h 15 min». Só no browser (a hora do servidor não serve para isto). */
export function Contagem({ kickoff }: { kickoff: string }) {
  const bucket = useSyncExternalStore(subscribe, () => Math.floor(Date.now() / 30_000), () => null);
  if (bucket === null) return null;
  const minutes = Math.round((Date.parse(kickoff) - bucket * 30_000) / 60_000);
  if (minutes <= 0) return <span>A começar</span>;
  if (minutes < 60) return <span>Começa daqui a {minutes} min</span>;
  const hours = Math.floor(minutes / 60);
  if (hours < 48) return <span>Começa daqui a {hours} h {minutes % 60} min</span>;
  return <span>Começa daqui a {Math.floor(hours / 24)} dias</span>;
}
