import { useState } from "react";
import { Link, useSearchParams, useNavigate } from "react-router-dom";
import { toast } from "sonner";
import { save, useData, useApp } from "./api";
import { calendarPath } from "./public";
import {
  addDays,
  day,
  isBusinessDay,
  nextBusinessDay,
  times,
  instant,
  labels,
  type Asset,
  type Profile,
  type Kind,
  type Availability,
  type Policy,
} from "./types";
import { type Faculty } from "./auth";
import {
  Stepper,
  Card,
  Select,
  Button,
  Input,
  DatePicker,
  TimePicker,
  QueryState,
  useAction,
} from "./ui";
type Draft = {
  step: number;
  kind: Kind;
  id: string;
  quantities: Record<string, number>;
  d: string;
  end: string;
  from: string;
  to: string;
  purpose: string;
  notes: string;
};
let saved: { key: string; draft: Draft } | undefined;
export function clearDraft() {
  saved = undefined;
}
export function Request() {
  const nav = useNavigate(),
    [params] = useSearchParams(),
    { busy, run } = useAction();
  const key = useApp((s) => s.session?.id) + params.toString();
  const [draft, set] = useState<Draft>(() => {
    if (saved?.key === key) return saved.draft;
    const id = params.get("id") || "",
      d = params.get("d") || nextBusinessDay(day()),
      t = params.get("t") || "08:30";
    return {
      id,
      kind:
        params.get("kind") === "components"
          ? "components"
          : params.get("kind") === "equipment"
            ? "equipment"
            : "laboratories",
      quantities: { [id]: Number(params.get("qty") || 1) },
      d,
      end: d,
      from: t,
      to: times[times.indexOf(t) + 1] || "09:00",
      step: 0,
      purpose: "",
      notes: "",
    };
  });
  function update(p: Partial<Draft>) {
    const next = { ...draft, ...p };
    set(next);
    saved = { key, draft: next };
  }
  const { step, kind, id, quantities, d, end, from, to, purpose, notes } =
      draft,
    loan = kind === "components";
  const assets = useData<Asset[]>("/" + kind),
    me = useData<Profile>("/me"),
    fac = useData<Faculty[]>("/faculties"),
    policy = useData<Policy>("/policies");
  const validDate = (v: string) =>
    /^\d{4}-\d\d-\d\d$/.test(v) && Number.isFinite(Date.parse(v));
  const blocks = useData<Availability>(
    !loan && id && validDate(d) ? calendarPath(id, d) : "",
  );
  for (const q of [assets, me, fac, policy])
    if (!q.data || q.isError) return <QueryState query={q} />;
  const p = policy.data!,
    profile = me.data!,
    list = assets.data!.filter((a) => a.state === "active");
  const selected = list.filter((a) =>
    loan ? quantities[a.id] > 0 : a.id === id,
  );
  const summary = selected
    .map((a) => a.name + (loan ? " × " + quantities[a.id] : ""))
    .join(", ");
  function next() {
    if (
      !selected.length ||
      (loan &&
        Object.entries(quantities).some(
          ([k, n]) =>
            n &&
            (!Number.isInteger(n) ||
              n < 0 ||
              n > (list.find((a) => a.id === k)?.available ?? 0)),
        ))
    ) {
      update({ step: 0 });
      toast.warning("Revisa la selección y las cantidades.");
      return;
    }
    if (!step) {
      update({ step: 1 });
      return;
    }
    if (
      !validDate(d) ||
      (loan && !validDate(end)) ||
      !times.slice(0, -1).includes(from) ||
      !times.includes(to)
    ) {
      toast.warning("Completa el horario");
      return;
    }
    if (!isBusinessDay(d) || (loan && !isBusinessDay(end))) {
      toast.warning("La atención es de lunes a viernes.");
      return;
    }
    const startsAt = instant(d, from),
      endsAt = instant(loan ? end : d, to),
      gap = (Date.parse(startsAt) - Date.now()) / 3600000;
    if (
      startsAt >= endsAt ||
      gap <= 0 ||
      (!loan &&
        (gap < p.minHours ||
          gap > p.maxDays * 24 ||
          Date.parse(endsAt) - Date.parse(startsAt) > p.maxHours * 3600000))
    ) {
      update({ step: 1 });
      toast.warning("Revisa el intervalo y la anticipación.");
      return;
    }
    if (
      !loan &&
      (!blocks.data ||
        blocks.isError ||
        blocks.data.blocks.some(
          (b) =>
            b.state === "busy" && b.startsAt < endsAt && b.endsAt > startsAt,
        ))
    ) {
      update({ step: 1 });
      toast.error("Horario ocupado o sin información.");
      return;
    }
    if (step === 1) {
      update({ step: 2 });
      return;
    }
    if (purpose.trim().length < 3) {
      toast.warning("Indica el motivo o curso");
      return;
    }
    const { fullName, studentCode, facultyId, profileVersion } = profile;
    const route = loan ? "/loans" : "/reservations";
    run(async () => {
      await save(
        route,
        {
          startsAt,
          endsAt,
          purpose,
          notes,
          applicant: { fullName, studentCode, facultyId, profileVersion },
          ...(loan
            ? {
                items: selected.map((a) => ({
                  componentId: a.id,
                  quantity: quantities[a.id],
                })),
              }
            : { resourceId: id }),
        },
        "Solicitud enviada para aprobación",
      );
      clearDraft();
      nav("/me" + route);
    });
  }
  return (
    <Card className="form-card stack">
      <h1>{loan ? "Solicitar préstamo" : "Nueva reserva"}</h1>
      <Stepper step={step} />
      {step === 0 ? (
        loan ? (
          <>
            {list.map((a) => (
              <label className="between" key={a.id}>
                {a.name} · {a.available} disponibles
                <Input
                  className="qty"
                  type="number"
                  min={0}
                  max={a.available}
                  value={quantities[a.id] || ""}
                  placeholder="0"
                  onChange={(e) =>
                    update({
                      quantities: { ...quantities, [a.id]: +e.target.value },
                    })
                  }
                />
              </label>
            ))}
            <Button variant="ghost" onClick={() => update({ quantities: {} })}>
              Limpiar selección
            </Button>
          </>
        ) : (
          <>
            <label>
              Tipo
              <Select
                value={kind}
                onChange={(e) =>
                  update({ kind: e.target.value as Kind, id: "" })
                }
              >
                <option value="laboratories">Laboratorios</option>
                <option value="equipment">Equipos</option>
              </Select>
            </label>
            <label>
              {labels[kind]}
              <Select
                value={id}
                onChange={(e) => update({ id: e.target.value })}
              >
                <option value="">Selecciona un recurso</option>
                {list.map((a) => (
                  <option key={a.id} value={a.id}>
                    {a.code} · {a.name}
                  </option>
                ))}
              </Select>
            </label>
          </>
        )
      ) : (
        <h3>{summary}</h3>
      )}
      {step === 1 && (
        <>
          <p>
            Hora de Perú.{" "}
            {loan
              ? "El stock se asigna al aprobarse."
              : "Anticipación de " +
                p.minHours +
                " h a " +
                p.maxDays +
                " días. Máximo " +
                p.maxHours +
                " h."}
          </p>
          <div className="pair">
            <label>
              Fecha de inicio
              <DatePicker
                value={d}
                min={day()}
                onChange={(e) =>
                  update({
                    d: e.target.value,
                    end: e.target.value > end ? e.target.value : end,
                  })
                }
              />
            </label>
            <label>
              Hora de inicio
              <TimePicker
                value={from}
                onChange={(e) => update({ from: e.target.value })}
              />
            </label>
          </div>
          <div className="pair">
            {loan && (
              <label>
                Fecha de devolución
                <DatePicker
                  min={d}
                  value={end}
                  onChange={(e) => update({ end: e.target.value })}
                />
              </label>
            )}
            <label>
              Hora de fin
              <TimePicker
                value={to}
                allowClosingTime
                onChange={(e) => update({ to: e.target.value })}
              />
            </label>
          </div>
          {!loan &&
            validDate(d) &&
            (blocks.isError || !blocks.data ? (
              <QueryState query={blocks} />
            ) : (
              <small>
                Bloques ocupados de 30 min ·{" "}
                {blocks.data.blocks
                  .map((b, i) => (b.state === "busy" ? times[i] : ""))
                  .filter(Boolean)
                  .join(", ") || "Ninguno"}
              </small>
            ))}
        </>
      )}
      {step === 2 && (
        <>
          <p>
            {d} {from} → {loan ? end : ""} {to}
          </p>
          <label>
            Nombre completo
            <Input readOnly value={profile.fullName} />
          </label>
          <label>
            Facultad
            <Select disabled value={profile.facultyId}>
              {fac.data!.map((f) => (
                <option key={f.id} value={f.id}>
                  {f.name}
                </option>
              ))}
            </Select>
          </label>
          <label>
            Código de estudiante
            <Input readOnly value={profile.studentCode} />
          </label>
          <Link
            className="accent"
            to="/me"
            state={{ back: "/request?" + params }}
          >
            Corregir datos en mi perfil
          </Link>
          <label>
            Motivo o curso
            <Input
              value={purpose}
              maxLength={300}
              onChange={(e) => update({ purpose: e.target.value })}
            />
          </label>
          <label>
            Observaciones (opcional)
            <textarea
              value={notes}
              maxLength={1000}
              onChange={(e) => update({ notes: e.target.value })}
            />
          </label>
        </>
      )}
      <div className="between">
        <Button
          variant="outline"
          disabled={busy}
          onClick={() =>
            step ? update({ step: step - 1 }) : (clearDraft(), nav("/" + kind))
          }
        >
          Volver
        </Button>
        <Button loading={busy} onClick={next}>
          {step === 2 ? "Confirmar solicitud" : "Continuar"}
        </Button>
      </div>
    </Card>
  );
}
