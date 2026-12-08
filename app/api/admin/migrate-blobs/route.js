// Migration unique : copie l'historique (pronos, résultats, cotes de clôture, relevés) de Vercel Blob vers Netlify Blobs.
// À appeler une fois après la mise en ligne sur Netlify, avec BLOB_READ_WRITE_TOKEN (Vercel) défini temporairement :
//   /api/admin/migrate-blobs?key=VOTRE_CRON_SECRET   (relancer tant que "restant" > 0)
import { NextResponse } from "next/server";
import { storeKind } from "@/lib/store";

export const dynamic = "force-dynamic";
export const maxDuration = 26;

export async function GET(req) {
  const secret = process.env.CRON_SECRET;
  const key = new URL(req.url).searchParams.get("key") || (req.headers.get("authorization") || "").replace(/^Bearer /, "");
  if (!secret || key !== secret) return NextResponse.json({ error: "Non autorisé" }, { status: 401 });
  if (storeKind() !== "netlify") return NextResponse.json({ error: "Cette route ne sert que sur Netlify." }, { status: 400 });
  if (!process.env.BLOB_READ_WRITE_TOKEN) return NextResponse.json({ error: "Ajoutez BLOB_READ_WRITE_TOKEN (Vercel) dans les variables Netlify le temps de la migration." }, { status: 400 });
  const { list } = await import("@vercel/blob");
  const { getStore } = await import("@netlify/blobs");
  const s = getStore({ name: "fightedge", consistency: "strong" });
  const have = new Set((await s.list()).blobs.map((b) => b.key));
  const todo = [];
  let cursor;
  do {
    const r = await list({ cursor, limit: 1000 });
    for (const b of r.blobs) if (!have.has(b.pathname)) todo.push(b);
    cursor = r.hasMore ? r.cursor : undefined;
  } while (cursor);
  const t0 = Date.now();
  let copied = 0;
  // les relevés de cotes sont lourds et peu utiles une fois anciens : on copie d'abord l'historique des pronos
  todo.sort((a, b) => Number(a.pathname.startsWith("odds-snap/")) - Number(b.pathname.startsWith("odds-snap/")));
  for (let i = 0; i < todo.length && Date.now() - t0 < 18000; i += 10) {
    await Promise.all(todo.slice(i, i + 10).map(async (b) => {
      const r = await fetch(b.url, { cache: "no-store" });
      if (!r.ok) return;
      await s.set(b.pathname, await r.text(), { metadata: { at: +new Date(b.uploadedAt) } });
      copied++;
    }));
  }
  return NextResponse.json({ ok: true, copies: copied, restant: todo.length - copied, dejaPresents: have.size });
}
