import type { ReactNode } from "react"
import type { GarmentIcon } from "../api"

export type IconName = "grid" | "cuts" | "box" | "users" | "shirt" | "chart" | "settings" | "help" | "arrow" | "chevron" | "plus" | "search" | "bell" | "check" | "clock" | "download" | "filter" | "close" | "menu" | "logout" | "factory" | "trend" | "calendar" | "warning" | "send" | "star" | "moon" | "sun"
type GarmentOption = {
  value: GarmentIcon
  label: string
}
export const garmentOptions: GarmentOption[] = [
  { value: "hoodie", label: "Moletom canguru" },
  { value: "zip-hoodie", label: "Moletom com zíper" },
  { value: "crewneck", label: "Moletom careca" },
  { value: "pants", label: "Calça" },
  { value: "shorts", label: "Bermuda" },
  { value: "cropped-zip-hoodie", label: "Cropped com zíper" },
]
export function GarmentIconView({
  name,
  size = 24,
}: {
  name: GarmentIcon
  size?: number
}) {
  const drawings: Record<GarmentIcon, ReactNode> = {
    hoodie: (
      <>
        <path d="m17 9-7 4-6 11 7 4 4-7v17h18V21l4 7 7-4-6-11-7-4Z" />
        <path d="M17 9c0-7 14-7 14 0M18 30h12v6H18z" />
      </>
    ),
    "zip-hoodie": (
      <>
        <path d="m17 9-7 4-6 11 7 4 4-7v17h18V21l4 7 7-4-6-11-7-4Z" />
        <path d="M17 9c0-7 14-7 14 0M24 13v25m-8-9 7 2v6l-7-2m17-6-7 2v6l7-2" />
      </>
    ),
    crewneck: (
      <>
        <path d="m17 10-7 3-6 11 7 4 4-7v17h18V21l4 7 7-4-6-11-7-3Z" />
        <path d="M18 9c1 6 11 6 12 0" />
      </>
    ),
    pants: (
      <>
        <path d="M13 7h22l-2 13-3 21h-8l-2-18-3 18h-8l-2-21-2-13Z" />
        <path d="M13 13h22M22 23h8" />
      </>
    ),
    shorts: (
      <>
        <path d="M13 8h22l-2 12-3 15h-8l-2-11-3 11h-8l-2-15-2-12Z" />
        <path d="M13 14h22M22 24h8" />
      </>
    ),
    "cropped-zip-hoodie": (
      <>
        <path d="m17 8-7 4-6 11 7 4 4-7v11h18V20l4 7 7-4-6-11-7-4Z" />
        <path d="M17 8c0-7 14-7 14 0M24 13v18M15 31h18" />
      </>
    ),
  }
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 48 48"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      {drawings[name]}
    </svg>
  )
}
export function Icon({
  name,
  size = 20,
  className = "",
}: {
  name: IconName
  size?: number
  className?: string
}) {
  const paths: Record<IconName, ReactNode> = {
    grid: (
      <>
        <rect x="3" y="3" width="7" height="7" rx="1.5" />
        <rect x="14" y="3" width="7" height="7" rx="1.5" />
        <rect x="3" y="14" width="7" height="7" rx="1.5" />
        <rect x="14" y="14" width="7" height="7" rx="1.5" />
      </>
    ),
    cuts: (
      <>
        <circle cx="6" cy="6" r="3" />
        <circle cx="6" cy="18" r="3" />
        <path d="m8.2 8.2 12.3 12.3M8.2 15.8 20.5 3.5M14 14l-2-2" />
      </>
    ),
    box: (
      <>
        <path d="m12 3 9 5-9 5-9-5 9-5ZM3 8v9l9 5 9-5V8M12 13v9M7.5 5.5l9 5" />
      </>
    ),
    users: (
      <>
        <circle cx="9" cy="8" r="3" />
        <path d="M3 21v-3a6 6 0 0 1 12 0v3M16 5a3 3 0 0 1 0 6M18 15a5 5 0 0 1 3 4v2" />
      </>
    ),
    shirt: (
      <path d="m8 3-5 3-2 5 4 2 1-2v10h12V11l1 2 4-2-2-5-5-3c0 4-8 4-8 0Z" />
    ),
    chart: (
      <>
        <path d="M4 3v18h17M8 16v-5M13 16V7M18 16v-8" />
      </>
    ),
    settings: (
      <>
        <path d="m9 3-.6 2-2 .9-2-.4L2.5 10l1.5 1.5v2L2.5 15l1.9 3.5 2-.4 2 .9.6 2h6l.6-2 2-.9 2 .4 1.9-3.5-1.5-1.5v-2l1.5-1.5-1.9-3.5-2 .4-2-.9L15 3Z" />
        <circle cx="12" cy="12" r="3" />
      </>
    ),
    help: (
      <>
        <circle cx="12" cy="12" r="9" />
        <path d="M9.5 9a2.5 2.5 0 1 1 4 2c-1.5 1-1.5 1.5-1.5 3M12 17h.01" />
      </>
    ),
    arrow: <path d="M4 12h16m-6-6 6 6-6 6" />,
    chevron: <path d="m9 5 7 7-7 7" />,
    plus: <path d="M12 5v14M5 12h14" />,
    search: (
      <>
        <circle cx="10.5" cy="10.5" r="6.5" />
        <path d="m16 16 5 5" />
      </>
    ),
    bell: (
      <>
        <path d="M18 8a6 6 0 0 0-12 0c0 7-3 7-3 9h18c0-2-3-2-3-9M10 21h4" />
      </>
    ),
    check: <path d="m5 12 4 4L19 6" />,
    clock: (
      <>
        <circle cx="12" cy="12" r="9" />
        <path d="M12 7v5l3 2" />
      </>
    ),
    download: (
      <>
        <path d="M12 3v12m-4-4 4 4 4-4M4 16v5h16v-5" />
      </>
    ),
    filter: (
      <>
        <path d="M4 7h16M4 17h16" />
        <circle cx="8" cy="7" r="2" fill="currentColor" />
        <circle cx="16" cy="17" r="2" fill="currentColor" />
      </>
    ),
    close: <path d="m6 6 12 12M6 18 18 6" />,
    menu: <path d="M4 6h16M4 12h16M4 18h16" />,
    logout: (
      <>
        <path d="M9 3H4v18h5M10 12h11m-4-4 4 4-4 4" />
      </>
    ),
    factory: (
      <>
        <path d="M3 21V10l6 3V9l6 3V3h4l2 18H3ZM7 17h1m4 0h1m4 0h1" />
      </>
    ),
    trend: (
      <>
        <path d="m3 17 6-6 4 4 8-10M15 5h6v6" />
      </>
    ),
    calendar: (
      <>
        <rect x="3" y="5" width="18" height="16" rx="2" />
        <path d="M7 3v4M17 3v4M3 11h18" />
      </>
    ),
    warning: (
      <>
        <path d="m12 3 10 18H2L12 3ZM12 9v5M12 17h.01" />
      </>
    ),
    send: (
      <>
        <path d="m22 2-7 20-4-9-9-4 20-7ZM11 13 22 2" />
      </>
    ),
    star: (
      <path d="m12 2 2.8 6.5 7.2.7-5.5 4.8 1.7 7-6.2-3.7L5.8 21l1.7-7L2 9.2l7.2-.7L12 2Z" />
    ),
    moon: (
      <path d="M21 12.79A9 9 0 1 1 11.21 3 7 7 0 0 0 21 12.79z" />
    ),
    sun: (
      <>
        <circle cx="12" cy="12" r="4" />
        <path d="M12 2v2M12 20v2M4.93 4.93l1.41 1.41M17.66 17.66l1.41 1.41M2 12h2M20 12h2M6.34 17.66l-1.41 1.41M19.07 4.93l-1.41 1.41" />
      </>
    ),
  }
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.65"
      strokeLinecap="round"
      strokeLinejoin="round"
      className={className}
      aria-hidden="true"
    >
      {paths[name]}
    </svg>
  )
}
