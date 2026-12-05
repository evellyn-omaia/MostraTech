// Conversões no fuso oficial da mostra, independentes do fuso do navegador.
export const FUSO = "America/Sao_Paulo";
const formato = new Intl.DateTimeFormat("en-US", {
  timeZone: FUSO, hourCycle: "h23", year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", second: "2-digit",
});
function partes(instante: number) {
  const p = Object.fromEntries(formato.formatToParts(new Date(instante)).map((x) => [x.type, x.value]));
  return { ano: +p.year, mes: +p.month, dia: +p.day, hora: +p.hour, minuto: +p.minute, segundo: +p.second };
}
const deslocamento = (instante: number) => {
  const p = partes(instante);
  return Date.UTC(p.ano, p.mes - 1, p.dia, p.hora, p.minuto, p.segundo) - Math.floor(instante / 1000) * 1000;
};
// "AAAA-MM-DDTHH:mm" interpretado como horário de São Paulo → instante (ms).
export function paraInstante(local: string): number {
  const m = /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})$/.exec(local);
  if (!m) return 0;
  const parede = Date.UTC(+m[1], +m[2] - 1, +m[3], +m[4], +m[5]);
  const instante = parede - deslocamento(parede);
  return instante - (deslocamento(instante) - deslocamento(parede));
}
export function paraCampoLocal(instante: number): string {
  if (!instante) return "";
  const p = partes(instante);
  const d = (n: number) => String(n).padStart(2, "0");
  return `${p.ano}-${d(p.mes)}-${d(p.dia)}T${d(p.hora)}:${d(p.minuto)}`;
}
export const formatarHorario = (instante: number) =>
  instante ? new Date(instante).toLocaleString("pt-BR", { timeZone: FUSO, dateStyle: "short", timeStyle: "short" }) : "Não definido";
export function contagem(ms: number): string {
  const total = Math.max(0, Math.floor(ms / 1000));
  const dias = Math.floor(total / 86400), h = Math.floor((total % 86400) / 3600), min = Math.floor((total % 3600) / 60), s = total % 60;
  const d = (n: number) => String(n).padStart(2, "0");
  return `${dias ? `${dias} d ` : ""}${d(h)} h ${d(min)} min ${d(s)} s`;
}
