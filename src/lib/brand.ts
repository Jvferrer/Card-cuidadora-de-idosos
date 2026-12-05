export const BRAND = {
  name: "Finance Bivisoni",
  tagline: "Painel da empresa",
  description: "Painel da empresa para cobranças e recebimentos dos clientes.",
  owner: "João Vitor Ferrer",
  year: 2026,
} as const;

export function copyrightNotice(): string {
  return `© ${BRAND.year} ${BRAND.owner}. Todos os direitos reservados.`;
}
