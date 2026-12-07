import {
  useRef,
  useEffect,
  useState,
  useId,
  type ReactNode,
  type ButtonHTMLAttributes,
  type ComponentProps,
} from "react";
import { LoaderCircle, X, Search, Inbox, RefreshCw, Check } from "lucide-react";
import { toast } from "sonner";
import { states, times } from "./types";
export function Button({
  variant = "primary",
  size = "md",
  loading,
  children,
  className = "",
  ...p
}: ButtonHTMLAttributes<HTMLButtonElement> & {
  variant?:
    "primary" | "secondary" | "ghost" | "outline" | "danger" | "success";
  size?: "sm" | "md" | "lg";
  loading?: boolean;
}) {
  return (
    <button
      type="button"
      {...p}
      disabled={p.disabled || loading}
      aria-busy={loading}
      className={["btn", variant, size, className].join(" ")}
    >
      {loading && <LoaderCircle className="animate-spin" />}
      {children}
    </button>
  );
}
export const Input = (p: ComponentProps<"input">) => <input {...p} />;
export const Select = (p: ComponentProps<"select">) => <select {...p} />;
export const DatePicker = (p: ComponentProps<"input">) => (
  <Input {...p} type="date" required />
);
export const TimePicker = ({
  allowClosingTime = false,
  ...p
}: ComponentProps<"select"> & { allowClosingTime?: boolean }) => (
  <Select {...p}>
    {(allowClosingTime ? times : times.slice(0, -1)).map((t) => (
      <option key={t}>{t}</option>
    ))}
  </Select>
);
export const Card = ({
  children,
  className = "",
}: {
  children: ReactNode;
  className?: string;
}) => <section className={"card " + className}>{children}</section>;
export const Badge = ({ state }: { state: string }) => (
  <span className={"badge " + state}>
    <i />
    {states[state] || state}
  </span>
);
export function Modal({
  title,
  close,
  children,
}: {
  title: string;
  close: () => void;
  children: ReactNode;
}) {
  const ref = useRef<HTMLDialogElement>(null),
    id = useId();
  useEffect(() => {
    const node = ref.current!,
      host = document.getElementById("notifications")!;
    node.showModal();
    node.append(host);
    return () => {
      document.body.append(host);
      node.close();
    };
  }, []);
  return (
    <dialog ref={ref} onCancel={close} aria-labelledby={id}>
      <div className="between">
        <h2 id={id}>{title}</h2>
        <Button variant="ghost" aria-label="Cerrar" onClick={close}>
          <X />
        </Button>
      </div>
      {children}
    </dialog>
  );
}
export function EmptyState({ text = "No hay resultados" }: { text?: string }) {
  return (
    <div className="empty">
      <Inbox />
      {text}
    </div>
  );
}
export function Skeleton() {
  return (
    <div role="status" className="empty animate-pulse">
      Cargando…
    </div>
  );
}
export function QueryState({
  query: q,
}: {
  query: { isError: boolean; refetch: () => unknown };
}) {
  return q.isError ? (
    <div className="empty">
      Sin información{" "}
      <Button variant="outline" onClick={() => q.refetch()}>
        <RefreshCw /> Reintentar
      </Button>
    </div>
  ) : (
    <Skeleton />
  );
}
export function Tabs<T extends string>({
  options,
  value,
  change,
}: {
  options: T[];
  value: T;
  change: (v: T) => void;
}) {
  return (
    <div className="tabs">
      {options.map((o) => (
        <button
          type="button"
          key={o}
          aria-pressed={o === value}
          onClick={() => change(o)}
        >
          {o}
        </button>
      ))}
    </div>
  );
}
export function Stepper({ step }: { step: number }) {
  return (
    <ol className="steps">
      {["Selección", "Horario", "Confirmación"].map((v, i) => (
        <li key={v} aria-current={i === step ? "step" : undefined}>
          <b>{i < step ? <Check size={16} /> : i + 1}</b>
          {v}
        </li>
      ))}
    </ol>
  );
}
export function useAction() {
  const [busy, set] = useState(false);
  async function run(fn: () => Promise<unknown>) {
    if (busy) return;
    set(true);
    const timer = setTimeout(
      () => toast.loading("Procesando…", { id: "loading" }),
      500,
    );
    try {
      await fn();
    } catch {
      /* API reports failures */
    } finally {
      clearTimeout(timer);
      toast.dismiss("loading");
      set(false);
    }
  }
  return { busy, run };
}
export function SearchBox({
  value,
  set,
}: {
  value: string;
  set: (s: string) => void;
}) {
  return (
    <label className="search">
      <Search />
      <Input
        aria-label="Buscar"
        placeholder="Buscar…"
        value={value}
        onChange={(e) => set(e.target.value)}
      />
    </label>
  );
}
export function Table<T>({
  rows,
  headers,
  cells,
  filters,
}: {
  rows: T[];
  headers: string[];
  cells: (r: T) => ReactNode[];
  filters?: ReactNode;
}) {
  const [q, set] = useState(""),
    [index, page] = useState(0);
  const list = rows.filter((r) =>
    JSON.stringify(r).toLowerCase().includes(q.toLowerCase()),
  );
  const pages = Math.max(1, Math.ceil(list.length / 8)),
    n = Math.min(index, pages - 1);
  return (
    <>
      <div className="row toolbar" onChange={() => page(0)}>
        <SearchBox value={q} set={set} />
        {filters}
      </div>
      {!list.length ? (
        <EmptyState />
      ) : (
        <>
          <div className="scroll">
            <table>
              <thead>
                <tr>
                  {headers.map((h) => (
                    <th key={h}>{h}</th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {list.slice(n * 8, n * 8 + 8).map((r, i) => (
                  <tr key={i}>
                    {cells(r).map((c, j) => (
                      <td key={j}>{c}</td>
                    ))}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <div className="row justify-end mt-4">
            <Button
              variant="outline"
              size="sm"
              disabled={!n}
              onClick={() => page(n - 1)}
            >
              Anterior
            </Button>
            {n + 1} / {pages}
            <Button
              size="sm"
              variant="outline"
              disabled={n + 1 === pages}
              onClick={() => page(n + 1)}
            >
              Siguiente
            </Button>
          </div>
        </>
      )}
    </>
  );
}
