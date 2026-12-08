// Mouvement des cotes : on compare la probabilité actuelle (marge retirée) à celle d'un relevé plus ancien (24 à 72 h).
// Sur 4 saisons d'historique, suivre une cote qui baisse d'au moins 3 points avant le match a rapporté +6 % :
// la baisse traduit une information (composition, blessure, suspension) que le marché a intégrée.
import { STEAM_MIN } from "./learned.js";
import { listSnapshots, getJson } from "./store.js";

async function oldSnapshot() {
  const g = globalThis.__steamSnap;
  if (g && Date.now() - g.at < 30 * 60e3) return g.data;
  let data = null;
  try {
    const now = Date.now();
    const old = (await listSnapshots()).filter((x) => now - x.at >= 20 * 3600e3 && now - x.at <= 72 * 3600e3).pop();
    if (old) data = await getJson(old.name);
  } catch {}
  globalThis.__steamSnap = { at: Date.now(), data };
  return data;
}

export async function attachSteam(matches) {
  const snap = await oldSnapshot();
  if (!snap?.matches?.length) return matches;
  const prev = new Map(snap.matches.map((m) => [m.id, m]));
  const age = snap.fetchedAt ? Math.round((Date.now() - +new Date(snap.fetchedAt)) / 3600e3) : null;
  for (const m of matches) {
    const p = prev.get(m.id);
    if (!p?.outcomes) continue;
    const moves = [];
    for (const o of m.outcomes || []) {
      const q = p.outcomes.find((x) => x.name === o.name);
      if (o.prob == null || q?.prob == null) continue;
      const d = o.prob - q.prob;
      if (Math.abs(d) >= STEAM_MIN) moves.push({ name: o.name, from: q.best?.odds || null, to: o.best?.odds || null, d });
    }
    if (moves.length) m.steam = { hours: age, moves };
  }
  return matches;
}
// Mouvement concernant une issue précise (nom tel qu'affiché dans outcomes)
export const steamOf = (m, name) => m.steam?.moves?.find((x) => x.name === name) || null;
