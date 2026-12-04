export const BRAND = {
  name: "Finance Bivisoni",
  tagline: "Cobranças e recebimentos",
  description: "Cobranças e recebimentos mensais de clientes.",
  owner: "João Vitor Ferrer",
  year: 2026,
} as const;

export function copyrightNotice(): string {
  return `© ${BRAND.year} ${BRAND.owner}. Todos os direitos reservados.`;
}
