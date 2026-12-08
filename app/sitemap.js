import { SITE_URL } from "@/lib/site";
export default function sitemap() {
  const base = SITE_URL;
  return ["", "/pronos", "/live", "/methode"].map((p) => ({ url: base + p, lastModified: new Date() }));
}
