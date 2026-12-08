// Adresse publique du site (Netlify fournit URL ; SITE_URL permet d'imposer un nom de domaine).
export const SITE_URL = (process.env.SITE_URL || process.env.URL || "https://fightedge.netlify.app").replace(/\/$/, "");
