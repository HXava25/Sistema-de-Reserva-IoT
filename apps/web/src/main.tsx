import { Component, type ReactNode, useEffect, useState } from "react";
import { createRoot } from "react-dom/client";
import { createPortal } from "react-dom";
import {
  BrowserRouter,
  Routes,
  Route,
  Outlet,
  NavLink,
  Link,
  Navigate,
  useLocation,
  useNavigate,
} from "react-router-dom";
import { QueryClientProvider } from "@tanstack/react-query";
import { MotionConfig, motion } from "framer-motion";
import { toast, Toaster } from "sonner";
import {
  Sun,
  Moon,
  UserRound,
  Menu,
  X,
  Landmark,
  CircuitBoard,
  ChevronDown,
  LogOut,
} from "lucide-react";
import {
  api,
  cache,
  session,
  useApp,
  demo,
  requestLogin,
  restoreSession,
} from "./api";
import { kinds, labels } from "./types";
import { Home, Catalog, Schedule } from "./public";
import { Request, clearDraft } from "./request";
import { Access } from "./auth";
import {
  Dashboard,
  History,
  Students,
  Assets,
  Audit,
  MyProfile,
} from "./manage";
import { Card, Button, Modal, useAction } from "./ui";
import "@fontsource-variable/manrope";
import "./style.css";
const notifications = document.createElement("div");
notifications.id = "notifications";
document.body.append(notifications);
function Logo({ fis = false }) {
  const name = fis ? "FIS" : "UNCP",
    [missing, set] = useState(false);
  return (
    <Link
      to="/"
      aria-label={name + " · Inicio"}
      className={"logo " + (fis ? "fis" : "")}
    >
      {missing ? (
        <>
          {fis ? <CircuitBoard /> : <Landmark />}
          {name}
        </>
      ) : (
        <img
          src={"/assets/logos/" + name.toLowerCase() + ".png"}
          alt={name}
          onError={() => set(true)}
        />
      )}
    </Link>
  );
}
function Header() {
  const { light, session: s } = useApp(),
    [menu, set] = useState(""),
    loc = useLocation(),
    nav = useNavigate(),
    { run, busy } = useAction();
  useEffect(() => set(""), [loc.pathname, s?.id]);
  useEffect(() => {
    document.documentElement.dataset.theme = light ? "light" : "dark";
    localStorage.theme = light ? "light" : "dark";
  }, [light]);
  function toggle(v: string) {
    set(menu === v ? "" : v);
  }
  return (
    <header
      onKeyDown={(e) => {
        if (e.key === "Escape") set("");
      }}
      onBlur={(e) => {
        if (!e.currentTarget.contains(e.relatedTarget)) set("");
      }}
    >
      <div className="wrap header">
        <Logo />
        <Link className="brand" to="/">
          Reservas <em>FIS</em>
        </Link>
        <Button
          className="hamb"
          variant="ghost"
          aria-label="Navegación"
          aria-expanded={menu === "nav"}
          onClick={() => toggle("nav")}
        >
          {menu === "nav" ? <X /> : <Menu />}
        </Button>
        <nav aria-label="Principal" className={menu === "nav" ? "open" : ""}>
          {Object.entries({
            "": "Inicio",
            ...labels,
            calendar: "Calendario",
          }).map(([path, title]) => (
            <NavLink end to={"/" + path} key={path}>
              {title}
            </NavLink>
          ))}
        </nav>
        <Button
          variant="ghost"
          aria-label={light ? "Modo oscuro" : "Modo claro"}
          onClick={() => useApp.setState({ light: !light })}
        >
          {light ? <Moon /> : <Sun />}
        </Button>
        <div className="relative">
          {!s ? (
            <Button
              variant="outline"
              className="login"
              aria-label="Iniciar sesión"
              onClick={() => useApp.setState({ modal: true })}
            >
              <UserRound />
              <span>Iniciar sesión</span>
            </Button>
          ) : (
            <>
              <Button
                variant="outline"
                className="login"
                aria-label="Mi cuenta"
                aria-expanded={menu === "account"}
                onClick={() => toggle("account")}
              >
                <UserRound />
                <span>Mi cuenta</span>
                <ChevronDown />
              </Button>
              {menu === "account" && (
                <div className="dropdown card stack">
                  {s.role === "admin" ? (
                    <Link to="/admin">Administración</Link>
                  ) : (
                    <>
                      <Link to="/me/reservations">Mis reservas</Link>
                      <Link to="/me/loans">Mis préstamos</Link>
                      <Link to="/me">Mi perfil</Link>
                    </>
                  )}
                  <Button
                    variant="ghost"
                    loading={busy}
                    onClick={() =>
                      run(async () => {
                        await api("/auth/logout", "POST");
                        clearDraft();
                        session(null);
                        nav("/");
                        toast.success("Sesión cerrada");
                      })
                    }
                  >
                    <LogOut />
                    Cerrar sesión
                  </Button>
                </div>
              )}
            </>
          )}
        </div>
        <Logo fis />
      </div>
    </header>
  );
}
function ProtectedRoute() {
  const s = useApp((v) => v.session);
  if (!s)
    return (
      <Card className="narrow stack">
        <h2>Inicia sesión para continuar</h2>
        <p>Tu selección se conserva.</p>
        <Button onClick={requestLogin}>Iniciar sesión</Button>
      </Card>
    );
  return s.role === "student" ? <Outlet /> : <Denied />;
}
function Denied() {
  return (
    <Card>
      Tu cuenta no tiene acceso a esta página.{" "}
      <Link to="/">Volver al inicio</Link>
    </Card>
  );
}
function AdminRoute() {
  const s = useApp((v) => v.session);
  if (!s || s.initial) return <Navigate to="/admin/login" replace />;
  if (s.role !== "admin") return <Denied />;
  return (
    <>
      <nav className="admin-nav" aria-label="Administración">
        {Object.entries({
          "": "Resumen",
          reservations: "Reservas",
          loans: "Préstamos",
          ...labels,
          students: "Estudiantes",
          audit: "Auditoría",
        }).map(([p, title]) => (
          <NavLink end key={p} to={"/admin" + (p ? "/" + p : "")}>
            {title}
          </NavLink>
        ))}
      </nav>
      <Outlet />
    </>
  );
}
class Boundary extends Component<{ children: ReactNode }, { failed: boolean }> {
  state = { failed: false };
  static getDerivedStateFromError() {
    return { failed: true };
  }
  render() {
    return this.state.failed ? (
      <Card className="stack">
        <h2>No pudimos mostrar esta página</h2>
        <p>Inténtalo de nuevo o vuelve al inicio.</p>
        <Button
          onClick={() => {
            cache.clear();
            this.setState({ failed: false });
          }}
        >
          Reintentar
        </Button>
        <Link to="/">Inicio</Link>
      </Card>
    ) : (
      this.props.children
    );
  }
}
function App() {
  const { modal, light } = useApp(),
    loc = useLocation();
  useEffect(() => {
    void restoreSession();
  }, []);
  useEffect(() => {
    window.scrollTo(0, 0);
  }, [loc.pathname]);
  return (
    <>
      <a href="#main" className="skip">
        Ir al contenido
      </a>
      <Header />
      <motion.main
        id="main"
        className="wrap"
        key={loc.pathname + loc.search}
        initial={{ opacity: 0.65 }}
        animate={{ opacity: 1 }}
        transition={{ duration: 0.22 }}
        onInvalidCapture={() =>
          toast.warning("Revisa los campos del formulario", {
            id: "validation",
          })
        }
      >
        <Boundary>
          <Routes>
            <Route path="/" element={<Home />} />
            {kinds.map((k) => (
              <Route key={k} path={k} element={<Catalog kind={k} />} />
            ))}
            <Route path="calendar" element={<Schedule />} />
            <Route path="login" element={<Access />} />
            <Route path="register" element={<Access initial="register" />} />
            <Route
              path="forgot-password"
              element={<Access initial="forgot" />}
            />
            <Route
              path="verify-email"
              element={<Access initial="verify" />}
            />
            <Route
              path="reset-password"
              element={<Access initial="reset" />}
            />
            <Route path="admin/login" element={<Access initial="admin" />} />
            <Route element={<ProtectedRoute />}>
              <Route path="request" element={<Request />} />
              <Route path="me" element={<MyProfile />} />
              <Route path="me/reservations" element={<History />} />
              <Route path="me/loans" element={<History loan />} />
            </Route>
            <Route path="admin" element={<AdminRoute />}>
              <Route index element={<Dashboard />} />
              <Route path="reservations" element={<History admin />} />
              <Route path="loans" element={<History admin loan />} />
              <Route path="students" element={<Students />} />
              <Route path="audit" element={<Audit />} />
              {kinds.map((k) => (
                <Route key={k} path={k} element={<Assets kind={k} />} />
              ))}
            </Route>
            <Route
              path="*"
              element={
                <Card>
                  <h1>404 · Página no encontrada</h1>
                  <Link to="/">Volver al inicio</Link>
                </Card>
              }
            />
          </Routes>
        </Boundary>
      </motion.main>
      <footer className="wrap between">
        <span>Universidad Nacional del Centro del Perú · Huancayo</span>
        {demo && <span>Demo · Datos simulados</span>}
        <Link to="/admin/login">Acceso administrativo</Link>
      </footer>
      {modal && (
        <Modal
          close={() => useApp.setState({ destination: "", modal: false })}
          title="Acceso de estudiante"
        >
          <Access modal />
        </Modal>
      )}
      {createPortal(
        <Toaster
          position={import.meta.env.VITE_TOAST_POSITION || "bottom-right"}
          richColors
          closeButton
          duration={4000}
          theme={light ? "light" : "dark"}
        />,
        notifications,
      )}
    </>
  );
}
createRoot(document.getElementById("root")!).render(
  <QueryClientProvider client={cache}>
    <BrowserRouter>
      <MotionConfig reducedMotion="user">
        <App />
      </MotionConfig>
    </BrowserRouter>
  </QueryClientProvider>,
);
