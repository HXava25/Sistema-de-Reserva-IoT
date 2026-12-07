import { seed, faculties, policy, type DB, type Account } from "./seed";
import {
  resource,
  check,
  expire,
  occupied,
  createEntry,
  transition,
} from "./business";
import {
  uuid,
  Failure,
  kinds,
  type Kind,
  type Asset,
  type Session,
  type Method,
  type CreateLoan,
  type CreateReservation,
  publicBlock,
  day,
  instant,
  addDays,
  isBusinessDay,
  times,
} from "./types";
const key = "fis-demo-v1";
let current: Session | undefined,
  generation = 0,
  deadline = 0;
async function digest(password: string, salt: string) {
  const bytes = await crypto.subtle.digest(
    "SHA-256",
    new TextEncoder().encode(salt + password),
  );
  return btoa(String.fromCharCode(...new Uint8Array(bytes)));
}
function profile(a: Account) {
  const {
    fullName,
    facultyId,
    studentCode,
    profileVersion,
    email,
    id,
    active,
  } = a;
  return {
    fullName,
    facultyId,
    studentCode,
    profileVersion,
    email,
    id,
    active,
  };
}
function login(role: Session["role"], id: string, v: number, initial = false) {
  generation = v;
  deadline = Date.now() + (initial ? 5 : 60) * 60000;
  return (current = { role, id, initial, accessToken: uuid() });
}
export async function mock(
  method: Method,
  url: string,
  data: unknown,
  token?: string,
  version?: number,
) {
  await new Promise((r) => setTimeout(r, 90));
  return navigator.locks.request(key, async () => {
    const raw = localStorage.getItem(key);
    const db: DB = raw ? JSON.parse(raw) : seed();
    expire(db);
    const [path, search] = url.split("?"),
      q = new URLSearchParams(search);
    const [, root, section, id, action] = path.split("/");
    const b = (data || {}) as Record<string, string>;
    const admin = root === "admin",
      read = method === "GET";
    const user = db.accounts.find((a) => a.id === current?.id);
    const manager = db.admin;
    function audit(result: string) {
      db.logs.unshift({
        action: method + " " + path,
        at: new Date().toISOString(),
        actor:
          path === "/admin/login"
            ? "Acceso admin"
            : current?.role || "Invitado",
        target: b.reason || id || "—",
        result,
      });
    }
    function updateProfile() {
      check(
        b.fullName?.trim().length >= 2 &&
          b.fullName.length <= 160 &&
          faculties.some((f) => f.id === b.facultyId),
        "Revisa el nombre y la facultad.",
      );
      return { fullName: b.fullName.trim(), facultyId: b.facultyId };
    }
    function match(v: number) {
      check(
        v === version,
        "Los datos cambiaron. Cierra y vuelve a abrir el formulario.",
        412,
      );
    }
    async function route() {
      if (read) {
        if (path === "/policies") return policy;
        if (path === "/faculties") return faculties;
        if (kinds.includes(root as Kind) && !section)
          return db.assets
            .filter((a) => a.kind === root && a.state !== "retired")
            .map((a) => ({
              ...a,
              busy: occupied(
                db,
                a.id,
                new Date().toISOString(),
                new Date(Date.now() + 1).toISOString(),
              ),
            }));
        if (path === "/availability") {
          const a = resource(db, q.get("resourceId")!),
            from = day(new Date(q.get("from")!)),
            to = day(new Date(q.get("to")!));
          const blocks = [];
          for (let d = from; d <= to && blocks.length < 168; d = addDays(d, 1))
            for (let i = 0; i < times.length - 1; i++) {
              const startsAt = instant(d, times[i]),
                endsAt = instant(d, times[i + 1]);
              blocks.push(
                publicBlock({
                  startsAt,
                  endsAt,
                  state:
                    !isBusinessDay(d) ||
                    a.state !== "active" ||
                    occupied(db, a.id, startsAt, endsAt)
                      ? "busy"
                      : "free",
                }),
              );
            }
          return { resourceId: a.id, blocks };
        }
      }
      if (method === "POST") {
        if (path === "/auth/logout") {
          if (current?.role === "admin") audit("Sesión cerrada");
          current = undefined;
          return;
        }
        if (path === "/auth/login") {
          const a = b.demo
            ? db.accounts[0]
            : db.accounts.find(
                (u) =>
                  u.studentCode.toLowerCase() === b.identifier.toLowerCase(),
              );
          check(
            a &&
              a.active &&
              (b.demo || a.password === (await digest(b.password, a.id))),
            "Credenciales inválidas o cuenta no activa.",
          );
          return login("student", a.id, a.generation);
        }
        if (path === "/admin/login") {
          check(
            manager.until < Date.now(),
            "Acceso bloqueado durante 15 minutos.",
            429,
          );
          if (b.demo) {
            check(
              !manager.password,
              "El primer acceso ya se configuró. Ingresa con tu contraseña demo.",
            );
            return login("admin", "admin", manager.generation, true);
          }
          if (
            b.username !== "admin" ||
            manager.password !== (await digest(b.password, "admin"))
          ) {
            if (++manager.failed >= 5) {
              manager.until = Date.now() + 900000;
              manager.failed = 0;
            }
            throw new Failure("Credenciales inválidas.");
          }
          manager.failed = 0;
          return login("admin", "admin", manager.generation);
        }
        if (path === "/auth/register") {
          const email = b.email.trim().toLowerCase();
          check(
            new RegExp(policy.pattern).test(b.studentCode) &&
              (!policy.domain || email.endsWith("@" + policy.domain)) &&
              b.password.length >= 12,
            "Revisa el código, dominio y contraseña.",
          );
          check(
            !db.accounts.some(
              (a) => a.email === email || a.studentCode === b.studentCode,
            ),
            "Correo o código registrado.",
          );
          const id = uuid();
          db.accounts.push({
            ...updateProfile(),
            email,
            id,
            studentCode: b.studentCode,
            password: await digest(b.password, id),
            active: true,
            verified: true,
            profileVersion: 1,
            generation: 1,
          });
          return { message: "Cuenta creada. Ya puedes iniciar sesión." };
        }
        if (
          ["/auth/forgot-password", "/auth/resend-verification"].includes(path)
        ) {
          const a = db.accounts.find(
            (a) =>
              a.email === b.email.toLowerCase() &&
              a.verified === (section === "forgot-password"),
          );
          const challenge = String(100000 + Math.floor(Math.random() * 900000));
          if (a) {
            a.challenge = challenge;
            a.expires = Date.now() + 900000;
          }
          return { challenge };
        }
        if (["/auth/reset-password", "/auth/verify-email"].includes(path)) {
          const a = db.accounts.find(
            (a) =>
              a.challenge &&
              a.challenge === b.token &&
              a.expires! > Date.now() &&
              a.verified === (section === "reset-password"),
          );
          check(a, "Enlace inválido o vencido.");
          if (a.verified) {
            check(b.newPassword.length >= 12, "Mínimo 12 caracteres.");
            a.password = await digest(b.newPassword, a.id);
            a.generation++;
          }
          a.verified = true;
          delete a.challenge;
          return;
        }
      }
      check(
        current &&
          token === current.accessToken &&
          Date.now() < deadline &&
          generation ===
            (current.role === "admin"
              ? manager.generation
              : user?.generation) &&
          (!user || user.active),
        "Inicia sesión para continuar",
        401,
      );
      check(
        (admin ? "admin" : "student") === current.role,
        "Sin permiso para esta acción.",
        403,
      );
      if (current.initial) {
        check(
          method === "POST" &&
            path === "/admin/initial-password" &&
            !manager.password &&
            b.newPassword.length >= 16,
          "Debes establecer una contraseña de 16 caracteres.",
          403,
        );
        manager.password = await digest(b.newPassword, "admin");
        manager.generation++;
        return;
      }
      if (admin && section === "audit" && read) return db.logs.slice();
      if (admin && section === "students" && read)
        return db.accounts.map(profile);
      if (path === "/me" || (admin && section === "students")) {
        const a = admin ? db.accounts.find((x) => x.id === id) : user;
        check(a, "Perfil no encontrado.");
        if (!read) {
          match(a.profileVersion);
          if (admin && ["activate", "suspend"].includes(action)) {
            check(b.reason?.trim(), "Indica el motivo.");
            a.active = action === "activate";
            a.generation++;
          } else Object.assign(a, updateProfile());
          a.profileVersion++;
        }
        return profile(a);
      }
      if (
        !admin &&
        method === "POST" &&
        ["/loans", "/reservations"].includes(path)
      )
        return createEntry(
          db,
          profile(user!),
          data as CreateLoan | CreateReservation,
        );
      if (
        (admin || root === "me") &&
        ["reservations", "loans"].includes(section)
      ) {
        const list = db.entries.filter(
          (e) =>
            (admin || user?.id === e.userId) &&
            "items" in e === (section === "loans"),
        );
        if (read) return list;
        const e = list.find((e) => e.id === id);
        check(e, "Solicitud no encontrada.", 404);
        check(
          admin ? action !== "cancel" : action === "cancel",
          "Acción no autorizada.",
          403,
        );
        match(e.version);
        return transition(db, e, action, b.reason);
      }
      if (admin && kinds.includes(section as Kind)) {
        if (read)
          return db.assets.filter(
            (a) => a.kind === section && a.state !== "retired",
          );
        const old = id ? resource(db, id) : undefined;
        if (old) match(old.version);
        const a = {
          ...(method === "DELETE" || action ? old : (data as Asset)),
          id: id || uuid(),
          kind: section,
          version: (old?.version || 0) + 1,
        } as Asset;
        if (method === "DELETE") a.state = "retired";
        if (action === "adjustments") {
          const delta = Number(b.delta);
          check(
            b.reason.trim() && Number.isSafeInteger(delta) && delta !== 0,
            "Indica cantidad y motivo.",
          );
          a.total += delta;
          a.available += delta;
        }
        check(
          a.name?.trim() &&
            a.code?.trim() &&
            !db.assets.some((x) => x.code === a.code && x.id !== a.id),
          "Nombre o código inválido o duplicado.",
        );
        check(
          Number.isSafeInteger(a.total) &&
            a.available >= 0 &&
            a.total >= a.available &&
            a.total <= 1000000,
          "Stock inválido.",
        );
        if (a.state !== "active")
          check(
            a.available === a.total &&
              !occupied(db, a.id, new Date().toISOString(), "9999"),
            "Hay asignaciones activas o futuras.",
          );
        if (old) Object.assign(old, a);
        else db.assets.push(a);
        return a;
      }
      throw new Failure("Operación no disponible.", 404);
    }
    try {
      const result = await route();
      if (admin) audit("Correcto");
      return result;
    } catch (e) {
      if (admin) audit("Denegado");
      throw e;
    } finally {
      const json = JSON.stringify(db);
      if (json !== raw) localStorage.setItem(key, json);
    }
  });
}
