import type { Cut } from "../api"
import { colorClass } from "../utils"

export default function CutAttributes({ cut }: { cut: Cut }) {
  return (
    <span className="cut-attributes">
      <span><small>Modelo</small><b>{cut.model || "Não informado"}</b></span>
      <span><small>Cor</small><b><span aria-hidden="true" className={`color-swatch ${colorClass(cut.color || "")}`} />{cut.color || "Não informada"}</b></span>
      <span><small>Tamanho</small><b>{cut.size || "Não informado"}</b></span>
    </span>
  )
}
