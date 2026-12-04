// "PIX copia e cola" estático (BR Code), no padrão EMV do Banco Central.
// O código leva a chave, o nome e a cidade de quem recebe e, se houver, o valor.

export type PixKeyType = "cpf" | "celular" | "email" | "aleatoria";

export interface PixInput {
  keyType: PixKeyType;
  key: string;
  name: string;
  city: string;
  amountCents?: number;
  txid?: string;
}

function field(id: string, value: string): string {
  return id + value.length.toString().padStart(2, "0") + value;
}

/** Tira acentos e símbolos que os bancos rejeitam, e corta no tamanho máximo. */
export function plain(text: string, max: number): string {
  return text
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .replace(/[^A-Za-z0-9 .-]/g, "")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, max);
}

export function crc16(payload: string): string {
  let crc = 0xffff;
  for (let i = 0; i < payload.length; i++) {
    crc ^= payload.charCodeAt(i) << 8;
    for (let b = 0; b < 8; b++) {
      crc = crc & 0x8000 ? ((crc << 1) ^ 0x1021) & 0xffff : (crc << 1) & 0xffff;
    }
  }
  return crc.toString(16).toUpperCase().padStart(4, "0");
}

const digits = (s: string) => s.replace(/\D/g, "");

/** Coloca a chave no formato que o PIX espera. */
export function normalizeKey(type: PixKeyType, key: string): string {
  const k = key.trim();
  switch (type) {
    case "cpf":
      return digits(k);
    case "celular": {
      const d = digits(k);
      return d.startsWith("55") && d.length >= 12 ? `+${d}` : `+55${d}`;
    }
    case "email":
      return k.toLowerCase();
    case "aleatoria":
      return k.toLowerCase();
  }
}

/** Devolve o problema da chave, ou null se ela parece válida. */
export function keyProblem(type: PixKeyType, key: string): string | null {
  const k = key.trim();
  if (!k) return "Informe a chave PIX.";
  switch (type) {
    case "cpf":
      return validCpf(digits(k)) ? null : "Esse CPF não é válido. Confira os 11 números.";
    case "celular": {
      const d = digits(k).replace(/^55(?=\d{10,11}$)/, "");
      return d.length === 10 || d.length === 11 ? null : "Use DDD e número, por exemplo 11 91234 5678.";
    }
    case "email":
      return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(k) ? null : "Esse e-mail não parece completo.";
    case "aleatoria":
      return /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(k)
        ? null
        : "A chave aleatória tem 32 letras e números separados por hífens.";
  }
}

export function validCpf(d: string): boolean {
  if (!/^\d{11}$/.test(d) || /^(\d)\1{10}$/.test(d)) return false;
  const check = (len: number) => {
    let sum = 0;
    for (let i = 0; i < len; i++) sum += Number(d[i]) * (len + 1 - i);
    const r = (sum * 10) % 11;
    return r === 10 ? 0 : r;
  };
  return check(9) === Number(d[9]) && check(10) === Number(d[10]);
}

export function pixPayload(input: PixInput): string {
  const account = field("00", "br.gov.bcb.pix") + field("01", normalizeKey(input.keyType, input.key));
  let p = field("00", "01") + field("26", account) + field("52", "0000") + field("53", "986");
  if (input.amountCents && input.amountCents > 0) p += field("54", (input.amountCents / 100).toFixed(2));
  p += field("58", "BR");
  p += field("59", plain(input.name, 25));
  p += field("60", plain(input.city, 15));
  p += field("62", field("05", input.txid ?? "***"));
  p += "6304";
  return p + crc16(p);
}
