import { type DB, faculties, policy } from "./seed";
import {
  type Entry,
  type Profile,
  type CreateReservation,
  type CreateLoan,
  Failure,
  day,
  instant,
  isBusinessDay,
  times,
  uuid,
} from "./types";
export function check(
  condition: unknown,
  message: string,
  status = 409,
): asserts condition {
  if (!condition) throw new Failure(message, status);
}
export const resource = (db: DB, id: string) => {
  const a = db.assets.find((a) => a.id === id);
  check(a, "Recurso no encontrado.", 404);
  return a;
};
export const occupied = (db: DB, id: string, start: string, end: string) =>
  db.entries.some(
    (e) =>
      "resourceId" in e &&
      e.resourceId === id &&
      ["approved", "pending", "completed"].includes(e.status) &&
      e.startsAt < end &&
      e.endsAt > start,
  );
function stock(db: DB, e: Entry, sign: number) {
  if (!("items" in e)) return;
  for (const i of e.items) {
    const a = resource(db, i.componentId);
    check(
      sign > 0 || (a.state === "active" && a.available >= i.quantity),
      "Stock insuficiente de " + a.name,
    );
  }
  for (const i of e.items) {
    const a = resource(db, i.componentId);
    a.available += sign * i.quantity;
    a.version++;
  }
}
export function expire(db: DB) {
  const now = new Date().toISOString();
  for (const e of db.entries) {
    if (e.status === "pending" && e.startsAt <= now) e.status = "expired";
    else if (e.endsAt <= now && e.status === "approved") {
      stock(db, e, 1);
      e.status = "items" in e ? "expired" : "completed";
    } else if (e.endsAt <= now && e.status === "delivered")
      e.status = "overdue";
    else continue;
    e.version++;
  }
}
export function createEntry(
  db: DB,
  p: Profile,
  b: CreateLoan | CreateReservation,
) {
  const { fullName, facultyId, studentCode, profileVersion } = p;
  const applicant = { fullName, facultyId, studentCode, profileVersion };
  const faculty = faculties.find((f) => f.id === facultyId);
  check(
    faculty &&
      new RegExp(policy.pattern).test(studentCode) &&
      Object.entries(applicant).every(
        ([k, v]) => b.applicant[k as keyof typeof applicant] === v,
      ),
    "Revisa los datos actuales de tu perfil.",
  );
  const { startsAt: s, endsAt: t } = b;
  const gap = (Date.parse(s) - Date.now()) / 3600000;
  const valid = (v: string, start: boolean) => {
    const date = day(new Date(v));
    const time = times.find((h) => instant(date, h) === v);
    return (
      isBusinessDay(date) &&
      time !== undefined &&
      (!start || time !== times[times.length - 1])
    );
  };
  check(
    valid(s, true) && valid(t, false) && s < t && gap > 0,
    "Revisa las fechas y el horario.",
  );
  check(
    b.purpose.trim().length >= 3 &&
      b.purpose.length <= 300 &&
      (b.notes?.length ?? 0) <= 1000,
    "Revisa el motivo y las observaciones.",
  );
  let label = "";
  if ("resourceId" in b) {
    const a = resource(db, b.resourceId);
    check(a.kind !== "components" && a.state === "active", "Recurso cerrado.");
    check(
      gap >= policy.minHours &&
        gap <= policy.maxDays * 24 &&
        Date.parse(t) - Date.parse(s) <= policy.maxHours * 3600000 &&
        day(new Date(s)) === day(new Date(t)),
      "El horario excede los límites permitidos.",
    );
    check(
      !occupied(db, a.id, s, t),
      "Ese horario ya está ocupado. Elige otro.",
    );
    label = a.name;
  } else {
    check(
      b.items.length &&
        b.items.length <= 50 &&
        new Set(b.items.map((i) => i.componentId)).size === b.items.length,
      "Revisa los componentes.",
    );
    label = b.items
      .map((i) => {
        const a = resource(db, i.componentId);
        check(
          a.kind === "components" &&
            a.state === "active" &&
            Number.isInteger(i.quantity) &&
            i.quantity > 0 &&
            i.quantity <= a.available,
          "Cantidad inválida o stock insuficiente de " + a.name,
        );
        return a.name + " × " + i.quantity;
      })
      .join(", ");
  }
  const e: Entry = {
    ...b,
    label,
    id: uuid(),
    applicant: { ...applicant, facultyName: faculty.name },
    userId: p.id,
    status: "pending",
    version: 1,
  };
  db.entries.unshift(e);
  return e;
}
export function transition(db: DB, e: Entry, action: string, reason?: string) {
  const now = new Date().toISOString(),
    loan = "items" in e;
  const pending = e.status === "pending" && now < e.startsAt;
  const approved = e.status === "approved";
  if (
    action === "cancel" &&
    (pending || (approved && (loan || now < e.startsAt)))
  ) {
    if (approved) stock(db, e, 1);
    e.status = "cancelled";
  } else if (action === "approve" && pending) {
    stock(db, e, -1);
    e.status = "approved";
  } else if (action === "reject" && pending) {
    check(reason?.trim(), "Indica un motivo.");
    e.status = "rejected";
    e.reason = reason;
  } else if (
    action === "deliver" &&
    loan &&
    approved &&
    now >= e.startsAt &&
    now < e.endsAt
  )
    e.status = "delivered";
  else if (
    action === "return" &&
    loan &&
    ["delivered", "overdue"].includes(e.status)
  ) {
    stock(db, e, 1);
    e.status = "returned";
  } else
    throw new Failure(
      "Acción fuera de plazo o incompatible con el estado actual.",
      409,
    );
  e.version++;
  return e;
}
