import { useState } from "react"
import type { Cut, Shipment } from "../api"
import CutAttributes from "../components/CutAttributes"
import { Icon } from "../components/icons"
import { Empty } from "../components/ui"
import { number, remainingOf } from "../utils"

type Entry = { cut: Cut; shipment: Shipment }

function byBank(entries: Entry[]) {
  const groups = new Map<string, Entry[]>()
  for (const entry of entries) {
    const bank = entry.cut.bank || "Sem banca"
    const group = groups.get(bank)
    if (group) group.push(entry)
    else groups.set(bank, [entry])
  }
  return groups
}

export default function ShipmentsPage({ cuts, shipments, factory, onReview, onReject, busy, onView }: {
  cuts: Cut[]
  shipments: Shipment[]
  factory: boolean
  busy: boolean
  onReject: (shipmentId: string) => void
  onReview: (cutId: string, shipmentId: string) => void
  onView: (cutId: string) => void
}) {
  const [bank, setBank] = useState("")
  const [history, setHistory] = useState(false)
  const byId = new Map(cuts.map(cut => [cut.id, cut]))
  const entries = shipments.flatMap(shipment => {
    const cut = byId.get(shipment.cutId)
    return cut ? [{ cut, shipment }] : []
  })
  const groups = byBank(entries)
  const banks = [...groups.keys()].sort((a, b) => a.localeCompare(b, "pt-BR"))
  const selectedBank = banks.includes(bank) ? bank : ""
  const scope = entries.filter(({ cut }) => !selectedBank || (cut.bank || "Sem banca") === selectedBank)
  const pending = scope.filter(({ shipment }) => shipment.status === "pending").length
  const shown = factory ? scope.filter(({ shipment }) => (shipment.status !== "pending") === history) : scope
  const grouped = byBank(shown)

  return (
    <section className="panel">
      <div className="panel-heading"><div><h2>Remessas <span className="count-pill">{shown.length}</span></h2>
        <p>{pending} aguardando confirmação</p></div></div>
      {factory && <div className="shipment-controls">
        <div className="tabs" aria-label="Situação da remessa">
          <button type="button" aria-pressed={!history} className={!history ? "active" : ""} onClick={() => setHistory(false)}>Pendentes ({pending})</button>
          <button type="button" aria-pressed={history} className={history ? "active" : ""} onClick={() => setHistory(true)}>Histórico ({scope.length - pending})</button>
        </div>
        <label>Banca <select value={selectedBank} onChange={event => setBank(event.target.value)}>
          <option value="">Todas as bancas</option>
          {banks.map(name => <option key={name}>{name}</option>)}
        </select></label>
      </div>}
      {banks.filter(name => grouped.has(name)).map(name => (
        <section key={name} className="shipment-group">
          <h3>{name} <span className="count-pill">{grouped.get(name)!.length}</span></h3>
          <div className="shipment-list">
            {grouped.get(name)!.map(({ cut, shipment }) => {
              const awaiting = shipment.status === "pending"
              return <article className="shipment-card" key={shipment.id}>
                <span className={`shipment-icon ${shipment.status}`}><Icon name={awaiting ? "box" : "check"} size={23} /></span>
                <div className="shipment-info">
                  <strong>Corte #{cut.id} <span className={`status ${awaiting ? "distributed" : "complete"}`}>{awaiting ? "Aguardando confirmação" : shipment.status === "rejected" ? "Recusada · peças devolvidas" : "Recebido"}</span></strong>
                  <CutAttributes cut={cut} />
                  <small>{shipment.date}{shipment.direct ? " · Baixa direta pela fábrica" : ""}</small>
                </div>
                <div className="shipment-quantity"><strong>{number(shipment.quantity)}</strong><span>peças</span></div>
                {awaiting && factory ? <><button disabled={busy} type="button" className="button primary small" onClick={() => onReview(cut.id, shipment.id)}><Icon name="check" size={17} />Conferir</button><button type="button" className="button secondary small" disabled={busy} onClick={() => onReject(shipment.id)}>Deletar remessa</button></>
                  : remainingOf(cut) > 0 && <button type="button" className="icon-button" onClick={() => onView(cut.id)} aria-label={`Ver corte ${cut.id}`}><Icon name="chevron" /></button>}
              </article>
            })}
          </div>
        </section>
      ))}
      {shown.length === 0 && <Empty icon="box" title={factory && !history ? "Nenhuma remessa pendente" : "Nenhuma remessa por aqui"} description={factory && !history ? "Os recebimentos confirmados estão no histórico." : "As remessas desta seleção aparecerão aqui."} />}
    </section>
  )
}
