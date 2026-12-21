"use client";

import { useCallback, useSyncExternalStore } from "react";
import { THEME_KEY } from "./tema";

/**
 * Preferências guardadas neste dispositivo (funcionam sem conta, secção 5.10).
 * Quando houver contas (Fase 5), sincronizam-se ao entrar, sem perder nada na fusão.
 */

export type ThemePreference = "auto" | "claro" | "escuro";

export interface FavoriteItem {
  type: "team" | "competition" | "match";
  id: string;
  slug: string;
  name: string;
}

export const KEYS = {
  theme: THEME_KEY,
  favorites: "relvado:favoritos",
  noSpoilers: "relvado:sem-spoilers",
  collapsed: "relvado:grupos-fechados",
  recentSearches: "relvado:pesquisas-recentes",
  competitionOrder: "relvado:ordem-competicoes",
} as const;

const EVENT = "relvado:preferencias";

function read<T>(key: string, fallback: T): T {
  if (typeof window === "undefined") return fallback;
  try {
    const raw = window.localStorage.getItem(key);
    return raw === null ? fallback : (JSON.parse(raw) as T);
  } catch {
    return fallback;
  }
}

export function writePreference<T>(key: string, value: T): void {
  try {
    window.localStorage.setItem(key, JSON.stringify(value));
  } catch {
    // Armazenamento cheio ou bloqueado: a preferência fica só nesta sessão.
  }
  window.dispatchEvent(new CustomEvent(EVENT, { detail: key }));
}

function subscribe(callback: () => void): () => void {
  const onStorage = () => callback();
  window.addEventListener("storage", onStorage);
  window.addEventListener(EVENT, onStorage);
  return () => {
    window.removeEventListener("storage", onStorage);
    window.removeEventListener(EVENT, onStorage);
  };
}

// useSyncExternalStore exige o mesmo objeto enquanto o valor não muda.
const snapshots = new Map<string, { raw: string | null; value: unknown }>();

function snapshot<T>(key: string, fallback: T): T {
  if (typeof window === "undefined") return fallback;
  let raw: string | null = null;
  try {
    raw = window.localStorage.getItem(key);
  } catch {
    raw = null;
  }
  const cached = snapshots.get(key);
  if (cached && cached.raw === raw) return cached.value as T;
  const value = raw === null ? fallback : read<T>(key, fallback);
  snapshots.set(key, { raw, value });
  return value;
}

export function usePreference<T>(key: string, fallback: T): [T, (value: T) => void] {
  const value = useSyncExternalStore(
    subscribe,
    () => snapshot(key, fallback),
    () => fallback,
  );
  const set = useCallback((next: T) => writePreference(key, next), [key]);
  return [value, set];
}

const NO_FAVORITES: FavoriteItem[] = [];

export function useFavorites(): {
  favorites: FavoriteItem[];
  isFavorite: (type: FavoriteItem["type"], id: string) => boolean;
  toggle: (item: FavoriteItem) => void;
} {
  const [favorites, setFavorites] = usePreference<FavoriteItem[]>(KEYS.favorites, NO_FAVORITES);
  const isFavorite = useCallback(
    (type: FavoriteItem["type"], id: string) => favorites.some((f) => f.type === type && f.id === id),
    [favorites],
  );
  const toggle = useCallback(
    (item: FavoriteItem) => {
      const exists = favorites.some((f) => f.type === item.type && f.id === item.id);
      setFavorites(exists ? favorites.filter((f) => !(f.type === item.type && f.id === item.id)) : [...favorites, item]);
    },
    [favorites, setFavorites],
  );
  return { favorites, isFavorite, toggle };
}

const NO_STRINGS: string[] = [];

const isStringList = (value: unknown): value is string[] => Array.isArray(value) && value.every((x) => typeof x === "string");

/** Pesquisas recentes guardadas neste dispositivo (um valor estranho no armazenamento conta como nenhuma). */
export function useRecentSearches(): [string[], (value: string[]) => void] {
  const [stored, setStored] = usePreference<unknown>(KEYS.recentSearches, NO_STRINGS);
  return [isStringList(stored) ? stored : NO_STRINGS, setStored];
}

/** Ordem das competições escolhida no perfil (ids); nula quando não há escolha. */
export function useCompetitionOrder(): [string[] | null, (value: string[] | null) => void] {
  const [stored, setStored] = usePreference<unknown>(KEYS.competitionOrder, null);
  return [isStringList(stored) && stored.length > 0 ? stored : null, setStored];
}

/** Lê uma lista de textos guardada, fora do React (vazia se não existir ou for estranha). */
export function readStringList(key: string): string[] {
  try {
    const raw = window.localStorage.getItem(key);
    const value: unknown = raw ? JSON.parse(raw) : null;
    return isStringList(value) ? value : NO_STRINGS;
  } catch {
    return NO_STRINGS;
  }
}

export function applyTheme(preference: ThemePreference): void {
  const dark = preference === "escuro" || (preference === "auto" && window.matchMedia("(prefers-color-scheme: dark)").matches);
  document.documentElement.dataset.theme = dark ? "dark" : "light";
}
