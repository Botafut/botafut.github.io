import { describe, expect, it } from "vitest";
import { proofProblem, shownInline, sniffProof } from "./proofs";

const blob = (head: number[] | string, type = "") =>
  new Blob([typeof head === "string" ? new TextEncoder().encode(head) : new Uint8Array(head), new Uint8Array(64)], { type });

const ftyp = (major: string, ...compat: string[]) => {
  const brands = [major, "\0\0\0\0", ...compat].join("");
  const size = 8 + brands.length;
  return [0, 0, 0, size, ...new TextEncoder().encode("ftyp" + brands)];
};

describe("sniffProof", () => {
  it("reconhece as fotos e o PDF pelos bytes", async () => {
    expect(await sniffProof(blob([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))).toBe("image/png");
    expect(await sniffProof(blob([0xff, 0xd8, 0xff, 0xe0]))).toBe("image/jpeg");
    expect(await sniffProof(blob("GIF89a"))).toBe("image/gif");
    expect(await sniffProof(blob("RIFF\0\0\0\0WEBPVP8 "))).toBe("image/webp");
    expect(await sniffProof(blob("%PDF-1.7\n"))).toBe("application/pdf");
    expect(await sniffProof(blob("\n\n%PDF-1.4\n"))).toBe("application/pdf");
    expect(await sniffProof(blob(ftyp("heic", "mif1", "heic")))).toBe("image/heic");
    expect(await sniffProof(blob(ftyp("mif1", "avif", "mif1")))).toBe("image/avif");
    expect(await sniffProof(blob(ftyp("mif1", "mif1")))).toBe("image/heif");
  });

  it("ignora o tipo que veio junto com o arquivo", async () => {
    const svg = '<svg xmlns="http://www.w3.org/2000/svg"><script>alert(1)</script></svg>';
    expect(await sniffProof(blob(svg, "application/pdf"))).toBeNull();
    expect(await sniffProof(blob(svg, "image/png"))).toBeNull();
    expect(await sniffProof(blob("<!doctype html><script>alert(1)</script>", "image/jpeg"))).toBeNull();
    expect(await sniffProof(blob([0x89, 0x50, 0x4e, 0x47], "image/svg+xml"))).toBe("image/png");
  });

  it("só mostra na tela o que o navegador desenha", () => {
    expect(shownInline("image/png")).toBe(true);
    expect(shownInline("image/heic")).toBe(false);
    expect(shownInline("application/pdf")).toBe(false);
  });
});

describe("proofProblem", () => {
  const file = (type: string, size = 10) => new File([new Uint8Array(size)], "x", { type });
  it("recusa SVG e o que não é foto ou PDF", () => {
    expect(proofProblem(file("image/svg+xml"))).toMatch(/foto, print ou PDF/);
    expect(proofProblem(file("text/html"))).toMatch(/foto, print ou PDF/);
    expect(proofProblem(file("image/jpeg"))).toBeNull();
    expect(proofProblem(file("application/pdf"))).toBeNull();
  });
});
