import { useState } from "react";
import { Link, Navigate, useNavigate, useSearchParams } from "react-router-dom";
import { useForm } from "react-hook-form";
import { z } from "zod";
import { zodResolver } from "@hookform/resolvers/zod";
import { toast } from "sonner";
import { api, demo, useData, session, useApp } from "./api";
import { type Policy, type Session } from "./types";
import { Button, Card, Input, Select, QueryState, useAction } from "./ui";
const names = {
  login: "Iniciar sesión",
  register: "Crear cuenta",
  forgot: "Recuperar contraseña",
  reset: "Restablecer contraseña",
  verify: "Verificar correo",
  admin: "Acceso administrativo",
  initial: "Cambiar contraseña inicial",
};
type Mode = keyof typeof names;
export type Faculty = { name: string; id: string };
export function Access({
  initial = "login",
  modal = false,
}: {
  initial?: Mode;
  modal?: boolean;
}) {
  const [params] = useSearchParams();
  const [mode, set] = useState(initial),
    [token, challenge] = useState(params.get("token") || "");
  const s = useApp((v) => v.session);
  if (
    s &&
    !s.initial &&
    ["login", "admin", "register"].includes(mode)
  )
    return <Navigate to={s.role === "admin" ? "/admin" : "/"} replace />;
  const active = s?.initial ? "initial" : mode;
  const content = (
    <AuthForm
      key={active}
      mode={active}
      set={set}
      token={token}
      challenge={challenge}
    />
  );
  return modal ? content : <Card className="narrow">{content}</Card>;
}
function AuthForm({
  mode,
  set,
  token,
  challenge,
}: {
  mode: Mode;
  set: (m: Mode) => void;
  token: string;
  challenge: (s: string) => void;
}) {
  const nav = useNavigate(),
    { busy, run } = useAction();
  const reg = mode === "register",
    admin = mode === "admin",
    login = mode === "login",
    first = mode === "initial";
  const faculties = useData<Faculty[]>(reg ? "/faculties" : ""),
    policy = useData<Policy>(reg ? "/policies" : "");
  const fields: Record<string, string> = reg
    ? {
        fullName: "Nombres y apellidos",
        facultyId: "Facultad",
        studentCode: "Código de estudiante",
        email: "Correo institucional",
        password: "Contraseña (mínimo 12 caracteres)",
      }
    : login
      ? { identifier: "Código de estudiante", password: "Contraseña" }
      : admin
        ? { username: "Usuario", password: "Contraseña" }
        : first
          ? {
              ...(!demo ? { currentPassword: "Contraseña actual" } : {}),
              newPassword: "Nueva contraseña (mínimo 16 caracteres)",
            }
          : mode === "verify"
            ? { token: "Código de verificación" }
            : mode === "reset"
              ? {
                  token: "Código de recuperación",
                  newPassword: "Nueva contraseña (mínimo 12 caracteres)",
                }
              : { email: "Correo" };
  const schema = z.object(
    Object.fromEntries(
      Object.keys(fields).map((k) => [
        k,
        k === "email"
          ? z.email("Correo inválido")
          : k === "token" && mode === "reset"
            ? z.string().regex(/^\d{6}$/, "Ingresa el código de 6 dígitos")
          : k === "studentCode"
            ? z
                .string()
                .regex(
                  new RegExp(policy.data?.pattern || ".+"),
                  "Formato de código inválido",
                )
            : k.toLowerCase().includes("password")
              ? z
                  .string()
                  .min(
                    k === "newPassword" ? (first ? 16 : 12) : reg ? 12 : 1,
                    "Contraseña demasiado corta",
                  )
              : z
                  .string()
                  .trim()
                  .min(k === "fullName" ? 2 : 1, "Campo obligatorio"),
      ]),
    ),
  );
  const {
    register,
    handleSubmit,
    formState: { errors },
  } = useForm<Record<string, string>>({
    resolver: zodResolver(schema),
    defaultValues: { token, username: "admin" },
  });
  function submit(b: Record<string, string>) {
    return run(async () => {
      if (login || admin) {
        const s = await api<Session>(
          admin ? "/admin/login" : "/auth/login",
          "POST",
          b,
        );
        const destination = useApp.getState().destination;
        session(s);
        if (destination && s.role === "student") nav(destination);
        if (s.initial) {
          toast.warning("Define tu contraseña para continuar");
          return;
        }
        toast.success("Sesión iniciada");
        // Access handles the full-page redirect. Modal login stays on the current route.
      } else if (reg) {
        await api("/auth/register", "POST", b);
        toast.success("Cuenta creada. Ya puedes iniciar sesión.");
        set("login");
      } else if (mode === "forgot") {
        const r = await api<{ challenge?: string }>(
          "/auth/forgot-password",
          "POST",
          b,
        );
        challenge(r?.challenge || "");
        set("reset");
        toast.info(
          demo
            ? "Código simulado para esta prueba"
            : "Si la cuenta existe, recibirás un código en tu correo.",
        );
      } else {
        await api(
          first
            ? "/admin/initial-password"
            : "/auth/" +
                (mode === "verify" ? "verify-email" : "reset-password"),
          "POST",
          b,
        );
        toast.success(
          mode === "verify" ? "Correo verificado" : "Contraseña actualizada",
        );
        if (first || mode === "reset") session(null);
        set(first ? "admin" : "login");
      }
    });
  }
  if (reg && (!policy.data || !faculties.data))
    return <QueryState query={!policy.data ? policy : faculties} />;
  return (
    <form
      className="stack"
      noValidate
      onSubmit={handleSubmit(submit, () =>
        toast.warning("Revisa los campos indicados"),
      )}
    >
      <h2>{names[mode]}</h2>
      {demo && (
        <small>Simulación local. Usa datos y contraseñas ficticios.</small>
      )}
      {!demo && mode === "verify" && (
        <p>Abre el enlace de verificación enviado a tu correo para activar la cuenta.</p>
      )}
      {!demo && mode === "forgot" && (
        <p>Enviaremos un código de recuperación al correo asociado a tu cuenta.</p>
      )}
      {!demo && mode === "reset" && (
        <p>Ingresa el código de 6 dígitos enviado a tu correo. Caduca en 15 minutos.</p>
      )}
      {token && ["verify", "reset"].includes(mode) && demo && (
        <p>Correo simulado. Hemos completado el código de un solo uso.</p>
      )}
      {Object.entries(fields).map(([k, label]) => (
        <label key={k}>
          {label}
          {k === "facultyId" ? (
            <Select {...register(k)}>
              <option value="">Selecciona tu facultad</option>
              {faculties.data?.map((f) => (
                <option key={f.id} value={f.id}>
                  {f.name}
                </option>
              ))}
            </Select>
          ) : (
            <Input
              {...register(k)}
              aria-invalid={!!errors[k]}
              type={
                k.toLowerCase().includes("password")
                  ? "password"
                  : k === "email"
                    ? "email"
                    : "text"
              }
              autoComplete={
                k === "password"
                  ? reg
                    ? "new-password"
                    : "current-password"
                  : k === "newPassword"
                    ? "new-password"
                    : k === "identifier" || k === "username"
                      ? "username"
                      : "off"
              }
            />
          )}
          {k === "studentCode" && <small>Formato {policy.data?.pattern}</small>}
          {errors[k] && <span className="error">{errors[k].message}</span>}
        </label>
      ))}
      <Button type="submit" loading={busy}>
        {login || admin ? "Ingresar" : names[mode]}
      </Button>
      {demo && (login || admin) && (
        <Button
          variant="secondary"
          disabled={busy}
          onClick={() => submit({ demo: "1" })}
        >
          {admin
            ? "Configurar primer acceso demo"
            : "Entrar como estudiante demo"}
        </Button>
      )}
      {login && (
        <div className="between">
          {(["register", "forgot"] as const).map((m) => (
            <button
              type="button"
              key={m}
              className="accent"
              onClick={() => set(m)}
            >
              {names[m]}
            </button>
          ))}
        </div>
      )}
      {login && (
        <Link
          className="muted"
          to="/admin/login"
          onClick={() => useApp.setState({ destination: "", modal: false })}
        >
          Acceso administrativo →
        </Link>
      )}
      {!login && !admin && !first && (
        <Button variant="ghost" onClick={() => set("login")}>
          Volver al inicio de sesión
        </Button>
      )}
    </form>
  );
}
