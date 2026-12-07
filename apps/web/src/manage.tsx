import { useState, type ReactNode } from "react";
import { Link, useLocation } from "react-router-dom";
import { Plus } from "lucide-react";
import { save, useData } from "./api";
import { type Faculty } from "./auth";
import {
  labels,
  states,
  format,
  type Entry,
  type Asset,
  type Profile,
  type Kind,
  type Log,
} from "./types";
import {
  Badge,
  Button,
  Card,
  Input,
  Select,
  Table,
  QueryState,
  useAction,
  Modal,
} from "./ui";
function Form({
  children,
  submit,
  label = "Guardar",
}: {
  children: ReactNode;
  submit: (v: Record<string, string>) => Promise<void>;
  label?: string;
}) {
  const { busy, run } = useAction();
  return (
    <form
      className="stack"
      onSubmit={(e) => {
        e.preventDefault();
        const data = Object.fromEntries(
          new FormData(e.currentTarget),
        ) as Record<string, string>;
        run(() => submit(data));
      }}
    >
      {children}
      <Button loading={busy} type="submit">
        {label}
      </Button>
    </form>
  );
}
function Reason() {
  return (
    <label>
      Motivo
      <Input name="reason" required maxLength={300} />
    </label>
  );
}
const actions = {
  cancel: "Cancelar solicitud",
  approve: "Aprobar",
  reject: "Rechazar",
  deliver: "Registrar entrega",
  return: "Registrar devolución",
};
export function History({ loan = false, admin = false }) {
  const path = (admin ? "/admin" : "/me") + (loan ? "/loans" : "/reservations"),
    q = useData<Entry[]>(path);
  const [state, set] = useState(""),
    [entry, open] = useState<Entry>(),
    [act, choose] = useState<keyof typeof actions>();
  const close = () => {
    open(undefined);
    choose(undefined);
  };
  const now = new Date().toISOString();
  const options = entry
    ? Object.entries({
        approve: admin && entry.status === "pending",
        reject: admin && entry.status === "pending",
        cancel:
          !admin &&
          ["pending", "approved"].includes(entry.status) &&
          (loan || entry.startsAt > now),
        deliver:
          admin &&
          loan &&
          entry.status === "approved" &&
          entry.startsAt <= now &&
          now < entry.endsAt,
        return:
          admin && loan && ["delivered", "overdue"].includes(entry.status),
      })
        .filter(([, allowed]) => allowed)
        .map(([k]) => k as keyof typeof actions)
    : [];
  return (
    <>
      <h1>
        {admin
          ? loan
            ? "Préstamos"
            : "Reservas"
          : loan
            ? "Mis préstamos"
            : "Mis reservas"}
      </h1>
      {q.isError || !q.data ? (
        <QueryState query={q} />
      ) : (
        <Table
          rows={q.data.filter((e) => !state || state === e.status)}
          filters={
            <Select
              aria-label="Estado"
              value={state}
              onChange={(e) => set(e.target.value)}
            >
              <option value="">Todos los estados</option>
              {[...new Set(q.data.map((e) => e.status))].map((v) => (
                <option key={v} value={v}>
                  {states[v]}
                </option>
              ))}
            </Select>
          }
          headers={[
            "Recurso",
            "Inicio",
            "Fin",
            "Estado",
            admin ? "Estudiante" : "Curso",
            "Acciones",
          ]}
          cells={(e) => [
            e.label,
            format(e.startsAt),
            format(e.endsAt),
            <Badge state={e.status} />,
            admin ? e.applicant.fullName : e.purpose,
            <Button size="sm" variant="secondary" onClick={() => open(e)}>
              Ver detalle
            </Button>,
          ]}
        />
      )}
      {entry && (
        <Modal
          title={act ? actions[act] : "Detalle de solicitud"}
          close={close}
        >
          <div className="stack">
            <Badge state={entry.status} />
            <h3>{entry.label}</h3>
            <p>
              {format(entry.startsAt)} → {format(entry.endsAt)}
            </p>
            <div>
              {entry.applicant.fullName} · {entry.applicant.studentCode}
              <p>{entry.applicant.facultyName}</p>
            </div>
            <p>{entry.purpose}</p>
            {entry.notes && <p>{entry.notes}</p>}
            {entry.reason && <p>Motivo de rechazo · {entry.reason}</p>}
            {act ? (
              <Form
                label="Confirmar"
                submit={async (b) => {
                  await save(
                    path + "/" + entry.id + "/" + act,
                    b,
                    "Estado actualizado",
                    entry.version,
                  );
                  close();
                }}
              >
                {act === "reject" && <Reason />}
              </Form>
            ) : (
              <div className="row">
                {options.map((k) => (
                  <Button
                    key={k}
                    variant={
                      k === "cancel" || k === "reject" ? "danger" : "success"
                    }
                    onClick={() => choose(k)}
                  >
                    {actions[k]}
                  </Button>
                ))}
                {admin &&
                  loan &&
                  entry.status === "approved" &&
                  !options.length && (
                    <small>
                      La entrega se habilita durante el horario solicitado.
                    </small>
                  )}
              </div>
            )}
          </div>
        </Modal>
      )}
    </>
  );
}
function EditProfile({ p, close }: { p: Profile; close?: () => void }) {
  const q = useData<Faculty[]>("/faculties");
  if (!q.data || q.isError) return <QueryState query={q} />;
  return (
    <Form
      submit={async (b) => {
        await save(
          close ? "/admin/students/" + p.id : "/me",
          b,
          "Perfil actualizado",
          p.profileVersion,
          "PATCH",
        );
        close?.();
      }}
    >
      <p>
        {p.studentCode} · {p.email}
      </p>
      <label>
        Nombre completo
        <Input
          name="fullName"
          defaultValue={p.fullName}
          minLength={2}
          maxLength={160}
          required
        />
      </label>
      <label>
        Facultad
        <Select name="facultyId" defaultValue={p.facultyId}>
          {q.data.map((f) => (
            <option key={f.id} value={f.id}>
              {f.name}
            </option>
          ))}
        </Select>
      </label>
    </Form>
  );
}
export function MyProfile() {
  const q = useData<Profile>("/me"),
    back = useLocation().state?.back;
  return (
    <Card className="narrow stack">
      <h1>Mi perfil</h1>
      {q.isError || !q.data ? (
        <QueryState query={q} />
      ) : (
        <EditProfile p={q.data} key={q.data.profileVersion} />
      )}
      {back?.startsWith("/request?") && (
        <Link to={back}>Volver a mi solicitud →</Link>
      )}
    </Card>
  );
}
export function Students() {
  const q = useData<Profile[]>("/admin/students"),
    [p, set] = useState<Profile>(),
    [edit, editing] = useState(false);
  const close = () => set(undefined);
  return (
    <>
      <h1>Estudiantes</h1>
      {!q.data || q.isError ? (
        <QueryState query={q} />
      ) : (
        <Table
          rows={q.data}
          headers={["Nombre", "Código", "Correo", "Estado", "Acciones"]}
          cells={(a) => [
            a.fullName,
            a.studentCode,
            a.email,
            a.active ? "Activo" : "Suspendido",
            <div className="row">
              <Button
                variant="secondary"
                size="sm"
                onClick={() => {
                  editing(true);
                  set(a);
                }}
              >
                Editar
              </Button>
              <Button
                size="sm"
                variant="outline"
                onClick={() => {
                  editing(false);
                  set(a);
                }}
              >
                {a.active ? "Suspender" : "Activar"}
              </Button>
            </div>,
          ]}
        />
      )}
      {p && (
        <Modal title={p.fullName} close={close}>
          {edit ? (
            <EditProfile p={p} close={close} />
          ) : (
            <Form
              label={p.active ? "Suspender" : "Activar"}
              submit={async (b) => {
                await save(
                  "/admin/students/" +
                    p.id +
                    (p.active ? "/suspend" : "/activate"),
                  b,
                  "Acceso actualizado",
                  p.profileVersion,
                );
                close();
              }}
            >
              <Reason />
            </Form>
          )}
        </Modal>
      )}
    </>
  );
}
export function Audit() {
  const q = useData<Log[]>("/admin/audit");
  return (
    <>
      <h1>Auditoría</h1>
      {!q.data || q.isError ? (
        <QueryState query={q} />
      ) : (
        <Table
          rows={q.data}
          headers={[
            "Fecha",
            "Actor",
            "Operación",
            "Referencia o motivo",
            "Resultado",
          ]}
          cells={(r) => [format(r.at), r.actor, r.action, r.target, r.result]}
        />
      )}
    </>
  );
}
export function Dashboard() {
  const reservations = useData<Entry[]>("/admin/reservations"),
    loans = useData<Entry[]>("/admin/loans"),
    inventory = useData<Asset[]>("/admin/components");
  return (
    <>
      <h1>Panel de administración</h1>
      <div className="grid3 mt-6">
        {[reservations, loans].map((q, i) => (
          <Card className="stack" key={i}>
            <h2>{i ? "Préstamos" : "Reservas"}</h2>
            {q.isError || !q.data ? (
              <QueryState query={q} />
            ) : (
              <>
                <strong>{q.data.length} solicitudes</strong>
                {[
                  "pending",
                  "approved",
                  ...(i ? ["delivered", "overdue", "returned"] : ["completed"]),
                ].map((s) => (
                  <div className="between" key={s}>
                    <Badge state={s} />
                    {q.data!.filter((e) => e.status === s).length}
                  </div>
                ))}
              </>
            )}
            <Link className="accent" to={i ? "loans" : "reservations"}>
              Gestionar →
            </Link>
          </Card>
        ))}
        <Card className="stack">
          <h2>Stock bajo</h2>
          {!inventory.data || inventory.isError ? (
            <QueryState query={inventory} />
          ) : (
            inventory.data
              .filter((a) => a.available <= a.threshold)
              .map((a) => (
                <p key={a.id}>
                  {a.name} · {a.available} unidades
                </p>
              ))
          )}
          <Link className="accent" to="components">
            Ver inventario →
          </Link>
        </Card>
      </div>
    </>
  );
}
function AssetStateButton({ asset, path }: { asset: Asset; path: string }) {
  const { busy, run } = useAction();
  const next = asset.state === "active" ? "maintenance" : "active";
  const label = next === "active" ? "Activar" : "Poner en mantenimiento";
  return (
    <Button
      size="sm"
      loading={busy}
      variant={next === "active" ? "primary" : "secondary"}
      onClick={() =>
        run(() =>
          save(
            `${path}/${asset.id}`,
            { ...asset, state: next },
            next === "active"
              ? "Recurso activado"
              : "Recurso puesto en mantenimiento",
            asset.version,
            "PATCH",
          ),
        )
      }
    >
      {label}
    </Button>
  );
}
type Operation = "Nuevo" | "Editar" | "Retirar" | "Ajustar stock";
export function Assets({ kind }: { kind: Kind }) {
  const path = "/admin/" + kind,
    q = useData<Asset[]>(path),
    [op, set] = useState<Operation>(),
    [selected, select] = useState<Asset>();
  function open(action: Operation, a?: Asset) {
    select(a);
    set(action);
  }
  const stock = kind === "components",
    close = () => set(undefined);
  return (
    <>
      <div className="between">
        <h1>{labels[kind]}</h1>
        <Button onClick={() => open("Nuevo")}>
          <Plus />
          Nuevo
        </Button>
      </div>
      {!q.data || q.isError ? (
        <QueryState query={q} />
      ) : (
        <Table
          rows={q.data}
          headers={[
            "Código",
            "Nombre",
            stock ? "Disponible / total" : "Ubicación",
            "Estado operativo",
            "Acciones",
          ]}
          cells={(a) => [
            a.code,
            a.name,
            stock ? a.available + " / " + a.total : a.location,
            a.state === "active" ? "Activo" : "Mantenimiento",
            <div className="row">
              <AssetStateButton asset={a} path={path} />
              {(
                [
                  "Editar",
                  ...(stock ? ["Ajustar stock"] : []),
                  "Retirar",
                ] as Operation[]
              ).map((v) => (
                <Button
                  key={v}
                  size="sm"
                  variant={v === "Retirar" ? "danger" : "secondary"}
                  onClick={() => open(v, a)}
                >
                  {v}
                </Button>
              ))}
            </div>,
          ]}
        />
      )}
      {op && (
        <Modal
          title={op + " · " + (selected?.name || labels[kind])}
          close={close}
        >
          <Form
            label={op === "Retirar" ? "Confirmar retiro" : "Guardar"}
            submit={async (b) => {
              const target = path + (selected ? "/" + selected.id : "");
              if (op === "Retirar")
                await save(
                  target,
                  b,
                  "Recurso retirado",
                  selected?.version,
                  "DELETE",
                );
              else if (op === "Ajustar stock")
                await save(
                  target + "/adjustments",
                  b,
                  "Stock actualizado",
                  selected?.version,
                );
              else
                await save(
                  target,
                  {
                    details: "",
                    category: "",
                    location: "",
                    ...selected,
                    ...b,
                    code: b.code.trim().toUpperCase(),
                    name: b.name.trim(),
                    capacity: Number(b.capacity || 1),
                    threshold: Number(b.threshold || 0),
                    total: selected?.total ?? Number(b.total || 0),
                    available: selected?.available ?? Number(b.total || 0),
                  },
                  "Catálogo actualizado",
                  selected?.version,
                  selected ? "PATCH" : "POST",
                );
              close();
            }}
          >
            {op === "Retirar" ? (
              <Reason />
            ) : op === "Ajustar stock" ? (
              <>
                <label>
                  Variación (+ entrada / − salida)
                  <Input required name="delta" type="number" />
                </label>
                <Reason />
              </>
            ) : (
              <>
                {Object.entries({
                  code: "Código",
                  name: "Nombre",
                  ...(kind !== "laboratories"
                    ? { category: "Categoría" }
                    : { capacity: "Capacidad" }),
                  ...(stock
                    ? {
                        threshold: "Umbral de stock bajo",
                        ...(!selected ? { total: "Stock inicial" } : {}),
                      }
                    : {
                        location: "Ubicación",
                        details:
                          kind === "equipment" ? "Modelo" : "Equipamiento",
                      }),
                }).map(([k, title]) => (
                  <label key={k}>
                    {title}
                    <Input
                      name={k}
                      required
                      type={
                        ["threshold", "total", "capacity"].includes(k)
                          ? "number"
                          : "text"
                      }
                      min={k === "capacity" ? 1 : 0}
                      max={1000000}
                      maxLength={160}
                      defaultValue={selected?.[k as keyof Asset]}
                    />
                  </label>
                ))}
                <label>
                  Estado
                  <Select name="state" defaultValue={selected?.state}>
                    <option value="active">Activo</option>
                    <option value="maintenance">Mantenimiento</option>
                  </Select>
                </label>
              </>
            )}
          </Form>
        </Modal>
      )}
    </>
  );
}
