import { useEffect, useRef } from "react"
import type { ReactNode } from "react"
import type { Cut } from "../api"
import { Icon } from "./icons"
import type { IconName } from "./icons"
import { statusOf } from "../utils"

export function Status({ cut }: { cut: Cut }) {
  const status = statusOf(cut)
  return (
    <span
      className={`status ${
        status === "Concluído"
          ? "complete"
          : status === "Excedente"
            ? "excess"
            : status === "Disponível"
              ? "available"
              : status === "Distribuído"
                ? "distributed"
                : "production"
      }`}
    >
      <span />
      {status}
    </span>
  )
}

export function Stat({
  label,
  value,
  icon,
  theme,
  foot,
}: {
  label: string
  value: string
  icon: IconName
  theme: string
  foot: ReactNode
}) {
  return (
    <section className="stat-card">
      <div className="stat-top">
        <span>{label}</span>
        <span className={`stat-icon ${theme}`}>
          <Icon name={icon} size={20} />
        </span>
      </div>
      <strong className="stat-value">{value}</strong>
      <div className="stat-foot">{foot}</div>
    </section>
  )
}
export function Empty({
  icon,
  title,
  description,
}: {
  icon: IconName
  title: string
  description: string
}) {
  return (
    <div className="empty-state">
      <Icon name={icon} size={30} />
      <strong>{title}</strong>
      <p>{description}</p>
    </div>
  )
}
export function ModalShell({
  title,
  children,
  onClose,
}: {
  title: string
  children: ReactNode
  onClose: () => void
}) {
  const ref = useRef<HTMLDivElement>(null)
  const closeRef = useRef(onClose)
  useEffect(() => { closeRef.current = onClose }, [onClose])
  useEffect(() => {
    const previous = document.activeElement as HTMLElement
    const previousOverflow = document.body.style.overflow
    document.body.style.overflow = "hidden"
    const element = ref.current
    const focusables = () =>
      Array.from(
        element?.querySelectorAll<HTMLElement>(
          'button, input, select, textarea, [tabindex="0"]',
        ) || [],
      ).filter((e) => !e.hasAttribute("disabled"))
    ;(
      element?.querySelector<HTMLElement>("[autofocus]") || focusables()[0]
    )?.focus()
    function keydown(e: KeyboardEvent) {
      if (e.key === "Escape" && !e.defaultPrevented) closeRef.current()
      if (e.key === "Tab") {
        const all = focusables()
        const first = all[0]
        const last = all[all.length - 1]
        if (e.shiftKey && document.activeElement === first) {
          e.preventDefault()
          last?.focus()
        } else if (!e.shiftKey && document.activeElement === last) {
          e.preventDefault()
          first?.focus()
        }
      }
    }
    document.addEventListener("keydown", keydown)
    return () => {
      document.body.style.overflow = previousOverflow
      document.removeEventListener("keydown", keydown)
      previous?.focus()
    }
  }, [])
  return (
    <div
      className="modal-overlay"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) onClose()
      }}
    >
      <div
        className="modal"
        ref={ref}
        role="dialog"
        aria-modal="true"
        aria-labelledby="modal-title"
      >
        <div className="modal-header">
          <h2 id="modal-title">{title}</h2>
          <button
            className="icon-button"
            onClick={onClose}
            aria-label="Fechar janela"
          >
            <Icon name="close" />
          </button>
        </div>
        {children}
      </div>
    </div>
  )
}
