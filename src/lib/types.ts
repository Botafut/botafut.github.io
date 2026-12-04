import type { PixKeyType } from "./pix";

export type Level = 1 | 2 | 3 | 4 | 5;

export const LEVELS: { value: Level; label: string }[] = [
  { value: 1, label: "Horrível" },
  { value: 2, label: "Ruim" },
  { value: 3, label: "Médio" },
  { value: 4, label: "Bom" },
  { value: 5, label: "Muito bom" },
];

export const levelLabel = (l: number) => LEVELS.find((x) => x.value === l)?.label ?? String(l);

export interface Player {
  id: string;
  name: string;
  level: Level;
  going: boolean;
  createdAt: number;
}

export type PayStatus = "pending" | "review" | "paid";

export interface Payment {
  status: PayStatus;
  proofId?: string;
  proofName?: string;
  proofType?: string;
  sentAt?: number;
  paidAt?: number;
  method?: "pix" | "dinheiro";
}

export interface Receiver {
  name: string;
  keyType: PixKeyType;
  key: string;
  city: string;
  amountCents: number;
}

export interface SavedDraw {
  at: number;
  teamSize: number;
  spread: number;
  teams: string[][]; // ids dos jogadores, time por time
}

export interface AppState {
  version: 1;
  players: Player[];
  payments: Record<string, Payment>;
  receiver: Receiver;
  autoApprove: boolean;
  teamSize: number;
  lastDraw: SavedDraw | null;
}
