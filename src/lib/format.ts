const money = new Intl.NumberFormat("pt-BR", { style: "currency", currency: "BRL" });
const clock = new Intl.DateTimeFormat("pt-BR", { hour: "2-digit", minute: "2-digit" });
const day = new Intl.DateTimeFormat("pt-BR", { day: "2-digit", month: "2-digit" });

export const brl = (cents: number) => money.format(cents / 100);
export const hour = (ts: number) => clock.format(ts);

/** "20:14" se foi hoje, "03/12 20:14" se não. */
export function when(ts: number): string {
  const d = new Date(ts);
  const today = new Date();
  const sameDay = d.toDateString() === today.toDateString();
  return sameDay ? clock.format(d) : `${day.format(d)} ${clock.format(d)}`;
}

/** "25", "25,5" ou "25,50" viram centavos; devolve null se não for um valor. */
export function parseBrl(text: string): number | null {
  const t = text.replace(/[^\d,.]/g, "").replace(/\.(?=\d{3}(\D|$))/g, "").replace(",", ".");
  if (!t) return 0;
  const n = Number(t);
  return Number.isFinite(n) && n >= 0 ? Math.round(n * 100) : null;
}

export const centsToInput = (cents: number) => (cents ? (cents / 100).toFixed(2).replace(".", ",") : "");
