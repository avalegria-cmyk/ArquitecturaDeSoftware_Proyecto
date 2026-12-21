import { RealtimeContext } from "./components/RealtimeContext.jsx";
import {
  lazy,
  Suspense,
  useCallback,
  useEffect,
  useRef,
  useState,
} from "react";
import {
  LayoutDashboard,
  Boxes,
  CalendarDays,
  ArrowLeftRight,
  Wrench,
  ChartNoAxesCombined,
  Users,
  UserRound,
  LogOut,
  Menu,
  PanelLeftClose,
  PanelLeftOpen,
  X,
  ChevronRight,
  LoaderCircle,
  Construction,
  ClipboardCheck,
  FileSignature,
  Building2,
} from "lucide-react";
import { roles, modulesFor } from "../domain/roles.js";
import { Brand } from "./components/Brand.jsx";
import { ApprovalAlert } from "./components/ApprovalAlert.jsx";
import { newArrivals, pendingDecisions } from "../application/approvals.js";
import { playChime, prepareChime } from "../infrastructure/chime.js";
import { Login } from "./modules/account/Login.jsx";
import { Dashboard } from "./modules/dashboard/Dashboard.jsx";
import { Catalog, EquipmentDetail } from "./modules/catalog/Catalog.jsx";
import { Reservations } from "./modules/reservations/Reservations.jsx";
import { Approvals } from "./modules/reservations/Approvals.jsx";
import { Maintenance } from "./modules/maintenance/Maintenance.jsx";
import { Profile } from "./modules/account/Profile.jsx";
import { Users as UsersPage } from "./modules/account/Users.jsx";
import { Reports } from "./modules/reports/Reports.jsx";
import { Labs } from "./modules/labs/Labs.jsx";
// pdf.js es pesado: la página de documentos se descarga solo cuando se abre.
const Documents = lazy(() =>
  import("./modules/documents/Documents.jsx").then((m) => ({
    default: m.Documents,
  })),
);
const nav = {
  inicio: ["Inicio", LayoutDashboard],
  equipos: ["Catálogo de equipos", Boxes],
  laboratorios: ["Laboratorios", Building2],
  reservas: ["Reservas", CalendarDays],
  aprobaciones: ["Aprobaciones", ClipboardCheck],
  prestamos: ["Préstamos", ArrowLeftRight],
  mantenimiento: ["Mantenimiento", Wrench],
  reportes: ["Reportes", ChartNoAxesCombined],
  documentos: ["Documentos", FileSignature],
  usuarios: ["Usuarios", Users],
  perfil: ["Mi perfil", UserRound],
};
const pending = {};
const pagePaths = {
  inicio: "/",
  equipos: "/equipos",
  laboratorios: "/laboratorios",
  reservas: "/reservas",
  aprobaciones: "/aprobaciones",
  prestamos: "/prestamos",
  mantenimiento: "/mantenimiento",
  reportes: "/reportes",
  documentos: "/documentos",
  usuarios: "/usuarios",
  perfil: "/perfil",
};
function pageFromPath(pathname) {
  return (
    Object.keys(pagePaths).find((key) => pagePaths[key] === pathname) ||
    "inicio"
  );
}
export function App({ api, demo }) {
  const [sidebarHidden, setSidebarHidden] = useState(() => {
    try {
      return localStorage.getItem("uniequipos.sidebarHidden") === "true";
    } catch {
      return false;
    }
  });
  useEffect(() => {
    try {
      localStorage.setItem("uniequipos.sidebarHidden", String(sidebarHidden));
    } catch {
      // La barra sigue funcionando si el navegador bloquea el almacenamiento.
    }
  }, [sidebarHidden]);
  const [authNotice, setAuthNotice] = useState("");
  const [liveRevision, setLiveRevision] = useState(0);
  const [liveStatus, setLiveStatus] = useState("connecting");
  const [user, setUser] = useState(null),
    [boot, setBoot] = useState(true),
    [page, setPage] = useState(() => pageFromPath(window.location.pathname)),
    [mobile, setMobile] = useState(false),
    [items, setItems] = useState([]),
    [users, setUsers] = useState([]),
    [selected, setSelected] = useState(null),
    [error, setError] = useState(""),
    [loading, setLoading] = useState(false),
    [revision, setRevision] = useState(0);
  useEffect(() => {
    const onPopState = () => {
      setPage(pageFromPath(window.location.pathname));
      setMobile(false);
      setSelected(null);
    };
    window.addEventListener("popstate", onPopState);
    return () => window.removeEventListener("popstate", onPopState);
  }, []);
  useEffect(() => {
    let active = true;
    api
      .me()
      .then((r) => {
        if (active) setUser(r.user);
      })
      .catch((e) => {
        if (active && e.status !== 401 && !demo) setError(e.message);
      })
      .finally(() => {
        if (active) setBoot(false);
      });
    const expired = () => {
      setUser(null);
      setItems([]);
      setUsers([]);
      setSelected(null);
      setError("Tu sesión terminó. Vuelve a ingresar.");
    };
    window.addEventListener("session-expired", expired);
    return () => {
      active = false;
      window.removeEventListener("session-expired", expired);
    };
  }, [api, demo]);
  useEffect(() => {
    if (!user) return;
    if (
      !modulesFor(user.role).includes(page) ||
      !Object.values(pagePaths).includes(window.location.pathname)
    ) {
      window.history.replaceState(null, "", "/");
      setPage("inicio");
    }
  }, [user, page]);
  useEffect(() => {
    if (!user) return;
    setLiveStatus("connecting");
    return api.subscribeChanges(
      () => setLiveRevision((v) => v + 1),
      setLiveStatus,
    );
  }, [api, user?.id]);
  // Aviso con sonido cuando llega una solicitud que espera mi decisión.
  const knownApprovals = useRef(null);
  const [pendingApprovals, setPendingApprovals] = useState(0);
  const [approvalAlert, setApprovalAlert] = useState(null);
  const closeApprovalAlert = useCallback(() => setApprovalAlert(null), []);
  useEffect(() => prepareChime(), []);
  useEffect(() => {
    knownApprovals.current = null;
    setPendingApprovals(0);
    setApprovalAlert(null);
  }, [user?.id]);
  useEffect(() => {
    if (!user || !modulesFor(user.role).includes("aprobaciones")) return;
    let active = true;
    api
      .approvals()
      .then(({ reservations }) => {
        if (!active) return;
        const pending = pendingDecisions(reservations);
        const arrivals = newArrivals(knownApprovals.current, pending);
        knownApprovals.current = new Set(pending.map((r) => r.id));
        setPendingApprovals(pending.length);
        if (arrivals.length) {
          playChime();
          setApprovalAlert(arrivals);
        }
      })
      .catch(() => {
        // El aviso es un extra: si falla, la página de aprobaciones sigue igual.
      });
    return () => {
      active = false;
    };
  }, [api, user?.id, user?.role, liveRevision]);
  useEffect(() => {
    if (!user) return;
    let active = true;
    if (!liveRevision) setLoading(true);
    setError("");
    Promise.all([
      api.equipment(),
      user.role === "administrador"
        ? api.users()
        : Promise.resolve({ users: [] }),
    ])
      .then(([e, u]) => {
        if (active) {
          setItems(e.equipment);
          setUsers(u.users);
        }
      })
      .catch((e) => {
        if (active) setError(e.message);
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [user, api, revision, liveRevision]);
  async function refreshEquipment() {
    try {
      const result = await api.equipment();
      setItems(result.equipment);
    } catch (error) {
      setError(error.message);
    }
  }
  function navigate(next) {
    if (!modulesFor(user.role).includes(next)) return;
    if (window.location.pathname !== pagePaths[next])
      window.history.pushState(null, "", pagePaths[next]);
    setPage(next);
    if (next === "equipos" || next === "inicio") refreshEquipment();
    setMobile(false);
    setSelected(null);
  }
  async function login(email, password) {
    const r = await api.login(email, password);
    setUser(r.user);
    setAuthNotice("");
    const requested = pageFromPath(window.location.pathname);
    if (!modulesFor(r.user.role).includes(requested)) {
      window.history.replaceState(null, "", "/");
      setPage("inicio");
    } else {
      setPage(requested);
    }
    setError("");
  }
  function passwordChanged(message) {
    setUser(null);
    setItems([]);
    setUsers([]);
    setSelected(null);
    setError("");
    setAuthNotice(message);
  }
  async function logout() {
    try {
      await api.logout();
      setUser(null);
      setItems([]);
      setUsers([]);
      setSelected(null);
      setError("");
    } catch (e) {
      setError(e.message);
    }
  }
  if (boot)
    return (
      <div className="boot">
        <LoaderCircle className="spin" /> Cargando tu espacio…
      </div>
    );
  if (!user)
    return (
      <>
        {authNotice && (
          <div className="success-message" role="status">
            {authNotice}
          </div>
        )}
        {error && !authNotice && (
          <div className="connection-error" role="alert">
            {error}
          </div>
        )}
        <Login onLogin={login} demo={demo} />
      </>
    );
  const allowed = modulesFor(user.role),
    safePage = allowed.includes(page) ? page : "inicio";

  return (
    <div className={"app-shell" + (sidebarHidden ? " sidebar-hidden" : "")}>
      {mobile && (
        <button
          className="sidebar-backdrop"
          aria-label="Cerrar menú"
          onClick={() => setMobile(false)}
        />
      )}
      <aside
        id="main-sidebar"
        className={"sidebar " + (mobile ? "is-open" : "")}
      >
        <Brand />
        <button
          className="mobile-close"
          aria-label="Cerrar menú"
          onClick={() => setMobile(false)}
        >
          <X />
        </button>
        <span className="nav-caption">ESPACIO UNIVERSITARIO</span>
        <nav>
          {allowed.map((k) => {
            const [label, Icon] = nav[k];
            return (
              <button
                key={k}
                className={safePage === k ? "active" : ""}
                onClick={() => navigate(k)}
                aria-current={safePage === k ? "page" : undefined}
              >
                <Icon size={19} />
                <span>{label}</span>
                {k === "aprobaciones" && pendingApprovals > 0 && (
                  <span
                    className="nav-count"
                    aria-label={`${pendingApprovals} por aprobar`}
                  >
                    {pendingApprovals}
                  </span>
                )}
                {pending[k] && (
                  <i className="pending-dot" title="Próxima etapa" />
                )}
              </button>
            );
          })}
        </nav>
        <div className="sidebar-bottom">
          <button
            className="sidebar-profile"
            onClick={() => navigate("perfil")}
          >
            <span className="avatar">{user.name.slice(0, 1)}</span>
            <span>
              <strong>{user.name}</strong>
              <small>{roles[user.role]}</small>
            </span>
            <ChevronRight size={16} />
          </button>
          <button className="logout" onClick={logout}>
            <LogOut size={17} /> Cerrar sesión
          </button>
        </div>
      </aside>
      <div className="workspace">
        <header className="topbar">
          <button
            className="mobile-menu"
            onClick={() => setMobile(true)}
            aria-label="Abrir menú"
          >
            <Menu />
          </button>
          <div className="topbar-navigation">
            <button
              type="button"
              className="sidebar-toggle"
              onClick={() => setSidebarHidden((hidden) => !hidden)}
              aria-label={
                sidebarHidden
                  ? "Mostrar barra lateral"
                  : "Ocultar barra lateral"
              }
              title={
                sidebarHidden
                  ? "Mostrar barra lateral"
                  : "Ocultar barra lateral"
              }
              aria-expanded={!sidebarHidden}
              aria-controls="main-sidebar"
            >
              {sidebarHidden ? (
                <PanelLeftOpen size={21} />
              ) : (
                <PanelLeftClose size={21} />
              )}
            </button>
            <div className="breadcrumb">
              Mi espacio <ChevronRight size={13} />
              <strong>{nav[safePage][0]}</strong>
            </div>
          </div>
          <div className="topbar-user">
            <span className="role-pill">{roles[user.role]}</span>
            <button
              className="avatar"
              aria-label="Ver mi perfil"
              onClick={() => navigate("perfil")}
            >
              {user.name.slice(0, 1)}
            </button>
          </div>
        </header>
        <main>
          <RealtimeContext.Provider value={liveRevision}>
            {approvalAlert && (
              <ApprovalAlert
                arrivals={approvalAlert}
                onOpen={() => {
                  setApprovalAlert(null);
                  navigate("aprobaciones");
                }}
                onClose={closeApprovalAlert}
              />
            )}
            {liveStatus === "reconnecting" && (
              <div className="form-hint" role="status">
                Reconectando…
              </div>
            )}
            {demo && (
              <div className="demo-banner">
                VISTA PREVIA · Datos de ejemplo · Los cambios no se guardan
              </div>
            )}
            {error && (
              <div role="alert" className="error">
                {error}{" "}
                <button
                  className="text-button"
                  onClick={() => setRevision((v) => v + 1)}
                >
                  Reintentar
                </button>
              </div>
            )}
            {loading ? (
              <div className="empty">
                <LoaderCircle className="spin" /> Cargando información…
              </div>
            ) : (
              <>
                {safePage === "inicio" && (
                  <Dashboard
                    api={api}
                    user={user}
                    items={items}
                    onNavigate={navigate}
                    onSelect={setSelected}
                  />
                )}{" "}
                {safePage === "equipos" && (
                  <Catalog
                    items={items}
                    onSelect={setSelected}
                    api={api}
                    user={user}
                    onCreated={(equipment) =>
                      setItems((current) =>
                        [
                          ...current.filter((item) => item.id !== equipment.id),
                          equipment,
                        ].sort((a, b) => a.code.localeCompare(b.code)),
                      )
                    }
                  />
                )}
                {safePage === "reservas" && (
                  <Reservations
                    key="reservas"
                    api={api}
                    user={user}
                    onEquipmentChanged={refreshEquipment}
                  />
                )}{" "}
                {safePage === "prestamos" && (
                  <Reservations
                    key="prestamos"
                    api={api}
                    user={user}
                    loansMode
                    onEquipmentChanged={refreshEquipment}
                  />
                )}
                {safePage === "aprobaciones" && (
                  <Approvals api={api} user={user} />
                )}
                {safePage === "mantenimiento" && <Maintenance api={api} />}
                {safePage === "reportes" && <Reports api={api} />}
                {safePage === "laboratorios" && (
                  <Labs api={api} user={user} onNavigate={navigate} />
                )}
                {safePage === "documentos" && (
                  <Suspense
                    fallback={<p className="form-hint">Cargando documentos…</p>}
                  >
                    <Documents api={api} user={user} />
                  </Suspense>
                )}
                {pending[safePage] && (
                  <>
                    <div className="page-heading">
                      <div>
                        <h1>{nav[safePage][0]}</h1>
                      </div>
                    </div>
                    <div className="empty upcoming">
                      <Construction size={48} />
                      <span className="pill">EN PREPARACIÓN</span>
                      <h2>{pending[safePage][0]}</h2>
                      <p>{pending[safePage][1]}</p>
                      <p>Esta función todavía no está habilitada.</p>
                      <button
                        className="primary"
                        onClick={() => navigate("equipos")}
                      >
                        Consultar catálogo
                      </button>
                    </div>
                  </>
                )}{" "}
                {safePage === "usuarios" && (
                  <UsersPage
                    users={users}
                    user={user}
                    api={api}
                    onPasswordChanged={passwordChanged}
                  />
                )}
                {safePage === "perfil" && (
                  <Profile
                    user={user}
                    api={api}
                    onPasswordChanged={passwordChanged}
                  />
                )}
              </>
            )}
          </RealtimeContext.Provider>
        </main>
      </div>
      <EquipmentDetail
        item={
          selected
            ? items.find((item) => item.id === selected.id) || selected
            : null
        }
        onClose={() => setSelected(null)}
        api={api}
        user={user}
      />
    </div>
  );
}
