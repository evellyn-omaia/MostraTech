import test from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { readFile, readdir } from "node:fs/promises";

test("build de produção recusa ativação de emuladores", () => {
  const resultado = spawnSync(process.execPath, ["frontend/node_modules/vite/bin/vite.js", "build", "frontend", "--mode", "production"], {
    env: { ...process.env, VITE_USE_EMULATORS: "true" }, encoding: "utf8", windowsHide: true,
  });
  assert.notEqual(resultado.status, 0);
  assert.match(resultado.stderr + resultado.stdout, /Build de produção exige VITE_USE_EMULATORS=false/);
});

test("artefato publicado não conecta a emuladores e conserva o fallback SPA", async () => {
  const vercel = JSON.parse(await readFile("frontend/vercel.json", "utf8"));
  assert.deepEqual(vercel, { rewrites: [{ source: "/(.*)", destination: "/index.html" }] });
  const assets = await readdir("frontend/dist/assets");
  assert.ok(assets.some(nome => nome.endsWith(".js")));
  for (const nome of assets.filter(nome => nome.endsWith(".js"))) {
    const js = await readFile(`frontend/dist/assets/${nome}`, "utf8");
    assert.ok(!js.includes("http://127.0.0.1:9099"), "Auth Emulator não pode estar conectado no bundle publicado.");
    assert.ok(!js.includes("http://127.0.0.1:9000"), "Database Emulator não pode estar conectado no bundle publicado.");
  }
});
