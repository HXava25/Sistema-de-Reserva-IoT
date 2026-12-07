import { useState } from "react";
import { Link, useNavigate, useSearchParams } from "react-router-dom";
import {
  Monitor,
  Boxes,
  Cpu,
  CalendarDays,
  ArrowRight,
  ArrowUpRight,
  ChevronLeft,
  ChevronRight,
  MapPin,
  Users,
  Network,
  Bot,
  Code2,
  BrainCircuit,
  Layers3,
  Plus,
} from "lucide-react";
import { toast } from "sonner";
import {
  day,
  addDays,
  isBusinessDay,
  times,
  instant,
  format,
  labels,
  kinds,
  states,
  type Availability,
  type Asset,
  type Kind,
} from "./types";
import { useData, useApp, requestLogin } from "./api";
import {
  Badge,
  Card,
  Button,
  Tabs,
  Input,
  Select,
  DatePicker,
  EmptyState,
  QueryState,
  SearchBox,
} from "./ui";
import { LabArt } from "./LabArt";
type Item = Asset & { busy: boolean };
const icons = { laboratories: Monitor, equipment: Boxes, components: Cpu };
function symbol(a: Asset) {
  const Icon =
    a.kind === "laboratories"
      ? [Monitor, Network, Cpu, Code2, Bot, BrainCircuit][
          Number(a.code.slice(-2)) - 1
        ] || Monitor
      : icons[a.kind];
  return (
    <span className={"symbol " + a.kind}>
      <Icon />
    </span>
  );
}
const status = (a: Item) =>
  a.state !== "active"
    ? a.state
    : a.busy
      ? "busy"
      : !a.available && a.kind === "components"
        ? "empty"
        : "active";
export function useStart() {
  const nav = useNavigate(),
    s = useApp((v) => v.session);
  return (a: Asset, d = "", t = "", qty = 1) => {
    if (s?.role === "admin") {
      toast.warning("Usa una cuenta de estudiante para solicitar recursos.");
      return;
    }
    const params = new URLSearchParams({
      id: a.id,
      kind: a.kind,
      d,
      t,
      qty: String(qty),
    });
    if (s) nav("/request?" + params);
    else useApp.setState({ destination: "/request?" + params });
    if (!s) requestLogin();
  };
}
function Summary({ kind }: { kind: Kind }) {
  const q = useData<Item[]>("/" + kind),
    Icon = icons[kind],
    stock = kind === "components";
  const total = q.data?.length,
    count = q.data?.filter((a) => status(a) === "active").length;
  return (
    <Link to={"/" + kind} className="card summary">
      <span className={"symbol " + kind}>
        <Icon />
      </span>
      <div>
        <h3>{labels[kind]}</h3>
        {q.isError ? (
          <small>Sin información</small>
        ) : (
          <div>
            <strong>{count ?? "–"}</strong>{" "}
            <span>
              de {total ?? "–"} {stock ? "con stock" : "disponibles"}
            </span>
          </div>
        )}
      </div>
      <ArrowUpRight className="muted ml-auto" />
    </Link>
  );
}
export function Home() {
  return (
    <>
      <section className="hero">
        <LabArt />
        <div className="hero-copy">
          <div className="eyebrow">Facultad de Ingeniería de Sistemas</div>
          <h1>
            Reservas y préstamos <em>FIS</em>
          </h1>
          <p>
            Reserva laboratorios y equipos, o solicita componentes electrónicos
            para tus proyectos.
          </p>
          <div className="row">
            <Link className="btn primary lg" to="/calendar">
              <CalendarDays /> Ver disponibilidad
            </Link>
            <Link className="btn outline lg" to="/laboratories">
              Explorar catálogo <ArrowRight />
            </Link>
          </div>
        </div>
      </section>
      <div className="grid3 stats">
        {kinds.map((k) => (
          <Summary key={k} kind={k} />
        ))}
      </div>
      <Schedule home />
    </>
  );
}
export function Catalog({ kind }: { kind: Kind }) {
  const q = useData<Item[]>("/" + kind),
    [text, set] = useState(""),
    [cat, category] = useState(""),
    [state, filter] = useState("");
  const list = q.data?.filter(
    (a) =>
      (a.name + " " + a.code + " " + a.details)
        .toLowerCase()
        .includes(text.toLowerCase()) &&
      (!cat || cat === a.category) &&
      (!state || state === status(a)),
  );
  return (
    <>
      <h1>{labels[kind]}</h1>
      <div className="toolbar row">
        <SearchBox value={text} set={set} />
        {kind !== "laboratories" && (
          <Select
            aria-label="Categoría"
            value={cat}
            onChange={(e) => category(e.target.value)}
          >
            <option value="">Todas las categorías</option>
            {[...new Set(q.data?.map((a) => a.category))].map((c) => (
              <option key={c}>{c}</option>
            ))}
          </Select>
        )}
        <Select
          aria-label="Estado"
          value={state}
          onChange={(e) => filter(e.target.value)}
        >
          <option value="">Todos los estados</option>
          {[
            "active",
            "maintenance",
            kind === "components" ? "empty" : "busy",
          ].map((v) => (
            <option key={v} value={v}>
              {states[v]}
            </option>
          ))}
        </Select>
      </div>
      {q.isError || !list ? (
        <QueryState query={q} />
      ) : list.length ? (
        <div className="grid3">
          {list.map((a) => (
            <AssetCard a={a} key={a.id} />
          ))}
        </div>
      ) : (
        <EmptyState />
      )}
    </>
  );
}
function AssetCard({ a }: { a: Item }) {
  const start = useStart(),
    [qty, set] = useState(1),
    loan = a.kind === "components";
  return (
    <Card className="stack">
      <div className="between">
        {symbol(a)}
        <Badge state={status(a)} />
      </div>
      <div>
        <small>
          {a.code} {a.category}
        </small>
        <h2>{a.name}</h2>
      </div>
      {loan ? (
        <>
          <p>{a.available} unidades disponibles</p>
          <label>
            Cantidad
            <Input
              type="number"
              min={1}
              max={a.available}
              value={qty || ""}
              onChange={(e) => set(+e.target.value)}
            />
          </label>
        </>
      ) : (
        <>
          <div className="row muted">
            <MapPin />
            {a.location}
            {a.kind === "laboratories" && (
              <>
                <Users />
                {a.capacity}
              </>
            )}
          </div>
          <p>{a.details}</p>
        </>
      )}
      <div className="row mt-auto">
        <Button
          disabled={a.state !== "active" || (loan && !a.available)}
          onClick={() =>
            loan && (!Number.isInteger(qty) || qty < 1 || qty > a.available)
              ? toast.warning("Revisa la cantidad")
              : start(a, "", "", qty)
          }
        >
          {loan ? <Plus /> : <CalendarDays />}
          {loan ? "Solicitar préstamo" : "Reservar"}
        </Button>
        {!loan && (
          <Link to={"/calendar?kind=" + a.kind + "&id=" + a.id}>
            Ver horarios
          </Link>
        )}
      </div>
    </Card>
  );
}
export const calendarPath = (id: string, d: string, end = d) =>
  "/availability?" +
  new URLSearchParams({
    resourceId: id,
    from: instant(d, "08:30"),
    to: instant(end, "18:00"),
  });
function DayColumn({ a, d }: { a: Asset; d: string }) {
  const start = useStart(),
    q = useData<Availability>(calendarPath(a.id, d), 5000);
  return (
    <div className="week-day-column">
      {!q.data || q.isError ? (
        <QueryState query={q} />
      ) : (
        <>
          {q.data.blocks.map((b, i) => {
            const state = a.state === "maintenance" ? "maintenance" : b.state,
              title =
                a.name +
                " · " +
                d +
                " " +
                times[i] +
                " · " +
                (state === "free" ? "Libre" : states[state]);
            return (
              <button
                key={b.startsAt}
                className={"week-slot " + state}
                aria-label={title}
                title={title}
                disabled={state !== "free"}
                onClick={() =>
                  Date.parse(b.startsAt) <= Date.now()
                    ? toast.warning("Elige un horario futuro")
                    : start(a, d, times[i])
                }
              />
            );
          })}
          <span className="week-close" aria-hidden="true" />
        </>
      )}
    </div>
  );
}
function AvailabilityGrid({ a, days }: { a: Asset; days: string[] }) {
  const columns = `72px repeat(${days.length}, minmax(120px, 1fr))`;
  return (
    <div className={"week-grid " + (days.length === 1 ? "single" : "")}>
      <div className="week-heading" style={{ gridTemplateColumns: columns }}>
        <span>Hora</span>
        {days.map((d) => (
          <span className="week-day-heading" key={d}>
            {format(instant(d, "08:30"), {
              weekday: "long",
              day: "numeric",
              month: "short",
            })}
          </span>
        ))}
      </div>
      <div className="week-body" style={{ gridTemplateColumns: columns }}>
        <div className="week-axis">
          {times.map((t, i) => (
            <span className={i === times.length - 1 ? "week-closing" : ""} key={t}>
              {t}
            </span>
          ))}
        </div>
        {days.map((d) => (
          <DayColumn key={d} a={a} d={d} />
        ))}
      </div>
    </div>
  );
}
export function Schedule({ home = false }: { home?: boolean }) {
  const [params] = useSearchParams();
  const [kind, setKind] = useState<Kind>(
    params.get("kind") === "equipment" ? "equipment" : "laboratories",
  );
  const [d, set] = useState(day()),
    [mode, view] = useState("Semana"),
    [id, select] = useState(params.get("id") || "");
  const weekly = mode === "Semana",
    q = useData<Item[]>("/" + kind, 5000),
    selected = q.data?.find((a) => a.id === id) || q.data?.[0];
  const base = addDays(d, -((new Date(d).getUTCDay() + 6) % 7));
  const days = weekly
    ? Array.from({ length: 5 }, (_, i) => addDays(base, i))
    : [d];
  return (
    <section className="schedule">
      <div className="between mb-4">
        {home ? (
          <h2>Disponibilidad de laboratorios</h2>
        ) : (
          <h1>Calendario de disponibilidad</h1>
        )}
        {home && (
          <Link className="row accent" to="/calendar">
            Ver calendario completo <ArrowRight />
          </Link>
        )}
      </div>
      {!home && (
        <div className="toolbar row">
          <Tabs
            options={["Laboratorios", "Equipos"]}
            value={labels[kind]}
            change={(v) => {
              setKind(v === "Equipos" ? "equipment" : "laboratories");
              select("");
            }}
          />
          <Select
            aria-label="Recurso"
            value={selected?.id || ""}
            onChange={(e) => select(e.target.value)}
          >
            {q.data?.map((a) => (
              <option value={a.id} key={a.id}>
                {a.name}
              </option>
            ))}
          </Select>
          <Tabs options={["Día", "Semana"]} value={mode} change={view} />
        </div>
      )}
      <Card className="agenda">
        <div className="between agenda-head">
          <div className="row">
            <div className="dates">
              <Button
                variant="ghost"
                size="sm"
                aria-label="Anterior"
                onClick={() => set(addDays(d, weekly ? -7 : -1))}
              >
                <ChevronLeft />
              </Button>
              <label className="date">
                <CalendarDays />
                {format(instant(d, "08:30"), {
                  weekday: "short",
                  day: "numeric",
                  month: "short",
                  year: "numeric",
                })}
                <DatePicker
                  aria-label="Fecha del calendario"
                  value={d}
                  onClick={(e) => e.currentTarget.showPicker?.()}
                  onChange={(e) => {
                    if (e.target.value.length === 10) set(e.target.value);
                  }}
                />
              </label>
              <Button
                variant="ghost"
                size="sm"
                aria-label="Siguiente"
                onClick={() => set(addDays(d, weekly ? 7 : 1))}
              >
                <ChevronRight />
              </Button>
            </div>
            <Button variant="secondary" size="sm" onClick={() => set(day())}>
              Hoy
            </Button>
          </div>
          <div className="legend row">
            <span>
              <i className="free" />
              Libre
            </span>
            <span>
              <i className="busy" />
              Ocupado
            </span>
            <span>
              <i className="maintenance" />
              Mantenimiento
            </span>
          </div>
        </div>
        {!q.data || q.isError ? (
          <QueryState query={q} />
        ) : !selected ? (
          <EmptyState />
        ) : !weekly && !isBusinessDay(d) ? (
          <div className="calendar-closed">No hay atención los sábados ni domingos.</div>
        ) : (
          <div className="scroll" tabIndex={0} aria-label="Calendario semanal, días y horarios">
            <AvailabilityGrid a={selected} days={days} />
          </div>
        )}
      </Card>
      <small className="row mt-3">
        <Layers3 /> Selecciona un bloque libre para reservar · Hora de Perú
      </small>
    </section>
  );
}
