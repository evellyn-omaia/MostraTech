import { chromium, expect } from "../frontend/node_modules/@playwright/test/index.mjs";
import { spawn } from "node:child_process";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import assert from "node:assert/strict";
assert.ok(process.env.FIREBASE_EMULATOR_HUB, "Execute em emulators:exec com projeto demo.");
const projeto = "demo-amostratec-test", origem = "http://127.0.0.1:5183", senha = "senha-teste-123";
const auth = "http://127.0.0.1:9099/identitytoolkit.googleapis.com/v1";
async function conta(nome) {
  const email = `${nome}-${Date.now()}@example.test`;
  const resposta = await fetch(`${auth}/accounts:signUp?key=fake`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ email, password: senha, returnSecureToken: true }) });
  assert.equal(resposta.status, 200);
  const conta = await resposta.json();
  const atualizar = await fetch(`${auth}/projects/${projeto}/accounts:update`, { method: "POST", headers: { "Content-Type": "application/json", Authorization: "Bearer owner" }, body: JSON.stringify({ localId: conta.localId, emailVerified: true }) });
  assert.equal(atualizar.status, 200);
  return { ...conta, email };
}
async function db(caminho, body, method = "PUT") {
  const r = await fetch(`http://127.0.0.1:9000/${caminho}.json?ns=${projeto}-default-rtdb`, { method, headers: { "Content-Type": "application/json", Authorization: "Bearer owner" }, ...(body === undefined ? {} : { body: JSON.stringify(body) }) });
  assert.equal(r.status, 200, await r.clone().text()); return r.json();
}
await mkdir("test-results", { recursive: true });
await db(".settings/rules", JSON.parse(await readFile(new URL("../database.rules.json", import.meta.url), "utf8")));
const admin = await conta("admin-inicial"), publico = await conta("publico-inicial");
const categoriaId = "amostratec_mecanica_tarde";
const votacao = { situacao: "aberto", regrasConfirmadas: true, inicioVotacao: Date.now()-3600000, fimVotacao: Date.now()+3600000 };
await db("", {
  usuarios: Object.fromEntries([[admin,"administrador"],[publico,"publico"]].map(([c,perfil]) => [c.localId, { id:c.localId, nome:"Teste inicial", email:c.email, perfil, ativo:true, criadoEm:1 }])),
  predios:{mecatronica:{id:"mecatronica",nome:"Mecatrônica",ativo:true},automotiva:{id:"automotiva",nome:"Automotiva",ativo:true}},
  cursos:{mecanica:{id:"mecanica",nome:"Mecânica",ativo:true}}, turnos:{tarde:{id:"tarde",nome:"Tarde",ativo:true},noite:{id:"noite",nome:"Noite",ativo:true}},
  categorias:{[categoriaId]:{id:categoriaId,eventoId:"amostratec",cursoId:"mecanica",turnoId:"tarde",ativa:true,obrigatoria:false}},
  equipes:{inicial:{id:"inicial",eventoId:"amostratec",nomeProjeto:"Projeto já cadastrado",descricao:"Dados presentes antes do login",categoriaId,predioId:"mecatronica",ativa:true,fotoUrl:"",criadoEm:1,atualizadoEm:1}},
  configuracoes:{mostra:{edicaoId:"amostratec"},amostratec:{votacao,associacoes:{mecatronica:{[categoriaId]:true}},categoriasPorCursoTurno:{mecanica_tarde:categoriaId}}},
  votos:{amostratec:{[publico.localId]:{[categoriaId]:{eventoId:"amostratec",usuarioId:publico.localId,categoriaId,equipeId:"inicial",cursoId:"mecanica",turnoId:"tarde",predioId:"mecatronica",perfilVotante:"publico",registradoEm:Date.now()}}}},
});
const env = {...process.env,VITE_USE_EMULATORS:"true",VITE_FIREBASE_API_KEY:"fake",VITE_FIREBASE_PROJECT_ID:projeto,VITE_FIREBASE_AUTH_DOMAIN:`${projeto}.firebaseapp.com`,VITE_FIREBASE_DATABASE_URL:`https://${projeto}-default-rtdb.firebaseio.com`};
const dist = new URL("../test-results/inicializacao-dist",import.meta.url).pathname.replace(/^\/([A-Z]:)/i,"$1");
const build = spawn(process.execPath,["frontend/node_modules/vite/bin/vite.js","build","frontend","--mode","benchmark","--outDir",dist,"--emptyOutDir"],{env,stdio:"inherit",windowsHide:true});
assert.equal(await new Promise(r=>build.on("exit",r)),0);
const vite = spawn(process.execPath,["frontend/node_modules/vite/bin/vite.js","preview","frontend","--outDir",dist,"--host","127.0.0.1","--port","5183","--strictPort"],{env,stdio:"ignore",windowsHide:true});
let navegador;
const resultados=[];
async function login(p,c=admin) { await p.getByLabel("E-mail",{exact:true}).fill(c.email); await p.getByLabel("Senha",{exact:true}).fill(senha); const t=performance.now(); await p.getByRole("button",{name:"Entrar",exact:true}).click(); if(c!==admin) { await expect(p.getByRole("heading",{name:"Como funciona a votação?",exact:true})).toBeVisible(); await p.getByRole("button",{name:/(?:Começar|Continuar) votação/}).click(); } await expect(p.getByRole("heading",{name:c===admin?"Dashboard":"Selecione o prédio",exact:true})).toBeVisible(); return Math.round(performance.now()-t); }
async function conferir(p) {
  await expect(p.locator(".indicadores strong")).toHaveText(["1","1","1","1","0","1","0"],{timeout:12000});
  await expect(p.locator(".painel-controle .estado-votacao")).toHaveText("Aberta");
  await expect(p.locator(".resumo-controle dd").nth(1)).not.toHaveText("Não definido");
  await expect(p.locator(".linha-ranking").getByText(/Projeto já cadastrado/)).toBeVisible();
}
try {
  for(let i=0;i<80;i++){try{if((await fetch(origem)).ok)break;}catch{}await new Promise(r=>setTimeout(r,250));}
  navegador=await chromium.launch({channel:"msedge",headless:true});
  for(const transporteBloqueado of [false,true]) {
    const ctx=await navegador.newContext(),p=await ctx.newPage();
    let permitirTransporte=!transporteBloqueado, documentos=0; const consultas=[],cancelamentos=[],http=[];
    p.on("request",r=>{if(r.resourceType()==="document"&&r.frame()===p.mainFrame())documentos++;});
    p.on("request",r=>{const u=new URL(r.url());if(u.port==="9000"&&u.pathname.endsWith(".json"))http.push(u.pathname);});
    p.on("websocket",s=>{if(new URL(s.url()).port==="9000")s.on("framesent",f=>{try{const d=JSON.parse(String(f.payload)).d;if(d?.a==="q")consultas.push(d.b.p);if(d?.a==="n")cancelamentos.push(d.b.p);}catch{}});});
    if(transporteBloqueado) {
      await p.route("http://127.0.0.1:9000/**",r=>!permitirTransporte&&!new URL(r.request().url()).pathname.endsWith(".json")?r.abort():r.continue());
      await p.routeWebSocket(/127\.0\.0\.1:9000/,s=>{if(permitirTransporte)s.connectToServer();else s.close();});
    }
    await p.goto(origem);const inicio=performance.now();const autenticacaoMs=await login(p);
    let carregou=true;try{await conferir(p);}catch(e){carregou=false;if(process.env.ETAPA_INICIALIZACAO!=="antes")throw e;}
    resultados.push({transporteBloqueado,carregou,autenticacaoMs,dadosMs:Math.round(performance.now()-inicio),consultas,cancelamentos,http});
    await p.screenshot({path:`test-results/inicializacao-${transporteBloqueado?"sem-stream":"normal"}-${process.env.ETAPA_INICIALIZACAO||"depois"}.png`,fullPage:true});
    if(process.env.ETAPA_INICIALIZACAO==="antes"){await ctx.close();continue;}
    assert.equal(documentos,1,"O login não pode recarregar o documento.");
    if(transporteBloqueado){const tentar=p.getByRole("button",{name:"Tentar novamente",exact:true}).first();await tentar.waitFor({state:"visible",timeout:15000});permitirTransporte=true;await p.unrouteAll({behavior:"wait"});await tentar.click();await conferir(p);}
    if(!transporteBloqueado) {
      await ctx.setOffline(true);
      await expect(p.getByText(/Sem conexão|Conexão interrompida/).first()).toBeVisible({timeout:15000});
      await expect(p.locator(".indicadores strong")).toHaveText(["1","1","1","1","0","1","0"]);
      await db("equipes/segunda", {id:"segunda",eventoId:"amostratec",nomeProjeto:"Projeto durante desconexão",descricao:"Atualização remota",categoriaId,predioId:"mecatronica",ativa:true,fotoUrl:"",criadoEm:1,atualizadoEm:1});
      await ctx.setOffline(false);
      await expect(p.locator(".indicadores strong")).toHaveText(["2","1","1","1","0","1","0"],{timeout:15000});
      await db("equipes/segunda",null);
      await conferir(p);
    }
    await p.getByRole("link",{name:"Equipes",exact:true}).click();await expect(p.getByRole("heading",{name:"Projeto já cadastrado",exact:true})).toBeVisible();
    await p.getByRole("link",{name:"Organização",exact:true}).click();await expect(p.getByRole("checkbox",{name:"Mecatrônica · Mecânica · Tarde",exact:true})).toBeChecked();
    await p.getByRole("link",{name:"Dashboard",exact:true}).click();await conferir(p);
    await p.getByRole("button",{name:"Sair",exact:true}).click();await expect(p.getByRole("button",{name:"Entrar",exact:true})).toBeVisible();
    await login(p,publico);assert.equal(await p.locator(".linha-ranking").count(),0,"Público não pode herdar ranking do admin.");
    await p.getByRole("button",{name:"Sair",exact:true}).click();await login(p);await conferir(p);
    const restaurada=await ctx.newPage();await restaurada.goto(origem);await conferir(restaurada);await restaurada.close();
    await ctx.close();
  }
  if(process.env.ETAPA_INICIALIZACAO!=="antes") {
    const ctx=await navegador.newContext(),p=await ctx.newPage(); let documentos=0;
    p.on("request",r=>{if(r.resourceType()==="document"&&r.frame()===p.mainFrame())documentos++;});
    let liberar;const espera=new Promise(resolve=>{liberar=resolve;});
    await p.route("http://127.0.0.1:9000/**",async r=>{if(r.request().url().includes("/configuracoes/mostra.json"))await espera;await r.continue();});
    await p.goto(origem);await login(p);
    await expect(p.locator(".indicadores strong")).toHaveText(["1","…","…","…","…","…","…"]);
    await expect(p.getByText("Carregando controle de votação…")).toBeVisible();
    await expect(p.getByText("Não agendada",{exact:true})).toHaveCount(0);await p.screenshot({path:"test-results/inicializacao-edicao-atrasada.png",fullPage:true});
    await p.getByRole("link",{name:"Equipes",exact:true}).click();
    await expect(p.getByRole("heading",{name:"Projeto já cadastrado",exact:true})).toBeVisible();
    liberar();await p.getByRole("link",{name:"Dashboard",exact:true}).click();await conferir(p);
    assert.equal(documentos,1);resultados.push({cenario:"edição atrasada",carregou:true,documentos});await ctx.close();
  }
  console.log(JSON.stringify(resultados));
} finally { await writeFile(`test-results/inicializacao-${process.env.ETAPA_INICIALIZACAO||"depois"}.json`,JSON.stringify(resultados,null,2));await navegador?.close();vite.kill(); }
