import { describe, expect, it } from "vitest";
import { crc16, keyProblem, normalizeKey, pixPayload, plain, validCpf } from "./pix";

describe("pixPayload", () => {
  it("reproduz o exemplo do manual do BR Code do Banco Central", () => {
    const code = pixPayload({
      keyType: "aleatoria",
      key: "123e4567-e12b-12d1-a456-426655440000",
      name: "Fulano de Tal",
      city: "BRASILIA",
    });
    expect(code).toBe(
      "00020126580014br.gov.bcb.pix0136123e4567-e12b-12d1-a456-4266554400005204000053039865802BR5913Fulano de Tal6008BRASILIA62070503***63041D3D",
    );
  });

  it("inclui o valor quando há um", () => {
    const code = pixPayload({ keyType: "email", key: "Pelada@Example.com", name: "João", city: "São Paulo", amountCents: 2500 });
    expect(code).toContain("540525.00");
    expect(code).toContain("0118pelada@example.com");
    expect(code).toContain("5904Joao");
    expect(code).toContain("6009Sao Paulo");
    expect(code.slice(-4)).toBe(crc16(code.slice(0, -4)));
  });
});

describe("chaves", () => {
  it("formata celular com +55", () => {
    expect(normalizeKey("celular", "(11) 91234-5678")).toBe("+5511912345678");
    expect(normalizeKey("celular", "+55 11 91234-5678")).toBe("+5511912345678");
  });

  it("valida CPF pelos dígitos verificadores", () => {
    expect(validCpf("52998224725")).toBe(true);
    expect(validCpf("52998224724")).toBe(false);
    expect(validCpf("11111111111")).toBe(false);
    expect(keyProblem("cpf", "529.982.247-25")).toBeNull();
  });

  it("aponta chave incompleta", () => {
    expect(keyProblem("email", "fulano@")).not.toBeNull();
    expect(keyProblem("celular", "9123")).not.toBeNull();
    expect(keyProblem("aleatoria", "123")).not.toBeNull();
  });

  it("tira acentos do nome e da cidade", () => {
    expect(plain("José da Conceição", 25)).toBe("Jose da Conceicao");
    expect(plain("Florianópolis do Sul", 15)).toBe("Florianopolis d");
  });
});
