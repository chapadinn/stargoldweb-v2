import { useEffect, useRef, useState } from "react"
import type { FormEvent } from "react"
import type { Cut, CutMilestone, Data, Shipment } from "../api"
import { Icon } from "./icons"
import { colorClass, number, remainingOf, splitCutTotals, toDateTimeLocal } from "../utils"
import CutAttributes from "./CutAttributes"

export function NewCutForm({
  data,
  busy,
  onSubmit,
  onCancel,
}: {
  data: Data
  busy: boolean
  onSubmit: (cut: Omit<Cut, "id" | "received">) => void
  onCancel: () => void
}) {
  const [sizes, setSizes] = useState<string[]>(
    ["P", "M", "G", "GG"].filter((s) => data.catalog.sizes.includes(s)),
  )
  const [color, setColor] = useState(data.catalog.colors[0] || "")
  const [quantity, setQuantity] = useState<number>(0)
  const [error, setError] = useState("")
  function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault()
    if (!sizes.length) {
      setError("Selecione pelo menos um tamanho.")
      return
    }
    if (!color) {
      setError("Selecione uma cor.")
      return
    }
    const values = new FormData(e.currentTarget)
    const total = Number(values.get("total"))
    if (!Number.isInteger(total) || total <= 0) return
    onSubmit({
      model: String(values.get("model")),
      color,
      size: sizes.join(", "),
      total,
      bank: String(values.get("bank") ?? "").trim(),
      due: String(values.get("due")),
    })
  }
  const distributed =
    sizes.length > 1 && quantity > 0 ? splitCutTotals(quantity, sizes) : []
  return (
    <form className="modal-form" onSubmit={submit}>
      <p>Comece com as informações do corte. A banca acompanha o restante.</p>
      <label>
        Modelo
        <select name="model" required>
          {data.catalog.models.map((v) => (
            <option key={v}>{v}</option>
          ))}
        </select>
      </label>
      <div className="form-grid">
        <fieldset className="color-field">
          <legend>Cor</legend>
          <div className="color-options">
            {data.catalog.colors.map((value) => (
              <button
                type="button"
                key={value}
                className={`color-option ${color === value ? "selected" : ""}`}
                aria-pressed={color === value}
                onClick={() => {
                  setColor(value)
                  setError("")
                }}
              >
                <span className={`color-swatch ${colorClass(value)}`} />
                {value}
              </button>
            ))}
          </div>
        </fieldset>
        <label>
          Quantidade de peças
          <input
            name="total"
            type="number"
            min="1"
            max="1000000"
            step="1"
            placeholder="Ex.: 200"
            required
            value={quantity || ""}
            onChange={(e) => setQuantity(Number(e.target.value) || 0)}
          />
        </label>
      </div>
      <fieldset>
        <legend>Tamanhos do corte</legend>
        <div className="size-options">
          {data.catalog.sizes.map((s) => (
            <label key={s} className={sizes.includes(s) ? "selected" : ""}>
              <input
                type="checkbox"
                checked={sizes.includes(s)}
                onChange={(e) => {
                  setSizes((prev) =>
                    e.target.checked
                      ? [...prev, s]
                      : prev.filter((v) => v !== s),
                  )
                  setError("")
                }}
              />
              <Icon name="shirt" size={14} />
              <span>{s}</span>
            </label>
          ))}
        </div>
        {sizes.length > 1 && (
          <div className="catalog-preview">
            <Icon name="help" size={16} />
            <span>
              A quantidade será dividida entre os tamanhos selecionados:{" "}
              {distributed
                .map((item) => `${item.size} ${item.total}`)
                .join(" · ") || "-"}
            </span>
          </div>
        )}
        {error && <span className="form-error">{error}</span>}
      </fieldset>
      <div className="form-grid">
        <label>
          Banca responsável
          <select name="bank" defaultValue="">
            <option value="">Sem banca</option>
            {data.banks.map((v) => (
              <option key={v} value={v}>
                {v}
              </option>
            ))}
          </select>
        </label>
        <label>
          Previsão de entrega
          <input
            name="due"
            type="date"
            defaultValue={new Date().toISOString().slice(0, 10)}
            required
          />
        </label>
      </div>
      <div className="info-message">
        <Icon name="users" size={18} />
        {data.banks.length
          ? "O corte ficará disponível na visão da banca selecionada."
          : "Você pode criar este corte sem banca e atribuir depois."}
      </div>
      <div className="modal-actions">
        <button type="button" className="button secondary" onClick={onCancel}>
          Cancelar
        </button>
        <button className="button primary" disabled={busy}>
          <Icon name="plus" size={17} />
          Criar corte
        </button>
      </div>
    </form>
  )
}
export function MilestoneForm({
  cut,
  milestones,
  busy,
  onSubmit,
  onCancel,
}: {
  cut: Cut
  milestones: CutMilestone[]
  busy: boolean
  onSubmit: (targetQuantity: number, dueAt: string) => void
  onCancel: () => void
}) {
  const latest = milestones[milestones.length - 1]
  const minimumTarget = (latest?.targetQuantity || 0) + 1
  const previousDue = latest ? new Date(latest.dueAt.replace(" ", "T")) : null
  const defaultDue = previousDue
    ? toDateTimeLocal(new Date(previousDue.getTime() + 60 * 60 * 1000))
    : `${cut.due}T12:00`
  const minimumDue = previousDue
    ? toDateTimeLocal(new Date(previousDue.getTime() + 60 * 1000))
    : undefined
  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const form = new FormData(event.currentTarget)
    const targetQuantity = Number(form.get("targetQuantity"))
    const dueAt = String(form.get("dueAt"))
    if (
      Number.isInteger(targetQuantity) &&
      targetQuantity >= minimumTarget &&
      targetQuantity <= cut.total &&
      dueAt
    )
      onSubmit(targetQuantity, dueAt)
  }
  return (
    <form className="modal-form" onSubmit={submit}>
      <p>
        Defina uma meta acumulada. O avanço considera apenas peças confirmadas
        pela fábrica.
      </p>
      <label>
        Total de peças que devem estar prontas
        <input
          name="targetQuantity"
          type="number"
          min={minimumTarget}
          max={cut.total}
          step="1"
          defaultValue={Math.min(minimumTarget, cut.total)}
          required
        />
      </label>
      <label>
        Até quando?
        <input
          name="dueAt"
          type="datetime-local"
          min={minimumDue}
          defaultValue={defaultDue}
          required
        />
      </label>
      <div className="info-message">
        <Icon name="clock" size={18} />
        Meta para o corte #{cut.id}: {number(cut.total)} peças no total.
      </div>
      <div className="modal-actions">
        <button type="button" className="button secondary" onClick={onCancel}>
          Cancelar
        </button>
        <button
          className="button primary"
          disabled={busy || minimumTarget > cut.total}
        >
          <Icon name="check" size={17} />
          Salvar etapa
        </button>
      </div>
    </form>
  )
}
export function IssueForm({
  cutId,
  busy,
  onSubmit,
  onCancel,
}: {
  cutId: string
  busy: boolean
  onSubmit: (title: string, description: string) => void
  onCancel: () => void
}) {
  return (
    <form
      className="modal-form"
      onSubmit={(event) => {
        event.preventDefault()
        const form = new FormData(event.currentTarget)
        const title = String(form.get("title")).trim()
        const description = String(form.get("description")).trim()
        if (title && description) onSubmit(title, description)
      }}
    >
      <p>Descreva o que aconteceu para a fábrica e a banca acompanharem.</p>
      <label>
        Assunto
        <input
          name="title"
          required
          maxLength={100}
          placeholder="Ex.: Falta de material"
        />
      </label>
      <label>
        Detalhes
        <textarea
          name="description"
          required
          maxLength={500}
          rows={4}
          placeholder="Informe o problema e o que precisa ser resolvido."
        />
      </label>
      <div className="info-message">
        <Icon name="warning" size={18} />
        Ocorrência vinculada ao corte #{cutId}.
      </div>
      <div className="modal-actions">
        <button type="button" className="button secondary" onClick={onCancel}>
          Cancelar
        </button>
        <button className="button primary" disabled={busy}>
          Registrar problema
        </button>
      </div>
    </form>
  )
}
export function ReceiveForm({
  cuts,
  shipments,
  cutId,
  shipmentId,
  bankMode,
  busy,
  onSubmit,
  onCancel,
}: {
  cuts: Cut[]
  shipments: Shipment[]
  cutId?: string
  shipmentId?: string
  bankMode: boolean
  busy: boolean
  onSubmit: (
    id: string,
    quantity: number,
    shipmentId?: string,
    allowExcess?: boolean,
  ) => void
  onCancel: () => void
}) {
  const shipment = shipments.find((s) => s.id === shipmentId)
  const eligible = cuts.filter(cut => shipment ? cut.id === shipment.cutId : !cut.closedAt && (bankMode ? !!cut.bank : remainingOf(cut) > 0))
  const [selected, setSelected] = useState(cutId || shipment?.cutId || "")
  const [choosing, setChoosing] = useState(!cutId && !shipment)
  const pickerRef = useRef<HTMLButtonElement>(null)
  const [quantity, setQuantity] = useState(
    shipment ? String(shipment.quantity) : "",
  )
  const [confirmed, setConfirmed] = useState(false)
  const cut = eligible.find((c) => c.id === selected)
  const value = Number(quantity)
  const pendingQuantity = shipments
    .filter((s) => s.cutId === selected && s.status === "pending")
    .reduce((sum, s) => sum + s.quantity, 0)
  const projected =
    (cut?.received || 0) + value + (bankMode ? pendingQuantity + (cut?.discarded || 0) : 0)
  const excess = !!cut && value > 0 && projected > cut.total
  useEffect(() => {
    setConfirmed(false)
  }, [selected, value, cut?.received, cut?.total, pendingQuantity, cut?.discarded])
  return (
    <form
      className="modal-form"
      onSubmit={(e) => {
        e.preventDefault()
        if (
          cut &&
          Number.isInteger(value) &&
          value > 0 &&
          (!excess || confirmed)
        )
          onSubmit(selected, value, shipmentId, excess && confirmed)
      }}
    >
      <p>
        {bankMode
          ? "Informe as peças que você está enviando. A fábrica confirma quando receber."
          : shipment
            ? "Confira a quantidade enviada pela banca antes de confirmar."
            : "Registre peças recebidas, mesmo sem uma remessa da banca."}
      </p>
      <div className="receive-cut">
        {cut ? <><strong>Corte #{cut.id}</strong><CutAttributes cut={cut} /></> : <p className="muted">{eligible.length ? "Selecione o corte da remessa." : "Nenhum corte disponível para esta operação."}</p>}
        {!cutId && !shipment && eligible.length > 0 && (
          <button ref={pickerRef} type="button" className="button secondary small" aria-expanded={choosing} aria-controls={choosing ? "receive-cut-options" : undefined}
            disabled={busy}
            onClick={() => setChoosing(current => !current)}>{choosing ? "Fechar lista" : "Escolher corte"}</button>
        )}
        {choosing && eligible.length > 0 && <div id="receive-cut-options" className="receive-cut-options">
          {eligible.map(option => <button key={option.id} type="button" disabled={busy} aria-pressed={option.id === selected} onClick={() => {
            setSelected(option.id)
            setConfirmed(false)
            setChoosing(false)
            pickerRef.current?.focus()
          }}>
            <strong>Corte #{option.id}{!bankMode && option.bank ? ` · ${option.bank}` : ""}</strong>
            <CutAttributes cut={option} />
          </button>)}
        </div>}
      </div>
      {cut && (
        <div className="receive-summary">
          <div>
            <span>Banca</span>
            <strong>{cut.bank || "Sem banca"}</strong>
          </div>
          <div>
            <span>Já recebido / previsto</span>
            <strong>
              {number(cut.received)} / {number(cut.total)} peças
            </strong>
          </div>
        </div>
      )}
      {bankMode && cut && <div className="info-message"><Icon name="box" size={18} />Disponível para enviar: {number(Math.max(0, cut.total - cut.received - pendingQuantity - (cut.discarded || 0)))} peças. A confirmação efetiva a baixa. Remessas deletadas não devolvem peças ao saldo.</div>}
      <label>
        {bankMode ? "Quantidade enviada" : "Quantidade recebida"}
        <div className="quantity-input">
          <input
            type="number"
            min="1"
            max="1000000"
            step="1"
            required
            value={quantity}
            readOnly={!!shipment}
            onChange={(e) => {
              setQuantity(e.target.value)
              setConfirmed(false)
            }}
            placeholder="0"
          />
          <span>peças</span>
        </div>
        {shipment && (
          <small className="muted">
            Quantidade informada pela banca. Confirme apenas após conferir a
            entrega.
          </small>
        )}
      </label>
      {bankMode && pendingQuantity > 0 && (
        <div className="info-message">
          <Icon name="clock" size={18} />
          {number(pendingQuantity)} peças reservadas aguardando a fábrica. Não envie a mesma quantidade novamente.
        </div>
      )}
      {excess && (
        <div className="excess-warning">
          <div>
            <Icon name="warning" size={21} />
            <span>
              <strong>Quantidade acima do previsto</strong>
              <p>
                {bankMode
                  ? "Considerando as remessas pendentes, o total será"
                  : "O total recebido será"}{" "}
                {number(projected)} de {number(cut!.total)} peças:{" "}
                <b>{number(projected - cut!.total)} peça(s) excedente(s)</b>.
              </p>
            </span>
          </div>
          <label>
            <input
              type="checkbox"
              checked={confirmed}
              onChange={(e) => setConfirmed(e.target.checked)}
            />
            Conferi a quantidade e quero registrar o excedente.</label>
        </div>
      )}
      {!bankMode && !shipment && (
        <div className="info-message">
          <Icon name="check" size={18} />
          Esta baixa é direta. Não é necessário um pedido da banca.
        </div>
      )}
      <div className="modal-actions">
        <button type="button" className="button secondary" onClick={onCancel}>
          Cancelar
        </button>
        <button
          className="button primary"
          disabled={
            busy ||
            !cut ||
            !Number.isInteger(value) ||
            value <= 0 ||
            (excess && !confirmed)
          }
        >
          <Icon name={bankMode ? "send" : "check"} size={17} />
          {bankMode ? "Enviar remessa" : "Confirmar recebimento"}
        </button>
      </div>
    </form>
  )
}

export function LoginForm({
  onLogin,
  initialError,
}: {
  onLogin: (email: string, password: string) => Promise<void>
  initialError: string
}) {
  const [error, setError] = useState("")
  const [pending, setPending] = useState(false)
  return (
    <form
      className="modal-form !px-0 text-left"
      onSubmit={async (event) => {
        event.preventDefault()
        if (pending) return
        const form = new FormData(event.currentTarget)
        setPending(true)
        setError("")
        try {
          await onLogin(String(form.get("email")), String(form.get("password")))
        } catch (failure) {
          setError(
            failure instanceof Error
              ? failure.message
              : "Não foi possível entrar.",
          )
        } finally {
          setPending(false)
        }
      }}
    >
      <label>
        E-mail
        <input
          autoFocus
          name="email"
          type="email"
          required
          maxLength={254}
          autoComplete="username"
          placeholder="seu@email.com"
        />
      </label>
      <label>
        Senha
        <input
          name="password"
          type="password"
          required
          maxLength={128}
          autoComplete="current-password"
          placeholder="Sua senha de acesso"
        />
      </label>
      {(error || initialError) && (
        <div className="warning-message" role="alert">
          <Icon name="warning" size={18} />
          <span>{error || initialError}</span>
        </div>
      )}
      <button className="button primary" disabled={pending}>
        {pending ? "Entrando…" : "Entrar na minha conta"}
        <Icon name="arrow" size={18} />
      </button>
      <div className="info-message">
        <Icon name="help" size={18} />O acesso é fornecido pela fábrica. Se você
        ainda não tem uma conta, fale com o administrador.
      </div>
    </form>
  )
}

