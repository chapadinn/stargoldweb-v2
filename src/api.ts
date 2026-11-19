export type Cut = {
  id: string
  model: string
  color: string
  size: string
  total: number
  received: number
  pending?: number
  discarded?: number
  closedAt?: string | null
  closeReason?: string | null
  bank: string
  due: string
}
export type Shipment = {
  id: string
  cutId: string
  quantity: number
  status: "pending" | "confirmed" | "rejected"
  date: string
  confirmedAt?: string | null
  direct?: boolean
}
export type CutMilestone = {
  id: string
  cutId: string
  targetQuantity: number
  dueAt: string
}
export type CutIssue = {
  id: string
  cutId: string
  title: string
  description: string
  status: "open" | "resolved"
  reporter: string
  createdAt: string
  resolvedAt: string | null
}
export type Activity = {
  id: string
  title: string
  description: string
  time: string
  type: "receive" | "cut" | "send"
}
export type GarmentIcon =
  | "hoodie"
  | "zip-hoodie"
  | "crewneck"
  | "pants"
  | "shorts"
  | "cropped-zip-hoodie"
export type CatalogKind = "models" | "colors" | "sizes"
export type Catalog = {
  models: string[]
  colors: string[]
  sizes: string[]
  modelIcons: Record<string, GarmentIcon>
}
export type BankAccount = {
  id: string
  bank: string
  userName: string
  email: string
}
export type Data = {
  cuts: Cut[]
  shipments: Shipment[]
  milestones: CutMilestone[]
  issues: CutIssue[]
  activities: Activity[]
  catalog: Catalog
  banks: string[]
  bankAccounts: BankAccount[]
  factoryName: string
  lowWorkThreshold: number
}
export type User = {
  id: string
  name: string
  role: "factory" | "bank"
  bank: string | null
}
export const emptyData: Data = {
  cuts: [],
  shipments: [],
  milestones: [],
  issues: [],
  activities: [],
  catalog: { models: [], colors: [], sizes: [], modelIcons: {} },
  banks: [],
  bankAccounts: [],
  factoryName: "Stargold Cortes",
  lowWorkThreshold: 100,
}
export class ApiError extends Error {
  constructor(
    message: string,
    public status: number,
  ) {
    super(message)
  }
}
export async function api<T>(
  path: string,
  method = "GET",
  body?: unknown,
): Promise<T> {
  let response: Response
  try {
    response = await fetch(`/api${path}`, {
      method,
      credentials: "same-origin",
      headers: body === undefined ? {} : { "Content-Type": "application/json" },
      body: body === undefined ? undefined : JSON.stringify(body),
      signal: AbortSignal.timeout(15000),
    })
  } catch {
    throw new ApiError(
      "Não foi possível conectar ao servidor. Verifique a conexão e tente novamente.",
      503,
    )
  }
  const payload = await response.json().catch(() => null)
  if (!response.ok || !payload)
    throw new ApiError(
      payload?.message ||
        "O serviço está indisponível. Verifique se a API e o MySQL estão configurados.",
      response.ok ? 503 : response.status,
    )
  return payload as T
}
