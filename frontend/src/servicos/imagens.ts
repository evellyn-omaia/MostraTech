import { horarioServidor, requisitar } from "./rest";
export async function salvarFotografia(id: string, arquivo: File) {
  if (
    !["image/jpeg", "image/png", "image/webp"].includes(arquivo.type) ||
    arquivo.size > 5 * 1024 * 1024
  )
    throw Error("Selecione JPG, PNG ou WebP de até 5 MB.");
  const bitmap = await createImageBitmap(arquivo);
  try {
    if (bitmap.width * bitmap.height > 40000000)
      throw Error("Imagem excede 40 megapixels.");
    const escala = Math.min(1, 1200 / Math.max(bitmap.width, bitmap.height));
    const canvas = document.createElement("canvas");
    canvas.width = Math.round(bitmap.width * escala);
    canvas.height = Math.round(bitmap.height * escala);
    const contexto = canvas.getContext("2d");
    if (!contexto) throw Error("Não foi possível preparar a fotografia.");
    contexto.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
    let conteudo = "";
    for (const qualidade of [0.85, 0.75, 0.65, 0.55, 0.45]) {
      conteudo = canvas.toDataURL("image/webp", qualidade);
      if (!conteudo.startsWith("data:image/webp"))
        conteudo = canvas.toDataURL("image/jpeg", qualidade);
      if (conteudo.length <= 273091) break;
    }
    if (conteudo.length > 273091)
      throw Error(
        "Não foi possível comprimir esta foto para 200 KB. Escolha outra imagem.",
      );
    await requisitar(`imagens/${id}`, "PUT", {
      conteudo,
      atualizadoEm: horarioServidor,
    });
    return `rtdb:${id}`;
  } finally {
    bitmap.close();
  }
}
