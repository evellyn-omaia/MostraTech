import { PREDIOS } from "../contratos/mostra";
export function enderecoPublico(base: string, predio: string) {
  try {
    const url = new URL(base);
    if (
      !PREDIOS.some(id => id === predio) ||
      url.protocol !== "https:" || url.username || url.password ||
      /-git-[a-z0-9-]+\.vercel\.app$/i.test(url.hostname) ||
      url.hostname === "localhost" ||
      url.hostname === "127.0.0.1" ||
      url.hostname === "[::1]" ||
      url.hostname.endsWith(".localhost")
    )
      return "";
    url.pathname = "/";
    url.search = "";
    url.hash = "";
    url.searchParams.set("predio", predio);
    return url.toString();
  } catch {
    return "";
  }
}
