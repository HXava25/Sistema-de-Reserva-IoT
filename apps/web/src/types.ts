import type {
  Applicant,
  Loan,
  Reservation,
} from "../../../packages/contracts/src";
export * from "../../../packages/contracts/src";
export type Kind = "laboratories" | "equipment" | "components";
export type Asset = {
  id: string;
  kind: Kind;
  name: string;
  code: string;
  location: string;
  capacity: number;
  details: string;
  category: string;
  available: number;
  total: number;
  threshold: number;
  state: "active" | "maintenance" | "retired";
  version: number;
};
export type Profile = Applicant & {
  id: string;
  email: string;
  active: boolean;
};
export type Session = {
  accessToken: string;
  role: "student" | "admin";
  id: string;
  initial: boolean;
};
export type Entry = (Loan | Reservation) & { label: string; reason?: string };
export type Log = {
  at: string;
  action: string;
  actor: string;
  target: string;
  result: string;
};
export type Policy = {
  pattern: string;
  domain: string;
  minHours: number;
  maxDays: number;
  maxHours: number;
};
export const kinds: Kind[] = ["laboratories", "equipment", "components"];
export const labels = {
  laboratories: "Laboratorios",
  equipment: "Equipos",
  components: "Componentes",
};
export const states: Record<string, string> = {
  pending: "Pendiente",
  approved: "Aprobada",
  rejected: "Rechazada",
  cancelled: "Cancelada",
  expired: "Expirada",
  completed: "Finalizada",
  delivered: "Entregado",
  returned: "Devuelto",
  overdue: "Vencido",
  active: "Disponible",
  maintenance: "Mantenimiento",
  retired: "Retirado",
  busy: "Ocupado",
  empty: "Agotado",
};
export const day = (date = new Date()) =>
  new Date(+date - 5 * 3600000).toISOString().slice(0, 10);
export const addDays = (d: string, n: number) =>
  day(new Date(Date.parse(d + "T12:00Z") + 86400000 * n));
export const isBusinessDay = (d: string) => {
  const weekday = new Date(d + "T12:00:00Z").getUTCDay();
  return weekday >= 1 && weekday <= 5;
};
export const nextBusinessDay = (d: string) => {
  let next = addDays(d, 1);
  while (!isBusinessDay(next)) next = addDays(next, 1);
  return next;
};
export const instant = (d: string, t: string) =>
  new Date(d + "T" + t + ":00-05:00").toISOString();
export const hour = (n: number) =>
  String(Math.floor(n)).padStart(2, "0") + (n % 1 ? ":30" : ":00");
export const format = (
  s: string,
  opt: Intl.DateTimeFormatOptions = { dateStyle: "medium", timeStyle: "short" },
) =>
  new Date(s).toLocaleString("es-PE", {
    ...opt,
    timeZone: "America/Lima",
    hour12: false,
  });
export const times = Array.from({ length: 20 }, (_, i) => hour(8.5 + i / 2));
export const uuid = () => crypto.randomUUID();
export type Method = "GET" | "POST" | "PATCH" | "DELETE";
export class Failure extends Error {
  constructor(
    message: string,
    public status = 400,
  ) {
    super(message);
  }
}
