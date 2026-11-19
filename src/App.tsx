import { useEffect, useRef, useState } from "react"
import { api, ApiError, emptyData } from "./api"
import type {
  Cut,
  CutIssue,
  CutMilestone,
  Shipment,
  CatalogKind,
  Data,
  User,
  GarmentIcon,
  BankAccount,
} from "./api"

import { Icon, GarmentIconView, garmentOptions } from "./components/icons"
import type { IconName } from "./components/icons"
import { Empty, ModalShell, Stat, Status } from "./components/ui"
import { SettingsPage } from "./pages/SettingsPage"
import CuttingNotesPage from "./pages/CuttingNotesPage"
import ShipmentsPage from "./pages/ShipmentsPage"
import CutAttributes from "./components/CutAttributes"
import { KeyboardShortcuts } from "./components/KeyboardShortcuts"
import { PrintLabel } from "./components/PrintLabel"
import { InstallApp } from "./components/InstallApp"
import {
  IssueForm,
  LoginForm,
  MilestoneForm,
  NewCutForm,
  ReceiveForm,
} from "./components/forms"
import {
  colorClass,
  dateKeyInSaoPaulo,
  formatConfirmedAt,
  formatLocalDateTime,
  number,
  parseConfirmedAt,
  statusOf,
  remainingOf,
  toDateTimeLocal,
  withCatalogDefaults,
} from "./utils"

// Theme management
const THEME_KEY = "stargold-theme"
function getInitialTheme(): "light" | "dark" {
  if (typeof window === "undefined") return "light"
  const saved = localStorage.getItem(THEME_KEY)
  if (saved === "light" || saved === "dark") return saved
  return window.matchMedia("(prefers-color-scheme: dark)").matches ? "dark" : "light"
}

type Page = "overview" | "cuts" | "shipments" | "banks" | "catalog" | "reports" | "settings" | "cuttingNotes"
type Modal = { type: "new" } | {
  type: "receive"
  cutId?: string
  shipmentId?: string
} | {
  type: "assign"
  cutIds: string[]
} | {
  type: "detail"
  cutId: string
} | {
  type: "milestone"
  cutId: string
} | {
  type: "issue"
  cutId: string
} | { type: "bank" } | { type: "bankAccess"; account: BankAccount } | { type: "help" } | { type: "login" } | {
  type: "catalogDelete"
  kind: CatalogKind
  value: string
} | {
  type: "printLabel"
  cutId: string
} | null
const navItems: {
  id: Page
  label: string
  icon: IconName
}[] = [
  { id: "overview", label: "Visão geral", icon: "grid" },
  { id: "cuts", label: "Cortes", icon: "cuts" },
  { id: "cuttingNotes", label: "O que vou cortar?", icon: "cuts" },
  { id: "shipments", label: "Remessas", icon: "box" },
  { id: "banks", label: "Bancas", icon: "users" },
  { id: "catalog", label: "Catálogo", icon: "shirt" },
  { id: "reports", label: "Relatórios", icon: "chart" },
]

function dateInputKey(date: Date) {
  const year = date.getFullYear()
  const month = String(date.getMonth() + 1).padStart(2, "0")
  const day = String(date.getDate()).padStart(2, "0")
  return `${year}-${month}-${day}`
}

function mondayOfWeek(date: Date) {
  const monday = new Date(date.getFullYear(), date.getMonth(), date.getDate(), 12)
  monday.setDate(monday.getDate() - ((monday.getDay() + 6) % 7))
  return dateInputKey(monday)
}

function shiftDateKey(value: string, days: number) {
  const [year, month, day] = value.split("-").map(Number)
  return dateInputKey(new Date(year, month - 1, day + days, 12))
}

function formatDateKey(value: string) {
  const [year, month, day] = value.split("-")
  return `${day}/${month}/${year}`
}

export default function App() {
  const [data, setData] = useState<Data>(emptyData)
  const [user, setUser] = useState<User | null>(null)
  const [authLoading, setAuthLoading] = useState(true)
  const [authError, setAuthError] = useState("")
  const [syncError, setSyncError] = useState("")
  const [busy, setBusy] = useState(false)
  const mutationLock = useRef(false)
  const requestVersion = useRef(0)
  const [page, setPage] = useState<Page>("overview")
  const role = user?.role || "bank"
  const activeBank = user?.bank || ""
  const [modal, setModal] = useState<Modal>(null)
  const [mobileMenu, setMobileMenu] = useState(false)
  const [search, setSearch] = useState("")
  const [cutTab, setCutTab] = useState("Todos os cortes")
  const [selectedCutIds, setSelectedCutIds] = useState<string[]>([])
  const [reportBank, setReportBank] = useState("all")
  const [reportWeekStart, setReportWeekStart] = useState(() =>
    mondayOfWeek(new Date()),
  )
  const [bankFilter, setBankFilter] = useState("Todas as bancas")
  const [showFilters, setShowFilters] = useState(false)
  const [toast, setToast] = useState("")
  const [catalogType, setCatalogType] = useState<CatalogKind>("models")
  const [catalogValue, setCatalogValue] = useState("")
  const [catalogEditing, setCatalogEditing] = useState<string | null>(null)
  const [catalogModelIcon, setCatalogModelIcon] =
    useState<GarmentIcon>("hoodie")
  const [notificationOpen, setNotificationOpen] = useState(false)
  const toastTimer = useRef<ReturnType<typeof setTimeout> | null>(null)
  const [theme, setTheme] = useState<"light" | "dark">(getInitialTheme)
  const [filterStatus, setFilterStatus] = useState<string>("all")
  const [filterModel, setFilterModel] = useState<string>("all")
  const [filterColor, setFilterColor] = useState<string>("all")
  const [filterDueFrom, setFilterDueFrom] = useState<string>("")
  const [filterDueTo, setFilterDueTo] = useState<string>("")

  // Keyboard shortcuts
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (modal) return
      // Ignore if typing in an input
      if (
        e.target instanceof HTMLInputElement ||
        e.target instanceof HTMLTextAreaElement ||
        e.target instanceof HTMLSelectElement
      ) {
        return
      }

      // Ctrl/Cmd + K: Focus search
      if ((e.ctrlKey || e.metaKey) && e.key === "k") {
        e.preventDefault()
        const searchInput = document.querySelector<HTMLInputElement>(
          'input[type="text"][placeholder*="Buscar"]'
        )
        searchInput?.focus()
      }

      // Ctrl/Cmd + N: New cut
      if ((e.ctrlKey || e.metaKey) && e.key === "n") {
        e.preventDefault()
        if (role === "factory") {
          setModal({ type: "new" })
        }
      }

      // Ctrl/Cmd + D: Toggle dark mode
      if ((e.ctrlKey || e.metaKey) && e.key === "d") {
        e.preventDefault()
        toggleTheme()
      }

      // 1-6: Navigate to pages
      if (e.key >= "1" && e.key <= "6") {
        const pages: Page[] = ["overview", "cuts", "shipments", "banks", "catalog", "reports"]
        const pageIndex = parseInt(e.key) - 1
        if (pages[pageIndex]) {
          navigate(pages[pageIndex])
        }
      }
    }

    window.addEventListener("keydown", handleKeyDown)
    return () => window.removeEventListener("keydown", handleKeyDown)
  }, [modal, role])
  useEffect(() => {
    document.title = "Stargold Cortes | Gestão de produção"
    document.documentElement.lang = "pt-BR"
  }, [])

  const toggleTheme = () => {
    setTheme((prev) => (prev === "light" ? "dark" : "light"))
  }

  // Theme effect
  useEffect(() => {
    document.documentElement.setAttribute("data-theme", theme)
    localStorage.setItem(THEME_KEY, theme)
  }, [theme])
  useEffect(() => {
    let cancelled = false
    async function restore() {
      try {
        const session = await api<{ user: User }>("/auth/me")
        const current = withCatalogDefaults(await api<Data>("/data"))
        if (!cancelled) {
          setData(current)
          setUser(session.user)
        }
      } catch (error) {
        if (!cancelled && !(error instanceof ApiError && error.status === 401))
          setAuthError(
            error instanceof Error ? error.message : "Serviço indisponível.",
          )
      } finally {
        if (!cancelled) setAuthLoading(false)
      }
    }
    void restore()
    return () => {
      cancelled = true
    }
  }, [])
  useEffect(() => {
    if (!user) return
    let refreshing = false
    const refresh = async () => {
      if (document.hidden || refreshing || mutationLock.current) return
      refreshing = true
      try {
        await refreshData()
      } catch (error) {
        handleError(error)
      } finally {
        refreshing = false
      }
    }
    const timer = setInterval(() => void refresh(), 15000)
    window.addEventListener("focus", refresh)
    return () => {
      clearInterval(timer)
      window.removeEventListener("focus", refresh)
      requestVersion.current++
    }
  }, [user])
  async function refreshData() {
    const version = ++requestVersion.current
    try {
      const current = withCatalogDefaults(await api<Data>("/data"))
      if (version === requestVersion.current) {
        setData(current)
        setSyncError("")
      }
    } catch (error) {
      if (version === requestVersion.current) throw error
    }
  }
  function clearSession() {
    requestVersion.current++
    setUser(null)
    setData(emptyData)
    setModal(null)
    setMobileMenu(false)
    setNotificationOpen(false)
    setSyncError("")
    setToast("")
    setPage("overview")
    setSearch("")
    setBankFilter("Todas as bancas")
  }
  function handleError(error: unknown) {
    const message =
      error instanceof Error
        ? error.message
        : "Não foi possível concluir a operação."
    if (error instanceof ApiError && error.status === 401) {
      clearSession()
      setAuthError(message)
    } else setSyncError(message)
  }
  async function login(email: string, password: string) {
    const session = await api<{ user: User }>("/auth/login", "POST", {
      email,
      password,
    })
    const current = withCatalogDefaults(await api<Data>("/data"))
    setData(current)
    setUser(session.user)
    setAuthError("")
    setSyncError("")
    navigate("overview")
  }
  async function logout() {
    if (mutationLock.current) return
    mutationLock.current = true
    setBusy(true)
    requestVersion.current++
    try {
      await api("/auth/logout", "POST")
      clearSession()
    } catch (error) {
      handleError(error)
    } finally {
      mutationLock.current = false
      setBusy(false)
    }
  }
  async function mutate(
    path: string,
    method: string,
    body: unknown,
    message: string,
    close = false,
  ) {
    if (mutationLock.current) return false
    mutationLock.current = true
    setBusy(true)
    requestVersion.current++
    try {
      await api(path, method, body)
      if (close) setModal(null)
      notify(message)
      // A successful write is not undone if the following refresh fails.
      try {
        await refreshData()
      } catch (error) {
        handleError(error)
      }
      return true
    } catch (error) {
      handleError(error)
      if (error instanceof ApiError && error.status === 409) {
        try {
          await refreshData()
          handleError(error)
        } catch (refreshError) {
          handleError(refreshError)
        }
      }
      return false
    } finally {
      mutationLock.current = false
      setBusy(false)
    }
  }
  useEffect(
    () => () => {
      if (toastTimer.current) clearTimeout(toastTimer.current)
    },
    [],
  )
  function notify(message: string) {
    setToast(message)
    if (toastTimer.current) clearTimeout(toastTimer.current)
    toastTimer.current = setTimeout(() => setToast(""), 4500)
  }
  function navigate(next: Page) {
    setPage(next)
    setSearch("")
    setCutTab("Todos os cortes")
    setSelectedCutIds([])
    setMobileMenu(false)
    setFilterStatus("all")
    setFilterModel("all")
    setFilterColor("all")
    setFilterDueFrom("")
    setFilterDueTo("")
  }
  const visibleCuts = data.cuts.filter(
    (c) => role === "factory" || c.bank === activeBank,
  )
  const bankLabel = (value?: string) =>
    value && value.trim() ? value : "Sem banca"
  const pending = data.shipments.filter(
    (s) => s.status === "pending" && visibleCuts.some((c) => c.id === s.cutId),
  )
  const lowWorkBanks =
    role === "factory"
      ? data.banks
          .map((bank) => {
            const bankCuts = data.cuts.filter((cut) => cut.bank === bank)
            return {
              bank,
              piecesRemaining: bankCuts.reduce(
                (sum, cut) => sum + remainingOf(cut),
                0,
              ),
              openCuts: bankCuts.filter((cut) => remainingOf(cut) > 0)
                .length,
            }
          })
          .filter((item) => item.piecesRemaining <= data.lowWorkThreshold)
      : []
  const activeCuts = visibleCuts.filter((c) => c.bank && remainingOf(c) > 0)
  const received = visibleCuts.reduce((sum, c) => sum + c.received, 0)
  const total = visibleCuts.reduce((sum, c) => sum + c.total, 0)
  const reportBankFilter =
    role === "factory" ? reportBank : activeBank || "all"
  const reportWeekEnd = shiftDateKey(reportWeekStart, 6)
  const reportWeekEndExclusive = shiftDateKey(reportWeekStart, 7)
  const reportPaymentDate = reportWeekEndExclusive
  const completionDates = new Map<string, string>()
  const receivedByCut = new Map<string, number>()
  const cutsById = new Map(visibleCuts.map(cut => [cut.id, cut]))
  for (const cut of visibleCuts) if (cut.closedAt) completionDates.set(cut.id, cut.closedAt)
  const confirmed = data.shipments.filter(s => s.status === "confirmed" && s.confirmedAt)
    .sort((a, b) => a.confirmedAt!.localeCompare(b.confirmedAt!))
  for (const shipment of confirmed) {
    const cut = cutsById.get(shipment.cutId)
    if (!cut || completionDates.has(cut.id)) continue
    const total = (receivedByCut.get(cut.id) || 0) + shipment.quantity
    receivedByCut.set(cut.id, total)
    if (cut.received >= cut.total && total >= cut.total) completionDates.set(cut.id, shipment.confirmedAt!)
  }
  const completionLabel = (cut: Cut) => {
    const date = completionDates.get(cut.id)
    return date ? <small className="muted"> · {formatConfirmedAt(date)}</small> : null
  }
  const isInReportWeek = (confirmedAt?: string | null) => {
    if (!confirmedAt) return false
    const dateKey = dateKeyInSaoPaulo(confirmedAt)
    return dateKey >= reportWeekStart && dateKey < reportWeekEndExclusive
  }
  const reportCuts = visibleCuts.filter(
    (cut) => reportBankFilter === "all" || cut.bank === reportBankFilter,
  )
  const reportCutIds = new Set(reportCuts.map((cut) => cut.id))
  const reportConfirmedShipments = data.shipments.filter(
    (shipment) =>
      shipment.status === "confirmed" &&
      reportCutIds.has(shipment.cutId) &&
      isInReportWeek(shipment.confirmedAt),
  )
  const reportCompletedCuts = reportCuts
    .flatMap((cut) => {
      if (cut.closedAt) {
        return [{ cut, completedAt: cut.closedAt, onTime: dateKeyInSaoPaulo(cut.closedAt) <= cut.due }]
      }
      let confirmedQuantity = 0
      let completedAt: string | null = null
      const confirmations = data.shipments
        .filter(
          (shipment) =>
            shipment.cutId === cut.id &&
            shipment.status === "confirmed" &&
            shipment.confirmedAt,
        )
        .sort((a, b) =>
          (a.confirmedAt || "").localeCompare(b.confirmedAt || ""),
        )
      for (const shipment of confirmations) {
        confirmedQuantity += shipment.quantity
        if (confirmedQuantity >= cut.total) {
          completedAt = shipment.confirmedAt || null
          break
        }
      }
      if (!completedAt) return []
      return [
        {
          cut,
          completedAt,
          onTime: dateKeyInSaoPaulo(completedAt) <= cut.due,
        },
      ]
    })
    .filter((completion) => isInReportWeek(completion.completedAt))
    .sort((a, b) => b.completedAt.localeCompare(a.completedAt))
  const reportConfirmedPieces = reportConfirmedShipments.reduce(
    (sum, shipment) => sum + shipment.quantity,
    0,
  )
  const reportOnTimeCount = reportCompletedCuts.filter(
    (completion) => completion.onTime,
  ).length
  const filteredCuts = visibleCuts.filter((c) => {
    const text = `${c.id} ${c.model} ${c.bank} ${c.color} ${c.size}`.toLocaleLowerCase(
      "pt-BR",
    )
    const status = statusOf(c)

    // Advanced search with operators
    const searchLower = search.toLocaleLowerCase("pt-BR")
    let matchesSearch = true

    if (search) {
      // Check for field-specific searches (e.g., "modelo:hoodie", "banca:norte")
      const terms = searchLower.split(/\s+/).filter(Boolean)

      matchesSearch = terms.every((term) => {
        if (term.includes(":")) {
          const [field, value] = term.split(":")
          switch (field) {
            case "id":
              return c.id.includes(value)
            case "modelo":
            case "model":
              return c.model.toLowerCase().includes(value)
            case "cor":
            case "color":
              return c.color.toLowerCase().includes(value)
            case "banca":
            case "bank":
              return c.bank?.toLowerCase().includes(value) || false
            case "tamanho":
            case "size":
              return c.size.toLowerCase().includes(value)
            case "status":
              return status.toLowerCase().includes(value)
            default:
              return text.includes(term)
          }
        }
        // Default: search in all fields
        return text.includes(term)
      })
    }

    // Advanced filters
    const matchesStatus =
      filterStatus === "all" ||
      (filterStatus === "available" && status === "Disponível") ||
      (filterStatus === "production" && status === "Em produção") ||
      (filterStatus === "complete" && status === "Concluído") ||
      (filterStatus === "excess" && status === "Excedente")

    const matchesModel = filterModel === "all" || c.model === filterModel
    const matchesColor = filterColor === "all" || c.color === filterColor

    const matchesDueFrom =
      !filterDueFrom || new Date(c.due) >= new Date(filterDueFrom)
    const matchesDueTo =
      !filterDueTo || new Date(c.due) <= new Date(filterDueTo)

    return (
      matchesSearch &&
      (bankFilter === "Todas as bancas" || c.bank === bankFilter) &&
      (cutTab === "Todos os cortes" ||
        (cutTab === "Disponíveis" && !c.bank && c.received === 0) ||
        (cutTab === "Em produção" && !!c.bank && remainingOf(c) > 0) ||
        (cutTab === "Concluídos" && statusOf(c) === "Concluído") ||
        (cutTab === "Com excedente" && c.received > c.total)) &&
      matchesStatus &&
      matchesModel &&
      matchesColor &&
      matchesDueFrom &&
      matchesDueTo
    )
  })
  const visibleAvailableCuts = filteredCuts.filter(
    (cut) => !cut.bank && cut.received === 0,
  )
  const selectedAvailableCuts = data.cuts.filter(
    (cut) => selectedCutIds.includes(cut.id) && !cut.bank && cut.received === 0,
  )
  function exportCSV() {
    const lines = [
      [
        "Corte",
        "Modelo",
        "Cor",
        "Tamanhos",
        "Banca",
        "Previsto",
        "Recebido",
        "Status",
      ],
      ...visibleCuts.map((c) => [
        c.id,
        c.model,
        c.color,
        c.size,
        c.bank,
        String(c.total),
        String(c.received),
        statusOf(c),
      ]),
    ]
    const blob = new Blob(
      [
        "\uFEFF" +
          lines
            .map((row) =>
              row.map((v) => `"${v.replace(/"/g, '""')}"`).join(";"),
            )
            .join("\n"),
      ],
      { type: "text/csv;charset=utf-8;" },
    )
    const link = document.createElement("a")
    link.href = URL.createObjectURL(blob)
    link.download = "stargold-cortes.csv"
    link.click()
    URL.revokeObjectURL(link.href)
    notify("Relatório de cortes exportado.")
  }
  function exportWeeklyReportCSV() {
    const cutsById = new Map(reportCuts.map((cut) => [cut.id, cut]))
    const selectedBankLabel =
      reportBankFilter === "all" ? "Todas as bancas" : reportBankFilter
    const lines = [
      ["Relatório semanal de produção — Stargold Cortes"],
      ["Banca", selectedBankLabel],
      [
        "Período de produção",
        `${formatDateKey(reportWeekStart)} a ${formatDateKey(reportWeekEnd)}`,
      ],
      ["Pagamento previsto para", formatDateKey(reportPaymentDate)],
      [],
      [
        "Data de confirmação",
        "ID da remessa",
        "ID do corte",
        "Modelo",
        "Cor",
        "Tamanhos",
        "Banca",
        "Peças confirmadas",
      ],
      ...reportConfirmedShipments.map((shipment) => {
        const cut = cutsById.get(shipment.cutId)
        return [
          formatConfirmedAt(shipment.confirmedAt!),
          shipment.id,
          cut?.id || shipment.cutId,
          cut?.model || "",
          cut?.color || "",
          cut?.size || "",
          cut?.bank || "",
          String(shipment.quantity),
        ]
      }),
      [],
      ["Total de peças confirmadas", String(reportConfirmedPieces)],
      ["Total de remessas confirmadas", String(reportConfirmedShipments.length)],
    ]
    const csv =
      "\uFEFF" +
      lines
        .map((row) => row.map((value) => `"${value.replace(/"/g, '""')}"`).join(";"))
        .join("\n")
    const link = document.createElement("a")
    const bankFileName =
      reportBankFilter === "all"
        ? "todas-as-bancas"
        : reportBankFilter
            .normalize("NFD")
            .replace(/[\u0300-\u036f]/g, "")
            .toLowerCase()
            .replace(/[^a-z0-9]+/g, "-")
            .replace(/^-|-$/g, "")
    const objectUrl = URL.createObjectURL(
      new Blob([csv], { type: "text/csv;charset=utf-8;" }),
    )
    link.href = objectUrl
    link.download = `stargold-relatorio-semanal-${bankFileName}-${reportWeekStart}.csv`
    link.click()
    window.setTimeout(() => URL.revokeObjectURL(objectUrl), 1000)
    notify("Relatório semanal exportado.")
  }
  async function confirmReceive(
    cutId: string,
    quantity: number,
    shipmentId?: string,
    allowExcess = false,
  ) {
    await mutate(
      role === "bank" ? "/shipments" : "/receipts",
      "POST",
      role === "bank"
        ? { cutId, quantity, allowExcess }
        : {
            cutId,
            quantity,
            ...(shipmentId ? { shipmentId } : {}),
            ...(allowExcess ? { allowExcess: true } : {}),
          },
      role === "bank"
        ? "Remessa enviada. Aguardando confirmação da fábrica."
        : `${number(quantity)} peças recebidas com sucesso.`,
      true,
    )
  }
  const dateLabel = new Intl.DateTimeFormat("pt-BR", {
    day: "numeric",
    month: "long",
    year: "numeric",
  }).format(new Date())

  if (authLoading || !user) {
    return (
      <>
        <main className="min-h-screen flex items-center justify-center p-6">
          <section className="panel w-full max-w-md p-6 sm:p-8">
            <div className="login-content !p-0">
              <span className="login-mark">
                <Icon name="star" size={30} />
              </span>
              <h1>Stargold Cortes</h1>
              {authLoading ? (
                <p role="status">Verificando sua sessão…</p>
              ) : (
                <>
                  <p>Entre na sua conta para acompanhar a produção.</p>
                  <LoginForm onLogin={login} initialError={authError} />
                </>
              )}
            </div>
          </section>
        </main>
        <InstallApp />
      </>
    )
  }
  return (
    <>
    <div className="app-shell">
      {mobileMenu && (
        <div className="sidebar-scrim" onClick={() => setMobileMenu(false)} />
      )}
      <aside className={`sidebar ${mobileMenu ? "is-open" : ""}`}>
        <button
          className="brand"
          onClick={() => navigate("overview")}
          aria-label="Stargold Cortes, página inicial"
        >
          <span className="brand-symbol">
            <Icon name="star" size={25} />
          </span>
          <span>
            stargold<span className="brand-sub">CORTES</span>
          </span>
        </button>
        <div className="workspace">
          <span className="workspace-icon">
            <Icon name={role === "factory" ? "factory" : "users"} size={19} />
          </span>
          <div>
            <strong>
              {role === "factory" ? data.factoryName : activeBank}
            </strong>
            <span>
              {role === "factory" ? "Espaço de produção" : "Espaço da banca"}
            </span>
          </div>
          <button
            className="icon-button"
            onClick={() => setModal({ type: "login" })}
            aria-label="Abrir conta"
          >
            <Icon name="chevron" size={15} className="rotate-down" />
          </button>
        </div>
        <div className="nav-caption">PRINCIPAL</div>
        <nav className="main-nav">
          {navItems
            .filter(
              (item) =>
                role === "factory" ||
                ["overview", "cuts", "shipments"].includes(item.id),
            )
            .map((item) => (
              <button
                key={item.id}
                className={`nav-item ${page === item.id ? "active" : ""}`}
                onClick={() => navigate(item.id)}
              >
                <Icon name={item.icon} />
                <span>{item.label}</span>
                {item.id === "shipments" && pending.length > 0 && (
                  <span className="nav-count">{pending.length}</span>
                )}
              </button>
            ))}
        </nav>
        <div className="nav-caption support-caption">SUPORTE</div>
        {role === "factory" && (
          <button
            className={`nav-item ${page === "settings" ? "active" : ""}`}
            onClick={() => navigate("settings")}
          >
            <Icon name="settings" />
            <span>Configurações</span>
          </button>
        )}
        <button
          className="nav-item help-nav-item"
          onClick={() => setModal({ type: "help" })}
          aria-haspopup="dialog"
        >
          <Icon name="help" />
          <span>Central de ajuda</span>
          <Icon name="arrow" size={16} />
        </button>
        <div className="sidebar-bottom">
          <div className="sidebar-tip">
            <span className="tip-icon">
              <Icon name="check" size={16} />
            </span>
            <strong>Cada peça, no seu lugar.</strong>
            <p>
              Mais controle na produção.
              <br />
              Mais tranquilidade no seu dia.
            </p>
            <div className="tip-line">
              <span />
              <span />
              <span />
            </div>
          </div>
          <button
            className="profile"
            onClick={() => setModal({ type: "login" })}
          >
            <span className="avatar">
              {user.name
                .split(/\s+/)
                .slice(0, 2)
                .map((part) => part[0])
                .join("")
                .toUpperCase()}
            </span>
            <span>
              <strong>{user.name}</strong>
              <small>
                {role === "factory"
                  ? "Administrador"
                  : "Responsável pela banca"}
              </small>
            </span>
            <Icon name="chevron" size={15} />
          </button>
        </div>
      </aside>

      <div className="main-shell">
        <header className="topbar">
          <div className="breadcrumb">
            <button
              className="icon-button mobile-menu-button"
              onClick={() => setMobileMenu(true)}
              aria-label="Abrir menu"
            >
              <Icon name="menu" />
            </button>
            <span className="breadcrumb-home">
              <Icon name="factory" size={17} />{" "}
              {role === "factory" ? "Fábrica" : "Banca"}
            </span>
            <Icon name="chevron" size={13} />
            <strong>
              {page === "settings"
                ? "Configurações"
                : navItems.find((n) => n.id === page)?.label}
            </strong>
          </div>
          <div className="topbar-actions">
            <span className="live-status">
              <span />
              {syncError ? "Conexão indisponível" : "Produção conectada"}
            </span>
            <div className="notification-wrap">
              <button
                className={`icon-button notification-button ${
                  notificationOpen ? "selected" : ""
                }`}
                aria-label="Ver notificações"
                onClick={() => setNotificationOpen(!notificationOpen)}
              >
                <Icon name="bell" />
                {pending.length > 0 && <span className="notification-dot" />}
              </button>
              {notificationOpen && (
                <div className="notification-popover">
                  <strong>Notificações</strong>
                  <p>
                    {pending.length
                      ? `${pending.length} remessas aguardam confirmação.`
                      : "Tudo em dia. Nenhuma remessa pendente."}
                  </p>
                  <button
                    className="text-button"
                    onClick={() => {
                      navigate("shipments")
                      setNotificationOpen(false)
                    }}
                  >
                    Ver remessas <Icon name="arrow" size={16} />
                  </button>
                </div>
              )}
            </div>
            <span className="topbar-divider" />
            <button
              className="icon-button"
              onClick={toggleTheme}
              aria-label={theme === "light" ? "Ativar modo escuro" : "Ativar modo claro"}
              title={theme === "light" ? "Modo escuro" : "Modo claro"}
            >
              <Icon name={theme === "light" ? "moon" : "sun"} size={18} />
            </button>
            <button
              className="top-avatar"
              onClick={() => setModal({ type: "login" })}
              aria-label="Abrir perfil"
            >
              {user.name
                .split(/\s+/)
                .slice(0, 2)
                .map((part) => part[0])
                .join("")
                .toUpperCase()}
            </button>
          </div>
        </header>

        <main>
          {syncError && !modal && (
            <div className="warning-message" role="alert">
              <Icon name="warning" size={18} />
              <span>{syncError}</span>
            </div>
          )}
          <section className="page-heading">
            <div>
              {page === "overview" && (
                <div className="eyebrow">
                  <span /> SEU DIA, SOB CONTROLE
                </div>
              )}
              <h1>
                {page === "overview"
                  ? `Olá, ${user.name.split(" ")[0]}`
                  : page === "settings"
                    ? "Configurações"
                    : navItems.find((n) => n.id === page)?.label}
                <span className="heading-dot">.</span>
              </h1>
              <p>
                {
                  {
                    overview:
                      "Uma visão clara da sua produção, do corte à última peça.",
                    cuts: "Organize seus cortes e acompanhe cada etapa da produção.",
                    shipments:
                      "Da banca à fábrica. Confira e confirme cada entrega.",
                    cuttingNotes: "Planeje os próximos cortes da fábrica.",
                    banks: "Quem faz a sua produção acontecer.",
                    catalog: "Modelos, cores e tamanhos. Tudo do seu jeito.",
                    reports:
                      "Os números que ajudam a sua produção a ir mais longe.",
                    settings: "Personalize seu espaço de produção.",
                  }[page]
                }
              </p>
            </div>
            <div className="heading-actions">
              {page === "overview" && (
                <span className="date-label">
                  <Icon name="calendar" size={16} />
                  {dateLabel}
                </span>
              )}
              {["overview", "cuts"].includes(page) && (
                <button
                  className="button primary"
                  onClick={() =>
                    setModal({ type: role === "factory" ? "new" : "receive" })
                  }
                >
                  <Icon name="plus" size={18} />
                  {role === "factory" ? "Novo corte" : "Enviar remessa"}
                </button>
              )}
              {page === "shipments" && (
                <button
                  className="button primary"
                  onClick={() => setModal({ type: "receive" })}
                >
                  <Icon name={role === "factory" ? "box" : "send"} size={18} />
                  {role === "factory"
                    ? "Registrar recebimento"
                    : "Enviar remessa"}
                </button>
              )}
              {page === "banks" && (
                <button
                  className="button primary"
                  onClick={() => setModal({ type: "bank" })}
                >
                  <Icon name="plus" size={18} />
                  Nova banca
                </button>
              )}
              {page === "reports" && (
                <button
                  className="button secondary"
                  onClick={exportWeeklyReportCSV}
                >
                  <Icon name="download" size={16} />
                  Exportar semana
                </button>
              )}
            </div>
          </section>

          {page === "overview" && (
            <>
              <div className="section-label">
                <span>Resumo da produção</span>
                <span className="all-time-label">
                  <Icon name="clock" size={13} /> Acumulado de todos os cortes
                </span>
              </div>
              <div className="stats-grid">
                <Stat
                  label="Cortes em produção"
                  value={number(activeCuts.length)}
                  icon="cuts"
                  theme="mint"
                  foot={
                    <>
                      <span className="stat-trend">
                        <Icon name="trend" size={14} />
                        {
                          data.banks.filter((b) =>
                            activeCuts.some((c) => c.bank === b),
                          ).length
                        }{" "}
                        bancas
                      </span>
                      <span>trabalhando agora</span>
                    </>
                  }
                />
                <Stat
                  label="Peças em produção"
                  value={number(
                    activeCuts.reduce((s, c) => s + Math.max(0, c.total - c.received - (c.pending || 0) - (c.discarded || 0)), 0),
                  )}
                  icon="shirt"
                  theme="blue"
                  foot={
                    <>
                      <span className="stat-muted">
                        Em {activeCuts.length} cortes ativos
                      </span>
                    </>
                  }
                />
                <Stat
                  label="Peças recebidas"
                  value={number(received)}
                  icon="box"
                  theme="mint"
                  foot={
                    <>
                      <span className="stat-trend">
                        <Icon name="check" size={14} />
                        {Math.round((received / (total || 1)) * 100)}% do total
                      </span>
                      <span>já na fábrica</span>
                    </>
                  }
                />
                <Stat
                  label="Remessas pendentes"
                  value={String(pending.length).padStart(2, "0")}
                  icon="clock"
                  theme="amber"
                  foot={
                    <button
                      className="stat-link"
                      onClick={() => navigate("shipments")}
                    >
                      Aguardando conferência <Icon name="arrow" size={14} />
                    </button>
                  }
                />
              </div>
              {pending.length > 0 && (
                <div className="pending-banner">
                  <span className="banner-icon">
                    <Icon name="box" size={20} />
                  </span>
                  <div>
                    <strong>
                      {role === "factory"
                        ? "Tem novidade chegando na fábrica"
                        : "Suas peças estão a caminho"}
                      <span className="banner-title-dot">.</span>
                    </strong>
                    <p>
                      {role === "factory" ? (
                        <>
                          <b>{pending.length} remessas</b> estão aguardando sua
                          confirmação. Vamos conferir?
                        </>
                      ) : (
                        <>
                          <b>{pending.length} remessas</b> aguardam a
                          confirmação da fábrica.
                        </>
                      )}
                    </p>
                  </div>
                  <button onClick={() => navigate("shipments")}>
                    Ver remessas <Icon name="arrow" size={17} />
                  </button>
                </div>
              )}
              {role === "factory" && (
                <section className="panel vibe-panel">
                  <div className="panel-heading">
                    <div>
                      <h2>Vibe da produção</h2>
                      <p>Ritmo das bancas em um olhar só.</p>
                    </div>
                    <span className="count-pill">{data.banks.length}</span>
                  </div>
                  <div className="vibe-grid">
                    {(role === "factory" ? data.banks : [activeBank]).map(
                      (bank) => {
                        const bankCuts = data.cuts.filter(
                          (cut) => cut.bank === bank,
                        )
                        const piecesRemaining = bankCuts.reduce(
                          (sum, cut) =>
                            sum + remainingOf(cut),
                          0,
                        )
                        const openCuts = bankCuts.filter(
                          (cut) => remainingOf(cut) > 0,
                        ).length
                        const risk =
                          piecesRemaining <= data.lowWorkThreshold
                            ? "alert"
                            : openCuts >= 3
                              ? "watch"
                              : "good"
                        const statusText =
                          risk === "alert"
                            ? "Precisa de serviço"
                            : risk === "watch"
                              ? "Precisa de atenção"
                              : "Tá em ritmo"
                        const trend =
                          risk === "alert"
                            ? "carga baixa"
                            : risk === "watch"
                              ? "prazo apertado"
                              : "em equilíbrio"
                        return (
                          <button
                            key={bank}
                            type="button"
                            className={`vibe-card ${risk}`}
                            onClick={() => {
                              navigate("cuts")
                              setBankFilter(bank)
                            }}
                          >
                            <div className="vibe-card-top">
                              <span className={`vibe-status ${risk}`}>
                                {statusText}
                              </span>
                              <span className="vibe-amount">
                                {piecesRemaining}
                              </span>
                            </div>
                            <strong>{bank}</strong>
                            <div className="vibe-metrics">
                              <span>{openCuts} cortes</span>
                              <span>{number(piecesRemaining)} peças</span>
                            </div>
                            <div className="vibe-progress">
                              <span
                                style={{
                                  width: `${Math.min((1 - piecesRemaining / Math.max(bankCuts.reduce((sum, cut) => sum + cut.total, 0) || 1, 1)) * 100, 100)}%`,
                                }}
                              />
                            </div>
                            <small>{trend}</small>
                          </button>
                        )
                      },
                    )}
                  </div>
                </section>
              )}
              {lowWorkBanks.length > 0 && (
                <section className="low-work-panel">
                  <div className="low-work-heading">
                    <span className="low-work-icon">
                      <Icon name="warning" size={18} />
                    </span>
                    <div>
                      <strong>Bancas que podem precisar de novos cortes</strong>
                      <p>
                        Alerta configurado para até{" "}
                        {number(data.lowWorkThreshold)} peças restantes.
                      </p>
                    </div>
                    <span className="count-pill">{lowWorkBanks.length}</span>
                  </div>
                  <div className="low-work-list">
                    {lowWorkBanks.map((item) => (
                      <div className="low-work-row" key={item.bank}>
                        <div>
                          <strong>{item.bank}</strong>
                          <span>
                            {item.piecesRemaining === 0
                              ? "Sem peças em aberto"
                              : `${number(item.piecesRemaining)} peças restantes`}
                            {item.openCuts > 0
                              ? ` · ${item.openCuts} cortes em andamento`
                              : ""}
                          </span>
                        </div>
                        <button
                          className="text-button"
                          onClick={() => {
                            navigate("cuts")
                            setBankFilter("Todas as bancas")
                            setCutTab("Disponíveis")
                          }}
                        >
                          Ver cortes disponíveis <Icon name="arrow" size={14} />
                        </button>
                      </div>
                    ))}
                  </div>
                </section>
              )}
            </>
          )}

          {["overview", "cuts"].includes(page) && (
            <section className="panel cuts-panel">
              <div className="panel-heading">
                <div>
                  <h2>
                    {page === "overview"
                      ? "Acompanhe seus cortes"
                      : "Todos os cortes"}{" "}
                    <span className="count-pill">{visibleCuts.length}</span>
                  </h2>
                  <p>
                    {page === "overview"
                      ? "Cada etapa da produção, em um só lugar."
                      : "Encontre, confira e registre as peças dos seus cortes."}
                  </p>
                </div>
                <button
                  className="text-button muted-button"
                  onClick={exportCSV}
                >
                  <Icon name="download" size={16} />
                  <span>Exportar</span>
                </button>
              </div>
              <div className="table-toolbar">
                <div className="tabs">
                  {[
                    "Todos os cortes",
                    ...(role === "factory" ? ["Disponíveis"] : []),
                    "Em produção",
                    "Concluídos",
                    "Com excedente",
                  ].map((tab) => (
                    <button
                      key={tab}
                      className={cutTab === tab ? "active" : ""}
                      onClick={() => setCutTab(tab)}
                    >
                      {tab}
                      {tab === "Com excedente" &&
                        visibleCuts.some((c) => c.received > c.total) && (
                          <span className="tab-dot" />
                        )}
                    </button>
                  ))}
                </div>
                <div className="table-tools">
                  <div className="search-field">
                    <Icon name="search" size={17} />
                    <input
                      placeholder="Buscar (modelo:hoodie, banca:nome...)"
                      aria-label="Buscar corte"
                      value={search}
                      onChange={(e) => setSearch(e.target.value)}
                    />
                    {search && (
                      <button
                        className="icon-button"
                        onClick={() => setSearch("")}
                        aria-label="Limpar busca"
                      >
                        <Icon name="close" size={14} />
                      </button>
                    )}
                  </div>
                  {role === "factory" && (
                    <button
                      className={`filter-button ${
                        showFilters ? "selected" : ""
                      }`}
                      onClick={() => setShowFilters(!showFilters)}
                    >
                      <Icon name="filter" size={16} />
                      Filtros
                      {bankFilter !== "Todas as bancas" && (
                        <span className="tab-dot" />
                      )}
                    </button>
                  )}
                </div>
              </div>
              {showFilters && (
                <div className="filters-row advanced-filters">
                  <label>
                    Banca{" "}
                    <select
                      value={bankFilter}
                      onChange={(e) => setBankFilter(e.target.value)}
                    >
                      <option>Todas as bancas</option>
                      {data.banks.map((b) => (
                        <option key={b}>{b}</option>
                      ))}
                    </select>
                  </label>
                  <label>
                    Status{" "}
                    <select
                      value={filterStatus}
                      onChange={(e) => setFilterStatus(e.target.value)}
                    >
                      <option value="all">Todos</option>
                      <option value="available">Disponível</option>
                      <option value="production">Em produção</option>
                      <option value="complete">Concluído</option>
                      <option value="excess">Com excedente</option>
                    </select>
                  </label>
                  <label>
                    Modelo{" "}
                    <select
                      value={filterModel}
                      onChange={(e) => setFilterModel(e.target.value)}
                    >
                      <option value="all">Todos</option>
                      {data.catalog.models.map((m) => (
                        <option key={m} value={m}>
                          {m}
                        </option>
                      ))}
                    </select>
                  </label>
                  <label>
                    Cor{" "}
                    <select
                      value={filterColor}
                      onChange={(e) => setFilterColor(e.target.value)}
                    >
                      <option value="all">Todas</option>
                      {data.catalog.colors.map((c) => (
                        <option key={c} value={c}>
                          {c}
                        </option>
                      ))}
                    </select>
                  </label>
                  <label>
                    De{" "}
                    <input
                      type="date"
                      value={filterDueFrom}
                      onChange={(e) => setFilterDueFrom(e.target.value)}
                    />
                  </label>
                  <label>
                    Até{" "}
                    <input
                      type="date"
                      value={filterDueTo}
                      onChange={(e) => setFilterDueTo(e.target.value)}
                    />
                  </label>
                  <button
                    className="text-button"
                    onClick={() => {
                      setBankFilter("Todas as bancas")
                      setCutTab("Todos os cortes")
                      setSearch("")
                      setFilterStatus("all")
                      setFilterModel("all")
                      setFilterColor("all")
                      setFilterDueFrom("")
                      setFilterDueTo("")
                    }}
                  >
                    Limpar filtros
                  </button>
                </div>
              )}
              {page === "cuts" &&
                role === "factory" &&
                selectedAvailableCuts.length > 0 && (
                  <div className="bulk-toolbar">
                    <span>
                      {selectedAvailableCuts.length} cortes ·{" "}
                      {number(
                        selectedAvailableCuts.reduce(
                          (sum, cut) => sum + cut.total,
                          0,
                        ),
                      )}{" "}
                      peças selecionadas
                    </span>
                    <button
                      className="text-button"
                      onClick={() => setSelectedCutIds([])}
                    >
                      Limpar seleção
                    </button>
                    <button
                      className="button primary small"
                      onClick={() =>
                        setModal({
                          type: "assign",
                          cutIds: selectedAvailableCuts.map((cut) => cut.id),
                        })
                      }
                    >
                      <Icon name="send" size={15} />
                      Enviar para banca
                    </button>
                  </div>
                )}
              {role === "bank" ? (
                <div className="bank-cut-grid">
                  {filteredCuts.slice(0, page === "overview" ? 5 : undefined).map(cut => (
                    <article className="bank-cut-card" key={cut.id}>
                      <header><strong>Corte #{cut.id}</strong>{remainingOf(cut) === 0 ? <><span className="status complete">Concluído</span>{completionLabel(cut)}</> : <Status cut={cut} />}</header>
                      <CutAttributes cut={cut} />
                      <p>{number(cut.received)} de {number(cut.total)} peças recebidas</p>
                      {!cut.closedAt && <p><strong>{number(Math.max(0, cut.total - cut.received - (cut.pending || 0) - (cut.discarded || 0)))} disponíveis para enviar</strong>{(cut.pending || 0) > 0 && <> · {number(cut.pending!)} aguardando confirmação</>}</p>}
                      {remainingOf(cut) > 0 && data.milestones.some(step => step.cutId === cut.id && cut.received < step.targetQuantity) && (
                        <span className="cut-milestone-badge"><Icon name="star" size={11} />Etapa disponível</span>
                      )}
                      {remainingOf(cut) > 0 && <button type="button" className="button secondary small" onClick={() => setModal({ type: "detail", cutId: cut.id })}>Ver detalhes <Icon name="chevron" size={15} /></button>}
                    </article>
                  ))}
                  {filteredCuts.length === 0 && <Empty icon="search" title="Nenhum corte encontrado" description="Tente outra busca ou limpe os filtros." />}
                </div>
              ) : <div className="table-scroll">
                <table className="cuts-table">
                  <thead>
                    <tr>
                      {page === "cuts" && role === "factory" && (
                        <th className="selection-cell">
                          <input
                            type="checkbox"
                            aria-label="Selecionar todos os cortes disponíveis desta lista"
                            checked={
                              visibleAvailableCuts.length > 0 &&
                              visibleAvailableCuts.every((cut) =>
                                selectedCutIds.includes(cut.id),
                              )
                            }
                            onChange={(event) => {
                              const visibleIds = visibleAvailableCuts.map(
                                (cut) => cut.id,
                              )
                              setSelectedCutIds((current) =>
                                event.target.checked
                                  ? [...new Set([...current, ...visibleIds])]
                                  : current.filter(
                                      (id) => !visibleIds.includes(id),
                                    ),
                              )
                            }}
                          />
                        </th>
                      )}
                      <th>CORTE / MODELO</th>
                      <th>COR / TAMANHOS</th>
                      <th>BANCA</th>
                      <th>PEÇAS RECEBIDAS</th>
                      <th>STATUS</th>
                      <th aria-label="Ações" />
                    </tr>
                  </thead>
                  <tbody>
                    {filteredCuts
                      .slice(0, page === "overview" ? 5 : undefined)
                      .map((cut) => (
                        <tr
                          key={cut.id}
                          onClick={() =>
                            setModal({ type: "detail", cutId: cut.id })
                          }
                        >
                          {page === "cuts" && role === "factory" && (
                            <td
                              className="selection-cell"
                              onClick={(event) => event.stopPropagation()}
                            >
                              {!cut.bank && cut.received === 0 && (
                                <input
                                  type="checkbox"
                                  aria-label={`Selecionar corte ${cut.id}`}
                                  checked={selectedCutIds.includes(cut.id)}
                                  onChange={(event) =>
                                    setSelectedCutIds((current) =>
                                      event.target.checked
                                        ? [...new Set([...current, cut.id])]
                                        : current.filter((id) => id !== cut.id),
                                    )
                                  }
                                />
                              )}
                            </td>
                          )}
                          <td>
                            <div className="cut-cell">
                              <span
                                className={`product-icon ${colorClass(cut.color)}`}
                              >
                                <GarmentIconView
                                  name={
                                    data.catalog.modelIcons[cut.model] ||
                                    "hoodie"
                                  }
                                  size={24}
                                />
                              </span>
                              <div className="cut-cell-info">
                                <strong>#{cut.id}</strong>
                                <span>{cut.model}</span>
                              </div>
                            </div>
                          </td>
                          <td>
                            <div className="color-cell">
                              <span
                                className={`color-swatch ${colorClass(cut.color)}`}
                              />
                              {cut.color}
                            </div>
                            <span className="cell-secondary sizes-cell">
                              {cut.size}
                            </span>
                          </td>
                          <td>
                            <span className="bank-cell">
                              {bankLabel(cut.bank)}
                            </span>
                          </td>
                          <td>
                            <div className="quantity">
                              <strong
                                className={
                                  cut.received > cut.total ? "excess-text" : ""
                                }
                              >
                                {number(cut.received)}
                              </strong>
                              <span>/ {number(cut.total)}</span>
                              {cut.received > cut.total && (
                                <span className="excess-count">
                                  +{cut.received - cut.total}
                                </span>
                              )}
                            </div>
                            <div className="progress-track">
                              <div
                                className={`progress-fill ${
                                  cut.received > cut.total
                                    ? "excess-progress"
                                    : ""
                                }`}
                                style={{
                                  width: `${Math.min((cut.received / cut.total) * 100, 100)}%`,
                                }}
                              />
                            </div>
                          </td>
                          <td>
                            {remainingOf(cut) === 0 ? <><span className="status complete">Concluído</span>{completionLabel(cut)}</> : <Status cut={cut} />}
                          </td>
                          <td>
                            {remainingOf(cut) > 0 && <div className="cut-row-actions">
                              <button
                                className="row-action"
                                onClick={(e) => {
                                  e.stopPropagation()
                                  setModal({ type: "printLabel", cutId: cut.id })
                                }}
                                aria-label={`Imprimir etiqueta ${cut.id}`}
                                title="Imprimir etiqueta"
                              >
                                <Icon name="download" size={14} />
                              </button>
                              <button
                                className="row-action"
                                onClick={(e) => {
                                  e.stopPropagation()
                                  setModal({ type: "detail", cutId: cut.id })
                                }}
                                aria-label={`Ver corte ${cut.id}`}
                              >
                                <Icon name="chevron" size={17} />
                              </button>
                            </div>}
                          </td>
                        </tr>
                      ))}
                  </tbody>
                </table>
                {filteredCuts.length === 0 && (
                  <Empty
                    icon="search"
                    title="Nenhum corte encontrado"
                    description="Tente outra busca ou limpe os filtros."
                  />
                )}
              </div>}
              <div className="table-footer">
                <span>
                  Mostrando{" "}
                  {Math.min(
                    filteredCuts.length,
                    page === "overview" ? 5 : filteredCuts.length,
                  )}{" "}
                  de {filteredCuts.length} cortes
                </span>
                {page === "overview" ? (
                  <button
                    className="text-button"
                    onClick={() => navigate("cuts")}
                  >
                    Ver todos os cortes <Icon name="arrow" size={16} />
                  </button>
                ) : (
                  <span className="footer-note">
                    <Icon name="check" size={14} />
                    Dados atualizados
                  </span>
                )}
              </div>
            </section>
          )}

          {page === "overview" && (
            <div className="bottom-grid">
              <section className="panel activity-panel">
                <div className="panel-heading">
                  <div>
                    <h2>Últimas movimentações</h2>
                    <p>Sua produção não para. A gente acompanha.</p>
                  </div>
                  <span className="subtle-icon">
                    <Icon name="clock" size={18} />
                  </span>
                </div>
                <div className="activity-list">
                  {data.activities.slice(0, 3).map((a) => (
                    <div className="activity" key={a.id}>
                      <span className={`activity-icon ${a.type}`}>
                        <Icon
                          name={
                            a.type === "receive"
                              ? "check"
                              : a.type === "cut"
                                ? "cuts"
                                : "box"
                          }
                          size={17}
                        />
                      </span>
                      <div>
                        <strong>{a.title}</strong>
                        <p>{a.description}</p>
                      </div>
                      <time>{a.time}</time>
                    </div>
                  ))}
                </div>
              </section>
              <section className="panel banks-summary">
                <div className="panel-heading">
                  <div>
                    <h2>
                      {role === "factory"
                        ? "Bancas em atividade"
                        : "Minha produção"}
                    </h2>
                    <p>
                      {role === "factory"
                        ? "Uma boa produção se faz em parceria."
                        : "Cada peça conta para o resultado."}
                    </p>
                  </div>
                  <span className="subtle-icon">
                    <Icon name="users" size={19} />
                  </span>
                </div>
                {(role === "factory" ? data.banks : [activeBank])
                  .slice(0, 3)
                  .map((bank, i) => (
                    <div className="bank-summary-row" key={bank}>
                      <span className={`bank-avatar bank-avatar-${i}`}>
                        {bank
                          .replace("Banca ", "")
                          .replace("Ateliê ", "")
                          .split(" ")
                          .filter((s) => s !== "da")
                          .slice(0, 2)
                          .map((s) => s[0])
                          .join("")}
                      </span>
                      <div>
                        <strong>{bank}</strong>
                        <span>
                          {activeCuts.filter((c) => c.bank === bank).length}{" "}
                          cortes em produção
                        </span>
                      </div>
                      <span className="bank-active">
                        <span />
                        Ativa
                      </span>
                    </div>
                  ))}
                {role === "factory" && (
                  <button
                    className="text-button all-banks-button"
                    onClick={() => navigate("banks")}
                  >
                    Ver todas as bancas <Icon name="arrow" size={16} />
                  </button>
                )}
              </section>
            </div>
          )}

          {page === "shipments" && (
            <ShipmentsPage key={role} cuts={visibleCuts} shipments={data.shipments} factory={role === "factory"}
              busy={busy}
              onReject={shipmentId => {
                if (window.confirm("Deletar esta remessa? As peças continuarão descontadas do saldo da banca e não serão registradas como recebidas."))
                  void mutate(`/shipments/${shipmentId}/delete`, "POST", {}, "Remessa deletada sem devolver as peças à banca.")
              }}
              onReview={(cutId, shipmentId) => setModal({ type: "receive", cutId, shipmentId })}
              onView={cutId => setModal({ type: "detail", cutId })} />
          )}

          {page === "cuttingNotes" && role === "factory" && <CuttingNotesPage />}

          {page === "banks" && (
            <div className="bank-cards">
              {data.banks.map((bank, i) => {
                const bankAccount = data.bankAccounts.find((account) => account.bank === bank)
                const cuts = data.cuts.filter((c) => c.bank === bank)
                const pieces = cuts.reduce(
                  (s, c) => s + remainingOf(c),
                  0,
                )
                return (
                  <section className="panel bank-card" key={bank}>
                    <div className="bank-card-top">
                      <span
                        className={`bank-avatar large bank-avatar-${i % 3}`}
                      >
                        {bank
                          .split(" ")
                          .filter((s) => !["Banca", "da"].includes(s))
                          .slice(0, 2)
                          .map((s) => s[0])
                          .join("")}
                      </span>
                      <span className="bank-active">
                        <span />
                        Ativa
                      </span>
                    </div>
                    <h2>{bank}</h2>
                    <p>Parceira de produção</p>
                    <div className="bank-card-stats">
                      <div>
                        <strong>
                          {cuts.filter((c) => remainingOf(c) > 0).length}
                        </strong>
                        <span>Cortes ativos</span>
                      </div>
                      <div>
                        <strong>{number(pieces)}</strong>
                        <span>Peças em produção</span>
                      </div>
                    </div>
                    <div className="bank-card-actions">
                      {bankAccount && (
                        <button
                          type="button"
                          className="button secondary full"
                          onClick={() => setModal({ type: "bankAccess", account: bankAccount })}
                        >
                          Editar acesso
                        </button>
                      )}
                      <button
                        className="button secondary full"
                        onClick={() => {
                          navigate("cuts")
                          setBankFilter(bank)
                          setShowFilters(true)
                        }}
                      >
                        Ver cortes da banca <Icon name="arrow" size={16} />
                      </button>
                      <button
                        type="button"
                        className="button ghost danger"
                        onClick={async () => {
                          if (!window.confirm(`Excluir a banca "${bank}"?`))
                            return
                          if (
                            await mutate(
                              "/banks",
                              "DELETE",
                              { name: bank },
                              "Banca removida.",
                            )
                          ) {
                            setBankFilter("Todas as bancas")
                          }
                        }}
                      >
                        Excluir banca
                      </button>
                    </div>
                  </section>
                )
              })}
            </div>
          )}

          {page === "catalog" && (
            <section className="panel catalog-panel">
              <div className="panel-heading">
                <div>
                  <h2>Seu catálogo de produção</h2>
                  <p>
                    As opções cadastradas ficam disponíveis ao criar um corte.
                  </p>
                </div>
                <Icon name="shirt" size={22} />
              </div>
              <div className="catalog-tabs tabs">
                {([
                  ["models", "Modelos"],
                  ["colors", "Cores"],
                  ["sizes", "Tamanhos"],
                ] as const).map(([key, label]) => (
                  <button
                    key={key}
                    className={catalogType === key ? "active" : ""}
                    onClick={() => {
                      setCatalogType(key)
                      setCatalogValue("")
                      setCatalogEditing(null)
                      setCatalogModelIcon("hoodie")
                    }}
                  >
                    {label}
                    <span className="count-pill">
                      {data.catalog[key].length}
                    </span>
                  </button>
                ))}
              </div>
              <form
                className="catalog-add"
                onSubmit={async (e) => {
                  e.preventDefault()
                  const value = catalogValue.trim()
                  if (!value) return
                  const duplicate = data.catalog[catalogType].some(
                    (v) =>
                      v.toLowerCase() === value.toLowerCase() &&
                      (!catalogEditing ||
                        v.toLowerCase() !== catalogEditing.toLowerCase()),
                  )
                  if (duplicate) {
                    notify("Essa opção já está cadastrada.")
                    return
                  }
                  const action = catalogEditing ? "PATCH" : "POST"
                  const iconDetails =
                    catalogType === "models" ? { icon: catalogModelIcon } : {}
                  const body = catalogEditing
                    ? {
                        kind: catalogType,
                        value: catalogEditing,
                        nextValue: value,
                        ...iconDetails,
                      }
                    : { kind: catalogType, value, ...iconDetails }
                  const message = catalogEditing
                    ? "Opção atualizada do catálogo."
                    : "Opção adicionada ao catálogo."
                  if (await mutate("/catalog", action, body, message)) {
                    setCatalogValue("")
                    setCatalogEditing(null)
                    setCatalogModelIcon("hoodie")
                  }
                }}
              >
                {catalogType === "models" && (
                  <fieldset className="model-icon-picker">
                    <legend>Ícone do tipo de peça</legend>
                    <div className="model-icon-options">
                      {garmentOptions.map((option) => (
                        <button
                          type="button"
                          key={option.value}
                          className={`model-icon-option ${
                            catalogModelIcon === option.value ? "selected" : ""
                          }`}
                          aria-pressed={catalogModelIcon === option.value}
                          onClick={() => setCatalogModelIcon(option.value)}
                        >
                          <GarmentIconView name={option.value} size={27} />
                          <span>{option.label}</span>
                        </button>
                      ))}
                    </div>
                  </fieldset>
                )}
                <input
                  required
                  maxLength={50}
                  placeholder={`Nome ${
                    catalogType === "models"
                      ? "do modelo"
                      : catalogType === "colors"
                        ? "da cor"
                        : "do tamanho"
                  }...`}
                  aria-label="Nova opção do catálogo"
                  value={catalogValue}
                  onChange={(e) => setCatalogValue(e.target.value)}
                />
                <button className="button primary" disabled={busy}>
                  <Icon name={catalogEditing ? "check" : "plus"} size={18} />
                  {catalogEditing ? "Salvar" : "Adicionar"}
                </button>
                {catalogEditing && (
                  <button
                    type="button"
                    className="button secondary"
                    onClick={() => {
                      setCatalogValue("")
                      setCatalogEditing(null)
                      setCatalogModelIcon("hoodie")
                    }}
                    disabled={busy}
                  >
                    Cancelar
                  </button>
                )}
              </form>
              <div className="catalog-items">
                {data.catalog[catalogType].map((value) => (
                  <div className="catalog-item" key={value}>
                    <span className="catalog-item-icon">
                      {catalogType === "colors" ? (
                        <span className={`color-swatch ${colorClass(value)}`} />
                      ) : catalogType === "models" ? (
                        <GarmentIconView
                          name={data.catalog.modelIcons[value] || "hoodie"}
                          size={22}
                        />
                      ) : (
                        value
                      )}
                    </span>
                    <strong>{value}</strong>
                    <div className="catalog-item-actions">
                      <button
                        type="button"
                        className="text-button"
                        onClick={() => {
                          setCatalogValue(value)
                          setCatalogEditing(value)
                          if (catalogType === "models")
                            setCatalogModelIcon(
                              data.catalog.modelIcons[value] || "hoodie",
                            )
                        }}
                      >
                        Editar
                      </button>
                      <button
                        type="button"
                        className="text-button danger"
                        onClick={() => {
                          setModal({
                            type: "catalogDelete",
                            kind: catalogType,
                            value,
                          })
                        }}
                      >
                        Apagar
                      </button>
                    </div>
                    <span className="catalog-available">
                      <Icon name="check" size={14} />
                      Disponível
                    </span>
                  </div>
                ))}
              </div>
              <div className="catalog-note">
                <Icon name="help" size={17} />
                <p>
                  O catálogo é gerenciado pela fábrica. As bancas visualizam o
                  modelo, a cor e os tamanhos de cada corte.
                </p>
              </div>
            </section>
          )}

          {page === "reports" && (
            <>
              <div className="stats-grid report-stats">
                <Stat
                  label="Peças confirmadas"
                  value={number(reportConfirmedPieces)}
                  icon="box"
                  theme="mint"
                  foot={
                    <span className="stat-muted">No período selecionado</span>
                  }
                />
                <Stat
                  label="Remessas confirmadas"
                  value={number(reportConfirmedShipments.length)}
                  icon="send"
                  theme="blue"
                  foot={
                    <span className="stat-muted">Entregas registradas</span>
                  }
                />
                <Stat
                  label="Cortes concluídos"
                  value={number(reportCompletedCuts.length)}
                  icon="check"
                  theme="mint"
                  foot={
                    <span className="stat-muted">
                      Total entregue confirmado
                    </span>
                  }
                />
                <Stat
                  label="Conclusões no prazo"
                  value={`${Math.round((reportOnTimeCount / (reportCompletedCuts.length || 1)) * 100)}%`}
                  icon="clock"
                  theme="amber"
                  foot={
                    <span className="stat-muted">
                      {reportOnTimeCount} de {reportCompletedCuts.length} cortes
                    </span>
                  }
                />
              </div>
              <section className="panel report-panel">
                <div className="panel-heading">
                  <div>
                    <h2>Produção semanal por banca</h2>
                    <p>
                      {formatDateKey(reportWeekStart)} a {formatDateKey(reportWeekEnd)}
                      {" · pagamento previsto para segunda, "}
                      {formatDateKey(reportPaymentDate)}
                    </p>
                  </div>
                  <div className="report-filters">
                    {role === "factory" ? (
                      <label className="report-period-control">
                        Banca
                        <select
                          value={reportBank}
                          onChange={(event) => setReportBank(event.target.value)}
                        >
                          <option value="all">Todas as bancas</option>
                          {data.banks.map((bank) => (
                            <option key={bank} value={bank}>
                              {bank}
                            </option>
                          ))}
                        </select>
                      </label>
                    ) : (
                      <span className="report-current-bank">
                        Banca: {bankLabel(activeBank)}
                      </span>
                    )}
                    <label className="report-period-control">
                      Segunda-feira da semana
                      <input
                        type="date"
                        min="1970-01-05"
                        step={7}
                        value={reportWeekStart}
                        onChange={(event) => {
                          if (event.target.value) {
                            setReportWeekStart(
                              mondayOfWeek(new Date(`${event.target.value}T12:00:00`)),
                            )
                          }
                        }}
                      />
                    </label>
                  </div>
                </div>
                <div className="report-table-scroll">
                  <table className="report-table">
                    <thead>
                      <tr>
                        <th>Banca</th>
                        <th>Peças confirmadas</th>
                        <th>Remessas</th>
                        <th>Cortes concluídos</th>
                        <th>No prazo</th>
                      </tr>
                    </thead>
                    <tbody>
                      {(reportBankFilter === "all"
                        ? data.banks
                        : [reportBankFilter]
                      ).map((bank) => {
                        const bankCutIds = new Set(
                          reportCuts
                            .filter((cut) => cut.bank === bank)
                            .map((cut) => cut.id),
                        )
                        const bankShipments = reportConfirmedShipments.filter(
                          (shipment) => bankCutIds.has(shipment.cutId),
                        )
                        const bankCompletions = reportCompletedCuts.filter(
                          (completion) => completion.cut.bank === bank,
                        )
                        const onTime = bankCompletions.filter(
                          (completion) => completion.onTime,
                        ).length
                        return (
                          <tr key={bank}>
                            <td>
                              <strong>{bank}</strong>
                            </td>
                            <td>
                              {number(
                                bankShipments.reduce(
                                  (sum, shipment) => sum + shipment.quantity,
                                  0,
                                ),
                              )}
                            </td>
                            <td>{number(bankShipments.length)}</td>
                            <td>{number(bankCompletions.length)}</td>
                            <td>
                              {onTime}/{bankCompletions.length} (
                              {Math.round(
                                (onTime / (bankCompletions.length || 1)) * 100,
                              )}
                              %)
                            </td>
                          </tr>
                        )
                      })}
                    </tbody>
                  </table>
                </div>
              </section>
              <section className="panel report-panel report-history-panel">
                <div className="panel-heading">
                  <div>
                    <h2>Histórico de cortes concluídos</h2>
                    <p>
                      Conclusão calculada pela remessa confirmada que completou
                      o corte.
                    </p>
                  </div>
                  <span className="count-pill">
                    {reportCompletedCuts.length}
                  </span>
                </div>
                {reportCompletedCuts.length ? (
                  <div className="report-table-scroll">
                    <table className="report-table">
                      <thead>
                        <tr>
                          <th>Corte</th>
                          <th>Banca</th>
                          <th>Peças recebidas</th>
                          <th>Concluído em</th>
                          <th>Prazo</th>
                        </tr>
                      </thead>
                      <tbody>
                        {reportCompletedCuts.slice(0, 50).map((completion) => (
                          <tr key={completion.cut.id}>
                            <td>
                              <strong>#{completion.cut.id}</strong>
                              <small>
                                {completion.cut.model} · {completion.cut.color}{" "}
                                · {completion.cut.size}
                              </small>
                            </td>
                            <td>{completion.cut.bank}</td>
                            <td>{number(completion.cut.received)}</td>
                            <td>{formatConfirmedAt(completion.completedAt)}</td>
                            <td>
                              <span
                                className={`report-deadline ${
                                  completion.onTime ? "on-time" : "late"
                                }`}
                              >
                                {completion.onTime ? "No prazo" : "Atrasado"}
                              </span>
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                ) : (
                  <Empty
                    icon="chart"
                    title="Sem cortes concluídos neste período"
                    description="As conclusões aparecerão aqui após a fábrica confirmar as remessas."
                  />
                )}
              </section>
            </>
          )}

          {page === "settings" && role === "factory" && (
            <SettingsPage
              data={data}
              busy={busy}
              onCreateAdmin={(account) =>
                mutate("/admins", "POST", account, "Acesso de administrador criado.")
              }
              onSave={(factoryName, lowWorkThreshold) => {
                void mutate(
                  "/settings",
                  "PATCH",
                  { factoryName, lowWorkThreshold },
                  "Configura\u00e7\u00f5es da f\u00e1brica atualizadas.",
                )
              }}
            />
          )}
          <footer className="page-footer">
            <span>
              <Icon name="star" size={13} /> Stargold Cortes{" "}
              <span className="footer-separator">/</span> Feito para a sua
              produção fluir.
            </span>
            <span className="demo-label">
              {busy
                ? "Salvando…"
                : syncError
                  ? "Sincronização indisponível"
                  : "Atualização automática a cada 15 s"}
            </span>
          </footer>
        </main>
      </div>

      {toast && (
        <div className="toast" role="status">
          <span>
            <Icon name="check" size={18} />
          </span>
          {toast}
          <button
            className="icon-button"
            onClick={() => setToast("")}
            aria-label="Fechar aviso"
          >
            <Icon name="close" size={16} />
          </button>
        </div>
      )}
      {modal && (
        <ModalShell
          key={modal.type}
          title={
            modal.type === "new"
              ? "Novo corte"
              : modal.type === "receive"
                ? role === "bank"
                  ? "Enviar remessa"
                  : modal.shipmentId
                    ? "Conferir remessa"
                    : "Registrar recebimento"
                : modal.type === "assign"
                  ? modal.cutIds.length === 1
                    ? "Enviar corte para banca"
                    : "Enviar cortes para banca"
                  : modal.type === "milestone"
                    ? "Adicionar etapa de produção"
                    : modal.type === "issue"
                      ? "Registrar problema"
                      : modal.type === "detail"
                        ? `Corte #${modal.cutId}`
                        : modal.type === "bank"
                          ? "Nova banca"
                          : modal.type === "bankAccess"
                            ? `Editar acesso · ${modal.account.bank}`
                          : modal.type === "login"
                            ? "Seu espaço de produção"
                            : "Como podemos ajudar?"
          }
          onClose={() => setModal(null)}
        >
          {syncError && (
            <div className="warning-message" role="alert">
              <Icon name="warning" size={18} />
              <span>{syncError}</span>
            </div>
          )}
          {modal.type === "new" && (
            <NewCutForm
              data={data}
              busy={busy}
              onCancel={() => setModal(null)}
              onSubmit={(cut) => {
                void mutate(
                  "/cuts",
                  "POST",
                  cut,
                  cut.bank
                    ? "Corte criado e distribuído."
                    : "Corte criado e disponível para distribuição.",
                  true,
                )
              }}
            />
          )}
          {modal.type === "receive" && (
            <ReceiveForm
              cuts={visibleCuts}
              shipments={data.shipments}
              cutId={modal.cutId}
              shipmentId={modal.shipmentId}
              bankMode={role === "bank"}
              busy={busy}
              onCancel={() => setModal(null)}
              onSubmit={confirmReceive}
            />
          )}
          {modal.type === "assign" && (
            <form
              className="modal-form"
              onSubmit={async (event) => {
                event.preventDefault()
                const form = new FormData(event.currentTarget)
                const bank = String(form.get("bank"))
                const message =
                  modal.cutIds.length === 1
                    ? `Corte enviado para ${bank}.`
                    : `${modal.cutIds.length} cortes enviados para ${bank}.`
                if (
                  await mutate(
                    "/cuts",
                    "PATCH",
                    { cutIds: modal.cutIds, bank },
                    message,
                    true,
                  )
                )
                  setSelectedCutIds([])
              }}
            >
              <p>
                Escolha a banca responsável por{" "}
                {modal.cutIds.length === 1
                  ? "este corte"
                  : `estes ${modal.cutIds.length} cortes`}
                .
              </p>
              <label>
                Banca responsável
                <select name="bank" defaultValue="" required>
                  <option value="" disabled>
                    Selecione uma banca
                  </option>
                  {data.banks.map((bank) => (
                    <option key={bank} value={bank}>
                      {bank}
                    </option>
                  ))}
                </select>
              </label>
              <div className="modal-actions">
                <button
                  type="button"
                  className="button secondary"
                  onClick={() => setModal(null)}
                >
                  Cancelar
                </button>
                <button className="button primary" disabled={busy}>
                  <Icon name="send" size={17} />
                  {modal.cutIds.length === 1
                    ? "Enviar para banca"
                    : "Enviar cortes"}
                </button>
              </div>
            </form>
          )}
          {modal.type === "milestone" &&
            (() => {
              const cut = data.cuts.find((item) => item.id === modal.cutId)
              if (!cut) return null
              const milestones = data.milestones.filter(
                (item) => item.cutId === cut.id,
              )
              return (
                <MilestoneForm
                  cut={cut}
                  milestones={milestones}
                  busy={busy}
                  onCancel={() => setModal(null)}
                  onSubmit={async (targetQuantity, dueAt) => {
                    await mutate(
                      "/cut-milestones",
                      "POST",
                      { cutId: cut.id, targetQuantity, dueAt },
                      "Etapa de produção adicionada.",
                      true,
                    )
                  }}
                />
              )
            })()}
          {modal.type === "issue" && (
            <IssueForm
              cutId={modal.cutId}
              busy={busy}
              onCancel={() => setModal(null)}
              onSubmit={(title, description) =>
                void mutate(
                  "/cut-issues",
                  "POST",
                  { cutId: modal.cutId, title, description },
                  "Problema registrado no corte.",
                  true,
                )
              }
            />
          )}
          {modal.type === "detail" &&
            (() => {
              const cut = visibleCuts.find((c) => c.id === modal.cutId)
              if (!cut) return null
              const completed = remainingOf(cut) === 0
              const milestonesForCut = data.milestones.filter(
                (item) => item.cutId === cut.id,
              )
              const issuesForCut = data.issues.filter(
                (item) => item.cutId === cut.id,
              )
              const lastMilestone =
                milestonesForCut[milestonesForCut.length - 1]
              return (
                <div className="detail-content">
                  <div className="detail-product">
                    <span
                      className={`product-icon large ${colorClass(cut.color)}`}
                    >
                      <GarmentIconView
                        name={data.catalog.modelIcons[cut.model] || "hoodie"}
                        size={36}
                      />
                    </span>
                    <div>
                      <h3>{cut.model}</h3>
                      <p>
                        {cut.color} · {cut.size}
                      </p>
                    </div>
                    {completed ? <><span className="status complete">Concluído</span>{completionLabel(cut)}</> : <Status cut={cut} />}
                  </div>
                  <div className="detail-stats">
                    <div>
                      <span>Previsto</span>
                      <strong>
                        {number(cut.total)} <small>peças</small>
                      </strong>
                    </div>
                    <div>
                      <span>Recebido</span>
                      <strong>
                        {number(cut.received)} <small>peças</small>
                      </strong>
                    </div>
                    <div>
                      <span>
                        {role === "bank" ? "Disponível para enviar" : cut.received > cut.total ? "Excedente" : "A receber"}
                      </span>
                      <strong
                        className={
                          cut.received > cut.total ? "excess-text" : ""
                        }
                      >
                        {number(role === "bank" ? Math.max(0, remainingOf(cut) - (cut.pending || 0) - (cut.discarded || 0)) : cut.received > cut.total ? cut.received - cut.total : remainingOf(cut))}{" "}
                        <small>peças</small>
                      </strong>
                    </div>
                  </div>
                  {(cut.pending || 0) > 0 && <p className="info-message">{number(cut.pending!)} peças reservadas em remessas pendentes. Aguardando conferência da fábrica.</p>}
                  <div className="detail-meta">
                    <span>
                      Banca responsável<strong>{bankLabel(cut.bank)}</strong>
                    </span>
                    <span>
                      Previsão de entrega
                      <strong>
                        {new Date(cut.due + "T12:00:00").toLocaleDateString(
                          "pt-BR",
                        )}
                      </strong>
                    </span>
                  </div>
                  {cut.received > cut.total && (
                    <div className="warning-message">
                      <Icon name="warning" size={20} />
                      <span>
                        Este corte recebeu {cut.received - cut.total} peça(s) a
                        mais que o previsto. O excedente foi registrado.
                      </span>
                    </div>
                  )}
                  {cut.closedAt && (
                    <div className="warning-message">
                      <Icon name="warning" size={20} />
                      <span>
                        Finalizado com perda de {number(cut.total - cut.received)} peça(s).
                        Motivo: {cut.closeReason}
                      </span>
                    </div>
                  )}
                  <div className="detail-section-heading">
                    <h4>Etapas da produção</h4>
                    {role === "factory" &&
                      !completed &&
                      (lastMilestone?.targetQuantity || 0) < cut.total && (
                        <button
                          className="text-button"
                          onClick={() =>
                            setModal({ type: "milestone", cutId: cut.id })
                          }
                        >
                          <Icon name="plus" size={15} />
                          Adicionar etapa
                        </button>
                      )}
                  </div>
                  {milestonesForCut.length ? (
                    <div className="milestone-list">
                      {milestonesForCut.map((milestone) => {
                        const reached = cut.received >= milestone.targetQuantity
                        const overdue =
                          !reached &&
                          new Date(milestone.dueAt.replace(" ", "T")) <
                            new Date()
                        return (
                          <div className="milestone-row" key={milestone.id}>
                            <span className="milestone-icon">
                              <Icon
                                name={reached ? "check" : "clock"}
                                size={16}
                              />
                            </span>
                            <div className="milestone-info">
                              <strong>
                                {number(milestone.targetQuantity)} peças até{" "}
                                {formatLocalDateTime(milestone.dueAt)}
                              </strong>
                              <span>
                                Confirmadas:{" "}
                                {number(
                                  Math.min(
                                    cut.received,
                                    milestone.targetQuantity,
                                  ),
                                )}{" "}
                                / {number(milestone.targetQuantity)}
                              </span>
                              <div className="milestone-progress">
                                <span
                                  style={{
                                    width: `${Math.min((cut.received / milestone.targetQuantity) * 100, 100)}%`,
                                  }}
                                />
                              </div>
                            </div>
                            <span
                              className={`milestone-status ${
                                reached
                                  ? "complete"
                                  : overdue
                                    ? "late"
                                    : "pending"
                              }`}
                            >
                              {reached
                                ? "Atingida"
                                : overdue
                                  ? "Atrasada"
                                  : "Pendente"}
                            </span>
                            {role === "factory" && !completed && (
                              <button
                                className="icon-button"
                                aria-label={`Remover etapa de ${milestone.targetQuantity} peças`}
                                onClick={async () => {
                                  if (
                                    !window.confirm(
                                      "Remover esta etapa de produção?",
                                    )
                                  )
                                    return
                                  await mutate(
                                    "/cut-milestones",
                                    "DELETE",
                                    { milestoneId: milestone.id },
                                    "Etapa removida.",
                                  )
                                }}
                              >
                                <Icon name="close" size={15} />
                              </button>
                            )}
                          </div>
                        )
                      })}
                    </div>
                  ) : (
                    <p className="muted">
                      Nenhuma meta parcial planejada para este corte.
                    </p>
                  )}
                  <div className="detail-section-heading issue-section-heading">
                    <h4>Problemas</h4>
                    {!completed && <button
                      className="text-button"
                      onClick={() => setModal({ type: "issue", cutId: cut.id })}
                    >
                      <Icon name="plus" size={15} />
                      Registrar problema
                    </button>}
                  </div>
                  {issuesForCut.length ? (
                    <div className="cut-issue-list">
                      {issuesForCut.map((issue) => (
                        <article className="cut-issue" key={issue.id}>
                          <div className="cut-issue-heading">
                            <strong>{issue.title}</strong>
                            <span className={`issue-state ${issue.status}`}>
                              {issue.status === "open" ? "Aberto" : "Resolvido"}
                            </span>
                          </div>
                          <p>{issue.description}</p>
                          <small>
                            Registrado por {issue.reporter} · {issue.createdAt}
                            {issue.resolvedAt
                              ? ` · Resolvido ${issue.resolvedAt}`
                              : ""}
                          </small>
                          {role === "factory" && !completed && issue.status === "open" && (
                            <button
                              className="text-button"
                              onClick={() =>
                                void mutate(
                                  "/cut-issues",
                                  "PATCH",
                                  { issueId: issue.id },
                                  "Problema marcado como resolvido.",
                                )
                              }
                            >
                              <Icon name="check" size={14} />
                              Marcar como resolvido
                            </button>
                          )}
                        </article>
                      ))}
                    </div>
                  ) : (
                    <p className="muted">Nenhum problema registrado.</p>
                  )}
                  <h4>Remessas deste corte</h4>
                  <div className="detail-remittances">
                    {data.shipments
                      .filter((s) => s.cutId === cut.id)
                      .map((s) => (
                        <div key={s.id}>
                          <span>
                            <Icon
                              name={
                                s.status === "confirmed" ? "check" : "clock"
                              }
                              size={16}
                            />
                            {number(s.quantity)} peças <small>· {s.confirmedAt ? (s.status === "rejected" ? "Recusada em " : "Baixa em ") + formatConfirmedAt(s.confirmedAt) : s.date}</small>
                          </span>
                          <span
                            className={
                              s.status === "confirmed"
                                ? "green-text"
                                : "amber-text"
                            }
                          >
                            {s.status === "confirmed" ? "Recebido" : s.status === "rejected" ? "Recusada · peças devolvidas" : "Pendente"}
                          </span>
                        </div>
                      ))}
                    {!data.shipments.some((s) => s.cutId === cut.id) && (
                      <p className="muted">
                        Nenhuma remessa registrada neste corte.
                      </p>
                    )}
                  </div>
                  {!completed && <div className="modal-actions">
                    <button
                      className="button secondary"
                      onClick={() => setModal(null)}
                    >
                      Fechar
                    </button>
                    {role === "factory" &&
                      !cut.bank &&
                      cut.received === 0 &&
                      data.banks.length > 0 && (
                        <button
                          className="button primary"
                          onClick={() =>
                            setModal({ type: "assign", cutIds: [cut.id] })
                          }
                        >
                          <Icon name="send" size={17} />
                          Enviar para banca
                        </button>
                      )}
                    {role === "factory" && cut.bank && remainingOf(cut) > 0 && (
                      <button
                        className="button secondary"
                        disabled={busy}
                        onClick={() => {
                          const reason = window.prompt(
                            `Finalizar o corte #${cut.id} com ${number(remainingOf(cut))} peça(s) não recebida(s)? Informe o motivo.`,
                            "Peças com defeito",
                          )?.trim()
                          if (!reason) return
                          if (reason.length > 300) {
                            notify("Informe um motivo de até 300 caracteres.")
                            return
                          }
                          void mutate("/cuts/close", "POST", { cutId: cut.id, reason }, "Corte finalizado com perda.")
                        }}
                      >
                        Finalizar com perda
                      </button>
                    )}
                    {cut.bank && !cut.closedAt && (
                      <button
                        className="button primary"
                        onClick={() =>
                          setModal({ type: "receive", cutId: cut.id })
                        }
                      >
                        <Icon
                          name={role === "factory" ? "box" : "send"}
                          size={17}
                        />
                        {role === "factory"
                          ? "Dar baixa em peças"
                          : "Enviar peças"}
                      </button>
                    )}
                    {role === "factory" && <button
                      type="button"
                      className="button secondary danger"
                      onClick={async () => {
                        if (
                          !window.confirm(
                            `Excluir o corte #${cut.id} (${cut.model} - ${cut.color})?`,
                          )
                        )
                          return
                        if (
                          await mutate(
                            "/cuts",
                            "DELETE",
                            { cutId: cut.id },
                            "Corte removido.",
                          )
                        ) {
                          setModal(null)
                        }
                      }}
                    >
                      Excluir corte
                    </button>}
                  </div>}
                </div>
              )
            })()}
          {modal.type === "bank" && (
            <form
              className="modal-form"
              onSubmit={(e) => {
                e.preventDefault()
                const form = new FormData(e.currentTarget)
                const name = String(form.get("bank")).trim()
                if (
                  !name ||
                  data.banks.some((b) => b.toLowerCase() === name.toLowerCase())
                ) {
                  notify("Informe um nome novo para a banca.")
                  return
                }
                void mutate(
                  "/banks",
                  "POST",
                  {
                    name,
                    userName: String(form.get("userName")),
                    email: String(form.get("email")),
                    password: String(form.get("password")),
                  },
                  "Banca e acesso cadastrados.",
                  true,
                )
              }}
            >
              <p>Cadastre uma nova parceira para distribuir seus cortes.</p>
              <label>
                Nome da banca
                <input
                  autoFocus
                  name="bank"
                  required
                  maxLength={60}
                  placeholder="Ex.: Banca da Juliana"
                />
              </label>
              <label>
                Nome do responsável
                <input
                  name="userName"
                  required
                  maxLength={80}
                  autoComplete="name"
                />
              </label>
              <label>
                E-mail de acesso
                <input
                  name="email"
                  type="email"
                  required
                  maxLength={254}
                  autoComplete="off"
                />
              </label>
              <label>
                Senha inicial
                <input
                  name="password"
                  type="password"
                  required
                  minLength={12}
                  maxLength={128}
                  autoComplete="new-password"
                />
              </label>
              <div className="info-message">
                <Icon name="help" size={18} />A conta será criada para esta
                banca. Combine a senha inicial com o responsável por um canal
                seguro; nenhum e-mail é enviado automaticamente.
              </div>
              <div className="modal-actions">
                <button
                  type="button"
                  className="button secondary"
                  onClick={() => setModal(null)}
                >
                  Cancelar
                </button>
                <button className="button primary" disabled={busy}>
                  {busy ? "Cadastrando…" : "Cadastrar banca"}
                </button>
              </div>
            </form>
          )}
          {modal.type === "bankAccess" && (
            <form
              className="modal-form"
              onSubmit={(e) => {
                e.preventDefault()
                const form = new FormData(e.currentTarget)
                const password = String(form.get("password") || "")
                void mutate(
                  "/banks/access",
                  "PATCH",
                  {
                    userId: modal.account.id,
                    email: String(form.get("email")).trim(),
                    ...(password ? { password } : {}),
                  },
                  "Acesso da banca atualizado. A banca precisará entrar novamente.",
                  true,
                )
              }}
            >
              <p>Atualize as credenciais de {modal.account.bank}.</p>
              <label>
                E-mail de acesso
                <input
                  autoFocus
                  name="email"
                  type="email"
                  required
                  maxLength={254}
                  defaultValue={modal.account.email}
                  autoComplete="off"
                />
              </label>
              <label>
                Nova senha <span>(opcional)</span>
                <input
                  name="password"
                  type="password"
                  minLength={12}
                  maxLength={128}
                  autoComplete="new-password"
                  placeholder="Deixe em branco para manter a atual"
                />
              </label>
              <div className="info-message">
                <Icon name="help" size={18} />Ao salvar, a sessão atual da banca será encerrada. A nova senha deve ter pelo menos 12 caracteres.
              </div>
              <div className="modal-actions">
                <button type="button" className="button secondary" onClick={() => setModal(null)}>Cancelar</button>
                <button className="button primary" disabled={busy}>{busy ? "Salvando…" : "Salvar alterações"}</button>
              </div>
            </form>
          )}
          {modal.type === "login" && (
            <div className="login-content">
              <span className="login-mark">
                <Icon
                  name={role === "factory" ? "factory" : "users"}
                  size={32}
                />
              </span>
              <h3>{user.name}</h3>
              <p>
                {role === "factory" ? "Administrador da fábrica" : activeBank}
              </p>
              <div className="info-message">
                <Icon name="help" size={18} />
                Seu perfil é definido pela conta. Para acessar outro espaço,
                saia e entre com a conta correspondente.
              </div>
              <button
                className="button primary"
                disabled={busy}
                onClick={() => void logout()}
              >
                <Icon name="logout" size={18} />
                Sair da conta
              </button>
            </div>
          )}
          {modal.type === "catalogDelete" && (
            <div className="catalog-delete-content">
              <div className="catalog-delete-preview">
                <span className="catalog-item-icon large">
                  {modal.kind === "colors" ? (
                    <span
                      className={`color-swatch ${colorClass(modal.value)}`}
                    />
                  ) : modal.kind === "models" ? (
                    <GarmentIconView
                      name={data.catalog.modelIcons[modal.value] || "hoodie"}
                      size={25}
                    />
                  ) : (
                    modal.value
                  )}
                </span>
                <div>
                  <span className="catalog-delete-label">
                    {modal.kind === "models"
                      ? "MODELO"
                      : modal.kind === "colors"
                        ? "COR"
                        : "TAMANHO"}
                  </span>
                  <strong>{modal.value}</strong>
                </div>
              </div>
              <div className="catalog-delete-warning">
                <Icon name="warning" size={18} />
                <span>
                  Esta opção será removida do catálogo e deixará de aparecer nas
                  opções de criação de corte.
                </span>
              </div>
              <div className="catalog-delete-actions">
                <button
                  type="button"
                  className="button secondary"
                  onClick={() => setModal(null)}
                >
                  Cancelar
                </button>
                <button
                  className="button primary danger"
                  disabled={busy}
                  onClick={async () => {
                    if (
                      await mutate(
                        "/catalog",
                        "DELETE",
                        { kind: modal.kind, value: modal.value },
                        "Opção removida do catálogo.",
                      )
                    ) {
                      setCatalogValue("")
                      setCatalogEditing(null)
                      setModal(null)
                    }
                  }}
                >
                  <Icon name="close" size={17} />
                  Remover do catálogo
                </button>
              </div>
            </div>
          )}
          {modal.type === "printLabel" && (
            <PrintLabel
              cut={data.cuts.find((c) => c.id === modal.cutId)!}
              onClose={() => setModal(null)}
              onPrint={() => {
                notify("Etiqueta impressa com sucesso!")
                setModal(null)
              }}
            />
          )}
          {modal.type === "help" && (
            <div className="help-content">
              <p>Um fluxo simples, do corte ao recebimento.</p>
              {[
                {
                  number: "01",
                  title: "A fábrica cria e distribui",
                  description:
                    "Em Novo corte, selecione modelo, cor, tamanhos, quantidade e a banca responsável.",
                },
                {
                  number: "02",
                  title: "A banca informa o envio",
                  description:
                    "Entre com a conta da banca. Em Enviar remessa, informe o corte e a quantidade de peças.",
                },
                {
                  number: "03",
                  title: "A fábrica confere e confirma",
                  description:
                    "Em Remessas, confira a quantidade enviada e confirme o recebimento.",
                },
                {
                  number: "04",
                  title: "Baixa direta, sem burocracia",
                  description:
                    "A fábrica pode dar baixa sem uma solicitação da banca. Se houver excedente, mostramos um alerta e pedimos confirmação.",
                },
              ].map((item) => (
                <div className="help-step" key={item.number}>
                  <span>{item.number}</span>
                  <div>
                    <strong>{item.title}</strong>
                    <p>{item.description}</p>
                  </div>
                </div>
              ))}
              <KeyboardShortcuts />
              <div className="info-message">
                <Icon name="help" size={18} />
                As alterações são salvas no servidor e atualizadas
                automaticamente entre a fábrica e as bancas.
              </div>
            </div>
          )}
        </ModalShell>
      )}
    </div>
    <InstallApp />
    </>
  )
}

