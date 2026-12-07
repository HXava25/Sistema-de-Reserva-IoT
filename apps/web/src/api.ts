import { create } from "zustand";
import { QueryClient, useQuery } from "@tanstack/react-query";
import axios from "axios";
import { toast } from "sonner";
import { Failure, uuid, type Method, type Session } from "./types";
export const demo = import.meta.env.VITE_API_MODE === "mock";
export const cache = new QueryClient({
  defaultOptions: { queries: { retry: false, staleTime: 5000 } },
});
export const useApp = create(() => ({
  session: null as Session | null,
  destination: "",
  modal: false,
  light: localStorage.theme === "light",
}));
export function session(value: Session | null) {
  cache.clear();
  useApp.setState({ session: value, destination: "", modal: false });
}
export async function restoreSession() {
  if (demo) return;
  try {
    const response = await axios.post<Session>(
      "/api/v1/auth/refresh",
      {},
      {
        withCredentials: true,
        timeout: 6000,
        headers: { "X-FIS-Request": "1" },
      },
    );
    useApp.setState({ session: response.data });
  } catch (error) {
    if (axios.isAxiosError(error) && error.response?.status !== 401)
      toast.error("No se pudo restaurar la sesión.");
  }
}
export function requestLogin() {
  toast.info("Inicia sesión para continuar");
  useApp.setState({ modal: true });
}
const client = axios.create({
  baseURL: "/api/v1",
  withCredentials: true,
  timeout: 6000,
  headers: { "X-FIS-Request": "1" },
});
client.interceptors.request.use((config) => {
  const token = useApp.getState().session?.accessToken;
  if (token) config.headers.set("Authorization", "Bearer " + token);
  return config;
});
let refreshing: Promise<Session> | undefined;
async function refresh() {
  return (refreshing ??= navigator.locks
    .request(
      "fis-refresh",
      async () => (await client.post<Session>("/auth/refresh")).data,
    )
    .then<Session>((v) => v)
    .finally(() => {
      refreshing = undefined;
    }));
}
client.interceptors.response.use(
  (r) => r,
  async (e) => {
    const config = e.config,
      old = useApp.getState().session;
    if (
      e.response?.status === 401 &&
      old &&
      !old.initial &&
      !config.retried &&
      !config.url.startsWith("/auth/")
    ) {
      config.retried = true;
      const next = await refresh();
      if (next.id !== old.id || useApp.getState().session?.id !== old.id)
        throw new Failure("La cuenta cambió.", 401);
      useApp.setState({ session: next });
      return client(config);
    }
    throw new Failure(
      e.response?.data?.message || "Servicio no disponible.",
      e.response?.status || 503,
    );
  },
);
export async function api<T>(
  path: string,
  method: Method = "GET",
  data?: unknown,
  version?: number,
): Promise<T> {
  const old = useApp.getState().session;
  try {
    if (demo)
      return (await (
        await import("./mock")
      ).mock(method, path, data, old?.accessToken, version)) as T;
    const r = await client({
      url: path,
      method,
      data,
      headers: {
        "Idempotency-Key": method === "GET" ? undefined : uuid(),
        "If-Match": version === undefined ? undefined : String(version),
      },
    });
    if (
      method === "GET" &&
      r.data &&
      Array.isArray(r.data.items) &&
      "nextCursor" in r.data
    ) {
      const items = [...r.data.items];
      const seen = new Set<string>();
      let cursor = r.data.nextCursor;
      while (cursor) {
        if (seen.has(cursor) || seen.size >= 100)
          throw new Failure("No se pudo cargar la lista completa.", 503);
        seen.add(cursor);
        const page = await client.get(path, { params: { cursor, limit: 100 } });
        items.push(...page.data.items);
        cursor = page.data.nextCursor;
      }
      return items as T;
    }
    if (typeof r.data === "string" && r.data.length)
      throw new Failure("Respuesta del servicio inválida.", 503);
    return r.data;
  } catch (e) {
    if (
      e instanceof Failure &&
      e.status === 401 &&
      old &&
      old.id === useApp.getState().session?.id
    ) {
      session(null);
      toast.warning("Tu sesión expiró");
      if (old.role === "student") requestLogin();
    } else
      toast.error(e instanceof Error ? e.message : "Servicio no disponible", {
        id: path,
      });
    throw e;
  }
}
export function useData<T>(path: string, refetchInterval?: number) {
  const id = useApp((s) => s.session?.id);
  return useQuery({
    queryKey: [path, id],
    queryFn: () => api<T>(path),
    enabled: !!path,
    refetchInterval:
      refetchInterval ?? (path.startsWith("/admin") ? false : 30000),
  });
}
export async function save(
  path: string,
  data: unknown,
  message: string,
  version?: number,
  method: Method = "POST",
) {
  await api(path, method, data, version);
  toast.success(message);
  void cache.invalidateQueries();
}
window.addEventListener("storage", (e) => {
  if (e.key === "fis-demo-v1" && e.newValue && e.oldValue) {
    const changed = (raw: string) => {
      const { logs, ...rest } = JSON.parse(raw);
      return JSON.stringify(rest);
    };
    if (changed(e.newValue) !== changed(e.oldValue))
      void cache.invalidateQueries();
  }
});
