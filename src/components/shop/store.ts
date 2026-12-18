"use client";

import { useSyncExternalStore } from "react";
import type { Cart } from "@/server/cart";

/**
 * Tiny client store shared by the header, product page, cards and drawer.
 * Server data seeds it (CartHydrator / WishlistHydrator); server actions remain
 * the source of truth and their results overwrite optimistic values.
 */
type State = {
  cart: Cart;
  cartReady: boolean;
  drawerOpen: boolean;
  wishlist: number[];
  signedIn: boolean;
  compare: number[];
};

export const COMPARE_MAX = 4;
const COMPARE_KEY = "maison:compare";

let state: State = {
  cart: { lines: [], count: 0, subtotalMnt: 0 },
  cartReady: false,
  drawerOpen: false,
  wishlist: [],
  signedIn: false,
  compare: [],
};
const listeners = new Set<() => void>();

export function setStore(patch: Partial<State> | ((s: State) => Partial<State>)) {
  state = { ...state, ...(typeof patch === "function" ? patch(state) : patch) };
  listeners.forEach((l) => l());
}

export function getStore() {
  return state;
}

function subscribe(l: () => void) {
  listeners.add(l);
  return () => listeners.delete(l);
}

const serverSnapshot = state;
export function useStore<T>(select: (s: State) => T): T {
  return useSyncExternalStore(
    subscribe,
    () => select(state),
    () => select(serverSnapshot),
  );
}

// ─── Compare (localStorage, max 4) ──────────────────────────────────────────
export function loadCompare() {
  try {
    const raw = JSON.parse(localStorage.getItem(COMPARE_KEY) ?? "[]");
    const ids = Array.isArray(raw) ? raw.filter((n) => Number.isInteger(n) && n > 0).slice(0, COMPARE_MAX) : [];
    setStore({ compare: ids });
  } catch {
    setStore({ compare: [] });
  }
}

export function setCompare(ids: number[]) {
  const next = [...new Set(ids)].slice(0, COMPARE_MAX);
  setStore({ compare: next });
  try {
    localStorage.setItem(COMPARE_KEY, JSON.stringify(next));
  } catch {
    /* storage disabled — keep in memory */
  }
}
