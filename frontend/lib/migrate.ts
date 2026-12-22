/** One-time move of saved data from the old product name (`pathfinder.*` keys) to `degreebuddy.*`. Runs on import, client only. */
if (typeof window !== "undefined") {
  try {
    const old = Object.keys(localStorage).filter((k) => k.startsWith("pathfinder."));
    for (const k of old) {
      const next = "degreebuddy." + k.slice("pathfinder.".length);
      if (localStorage.getItem(next) === null) localStorage.setItem(next, localStorage.getItem(k) ?? "");
      localStorage.removeItem(k);
    }
  } catch { /* private mode: nothing to migrate */ }
}
export {};
