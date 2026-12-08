// Tâche planifiée Netlify (remplace les crons Vercel) : rafraîchit les cotes, enregistre les pronos et règle les résultats,
// tous les jours à 6 h et 19 h UTC.
export default async (req, context) => {
  const base = context?.site?.url || process.env.URL;
  const secret = process.env.CRON_SECRET;
  if (!base || !secret) { console.log("refresh-cron : URL du site ou CRON_SECRET manquant"); return; }
  const r = await fetch(`${base}/api/cron/refresh`, { headers: { authorization: `Bearer ${secret}` } });
  console.log("refresh-cron", r.status, (await r.text()).slice(0, 300));
};

export const config = { schedule: "0 6,19 * * *" };
