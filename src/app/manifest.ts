import type { MetadataRoute } from "next";

export default function manifest(): MetadataRoute.Manifest {
  return {
    name: "finan — Orçamento da família",
    short_name: "finan",
    description: "Controle de receitas, despesas e parcelas da família",
    lang: "pt-BR",
    start_url: "/mes",
    scope: "/",
    display: "standalone",
    orientation: "portrait",
    background_color: "#f4f0f4",
    theme_color: "#43203f",
    // atalhos ao segurar o ícone do app
    shortcuts: [
      { name: "Novo lançamento", url: "/mes?novo=1", icons: [{ src: "/icons/icon-192.png", sizes: "192x192" }] },
      { name: "Relatórios", url: "/relatorios", icons: [{ src: "/icons/icon-192.png", sizes: "192x192" }] },
    ],
    icons: [
      { src: "/icons/icon-192.png", sizes: "192x192", type: "image/png", purpose: "any" },
      { src: "/icons/icon-512.png", sizes: "512x512", type: "image/png", purpose: "any" },
      { src: "/icons/maskable-512.png", sizes: "512x512", type: "image/png", purpose: "maskable" },
    ],
  };
}
