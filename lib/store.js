// Stockage persistant de l'historique des pronos et des relevés de cotes. Écriture en ajout seulement :
// un fichier existant n'est jamais réécrit.
// Trois moteurs, choisis automatiquement :
//  - Netlify Blobs quand le site tourne sur Netlify (aucune clé à configurer) ;
//  - Vercel Blob si BLOB_READ_WRITE_TOKEN est défini (ancien hébergement, et source de la migration) ;
//  - un dossier local si FE_STORE_DIR est défini (développement dans VS Code).
import fs from "node:fs";
import path from "node:path";

const DIR = process.env.FE_STORE_DIR || "";
const onNetlify = () => !DIR && (!!globalThis.Netlify || !!process.env.NETLIFY_BLOBS_CONTEXT || process.env.NETLIFY === "true");
const onVercelBlob = () => !DIR && !onNetlify() && !!process.env.BLOB_READ_WRITE_TOKEN;
export const storeOn = () => !!DIR || onNetlify() || onVercelBlob();
export const storeKind = () => (DIR ? "fichiers" : onNetlify() ? "netlify" : onVercelBlob() ? "vercel" : null);
const cache = new Map(); // fichiers immuables : on ne les relit jamais

async function nStore() {
  const { getStore } = await import("@netlify/blobs");
  return getStore({ name: "fightedge", consistency: "strong" });
}

export async function putJson(pathname, data) {
  const body = JSON.stringify(data);
  if (DIR) {
    const f = path.join(DIR, pathname);
    fs.mkdirSync(path.dirname(f), { recursive: true });
    if (fs.existsSync(f)) throw new Error("Fichier déjà existant : " + pathname);
    fs.writeFileSync(f, body);
    return;
  }
  if (onNetlify()) {
    const s = await nStore();
    if (await s.getMetadata(pathname)) throw new Error("Fichier déjà existant : " + pathname);
    await s.set(pathname, body, { metadata: { at: Date.now() } });
    return;
  }
  if (!onVercelBlob()) throw new Error("Stockage non configuré");
  const { put } = await import("@vercel/blob");
  await put(pathname, body, { access: "public", addRandomSuffix: false, allowOverwrite: false, contentType: "application/json" });
}

// Liste des fichiers sous un préfixe : [{ name, at }] (at = date d'écriture en ms quand elle est connue)
export async function listKeys(prefix) {
  if (DIR) {
    const root = path.join(DIR, prefix);
    const walk = (d) => (fs.existsSync(d) ? fs.readdirSync(d, { withFileTypes: true }).flatMap((e) => (e.isDirectory() ? walk(path.join(d, e.name)) : [path.join(d, e.name)])) : []);
    return walk(root).sort().map((f) => ({ name: path.relative(DIR, f), at: fs.statSync(f).mtimeMs }));
  }
  if (onNetlify()) {
    const s = await nStore();
    const { blobs } = await s.list({ prefix });
    return blobs.map((b) => ({ name: b.key, at: null })).sort((a, b) => a.name.localeCompare(b.name));
  }
  if (!onVercelBlob()) return [];
  const { list } = await import("@vercel/blob");
  let cursor;
  const files = [];
  do {
    const r = await list({ prefix, cursor, limit: 1000 });
    files.push(...r.blobs);
    cursor = r.hasMore ? r.cursor : undefined;
  } while (cursor);
  for (const f of files) cache.set("url:" + f.pathname, f.url);
  return files.map((f) => ({ name: f.pathname, at: +new Date(f.uploadedAt) })).sort((a, b) => a.name.localeCompare(b.name));
}

export async function getJson(name) {
  if (cache.has(name)) return cache.get(name);
  let data = null;
  if (DIR) data = JSON.parse(fs.readFileSync(path.join(DIR, name), "utf8"));
  else if (onNetlify()) data = await (await nStore()).get(name, { type: "json" });
  else if (onVercelBlob()) {
    let url = cache.get("url:" + name);
    if (!url) { const { head } = await import("@vercel/blob"); url = (await head(name)).url; }
    const r = await fetch(url, { cache: "no-store" });
    if (!r.ok) throw new Error("Lecture impossible : " + name);
    data = await r.json();
  }
  if (data != null) cache.set(name, data);
  return data;
}

export async function listJson(prefix) {
  const keys = await listKeys(prefix);
  const out = [];
  for (let i = 0; i < keys.length; i += 12) {
    const part = await Promise.all(keys.slice(i, i + 12).map(async (k) => ({ name: k.name, data: await getJson(k.name) })));
    out.push(...part);
  }
  return out;
}

// Relevés de cotes (secours quand la source tombe ou que le quota est atteint).
// Le nom contient l'heure inversée : le plus récent arrive en premier dans l'ordre alphabétique.
const SNAP = "odds-snap/";
const snapTime = (name) => { const m = /(\d{13})\.json$/.exec(name); return m ? 9999999999999 - Number(m[1]) : null; };
let lastSnap = 0;
export async function saveSnapshot(data, force = false) {
  if (!storeOn() || (!force && Date.now() - lastSnap < 20 * 60e3)) return;
  lastSnap = Date.now();
  try { await putJson(SNAP + String(9999999999999 - Date.now()).padStart(13, "0") + ".json", data); } catch {}
}
// Relevés avec leur âge, du plus récent au plus ancien
export async function listSnapshots() {
  try { return (await listKeys(SNAP)).map((k) => ({ name: k.name, at: snapTime(k.name) ?? k.at })).filter((k) => k.at).sort((a, b) => b.at - a.at); }
  catch { return []; }
}
export async function latestSnapshot() {
  try { const s = (await listSnapshots())[0]; return s ? await getJson(s.name) : null; }
  catch { return null; }
}
