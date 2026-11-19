import { emptyData } from "./api"
import type { Cut, Data } from "./api"

export const number = (value: number) => value.toLocaleString("pt-BR")
export const formatLocalDateTime = (value: string) => {
  const date = new Date(value.replace(" ", "T"))
  return Number.isNaN(date.getTime())
    ? value
    : date.toLocaleString("pt-BR", {
        day: "2-digit",
        month: "2-digit",
        hour: "2-digit",
        minute: "2-digit",
      })
}
export const parseConfirmedAt = (value: string) =>
  new Date(`${value.replace(" ", "T")}Z`)
export const dateKeyInSaoPaulo = (value: string) => {
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone: "America/Sao_Paulo",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).formatToParts(parseConfirmedAt(value))
  const values = Object.fromEntries(
    parts.map((part) => [part.type, part.value]),
  )
  return `${values.year}-${values.month}-${values.day}`
}
export const formatConfirmedAt = (value: string) =>
  parseConfirmedAt(value).toLocaleString("pt-BR", {
    timeZone: "America/Sao_Paulo",
    day: "2-digit",
    month: "2-digit",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  })
export const toDateTimeLocal = (date: Date) =>
  new Date(date.getTime() - date.getTimezoneOffset() * 60000)
    .toISOString()
    .slice(0, 16)
export const withCatalogDefaults = (data: Data): Data => {
  const catalog = data.catalog || emptyData.catalog
  return {
    ...data,
    milestones: data.milestones || [],
    issues: data.issues || [],
    lowWorkThreshold: data.lowWorkThreshold ?? 100,
    catalog: {
      ...emptyData.catalog,
      ...catalog,
      modelIcons: catalog.modelIcons || {},
    },
  }
}
export const splitCutTotals = (total: number, sizes: string[]) => {
  const base = Math.floor(total / sizes.length)
  const remainder = total % sizes.length
  return sizes.map((size, index) => ({
    size,
    total: base + (index < remainder ? 1 : 0),
  }))
}
export const remainingOf = (cut: Cut) =>
  cut.closedAt ? 0 : Math.max(cut.total - cut.received, 0)
export const statusOf = (cut: Cut) =>
  cut.received > cut.total
    ? "Excedente"
    : remainingOf(cut) === 0
      ? "Concluído"
      : cut.received > 0
        ? "Em produção"
        : cut.bank
          ? "Distribuído"
          : "Disponível"
export const colorClass = (color: string) => {
  const normalized = color
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLocaleLowerCase("pt-BR")
  const colors: Record<string, string> = {
    preto: "swatch-black",
    "cinza mescla": "swatch-gray",
    cinza: "swatch-gray",
    "verde militar": "swatch-green",
    verde: "swatch-green",
    bege: "swatch-beige",
    "azul-marinho": "swatch-navy",
    "azul marinho": "swatch-navy",
    "azul escuro": "swatch-navy",
    azul: "swatch-blue",
    "azul claro": "swatch-light-blue",
    branco: "swatch-white",
    amarelo: "swatch-yellow",
    dourado: "swatch-gold",
    vermelho: "swatch-red",
    rosa: "swatch-pink",
    laranja: "swatch-orange",
    roxo: "swatch-purple",
    lilas: "swatch-purple",
    marrom: "swatch-brown",
  }
  return colors[normalized] || "swatch-custom"
}
