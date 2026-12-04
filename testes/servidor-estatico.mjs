// Servidor exclusivo dos testes: reproduz filesystem primeiro e fallback SPA.
// Não faz parte do frontend publicado nem oferece APIs.
import { createServer } from "node:http";
import { readFile, stat } from "node:fs/promises";
import { resolve, sep, extname } from "node:path";
import assert from "node:assert/strict";

const pasta = resolve(process.argv[2]);
const porta = Number(process.argv[3]);
const configuracao = JSON.parse(await readFile("frontend/vercel.json", "utf8"));
assert.deepEqual(configuracao.rewrites, [{ source: "/(.*)", destination: "/index.html" }]);
const tipos = { ".html": "text/html", ".js": "text/javascript", ".css": "text/css", ".svg": "image/svg+xml", ".png": "image/png", ".webp": "image/webp", ".json": "application/json" };

createServer(async (req, res) => {
  try {
    const pathname = decodeURIComponent(new URL(req.url, "http://127.0.0.1").pathname);
    let arquivo = resolve(pasta, "." + pathname);
    if (!arquivo.startsWith(pasta + sep) && arquivo !== pasta) {
      res.writeHead(403).end(); return;
    }
    if (!(await stat(arquivo).catch(() => null))?.isFile()) arquivo = resolve(pasta, "index.html");
    const conteudo = await readFile(arquivo);
    res.writeHead(200, { "Content-Type": (tipos[extname(arquivo)] || "application/octet-stream") + "; charset=utf-8", "Cache-Control": "no-store" });
    res.end(conteudo);
  } catch { res.writeHead(500).end("Falha no servidor de testes."); }
}).listen(porta, "127.0.0.1");
