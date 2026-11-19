import type { Cut } from "../api"
import { Icon } from "./icons"

type PrintLabelProps = {
  cut: Cut
  onClose: () => void
  onPrint: () => void
}

export function PrintLabel({ cut, onClose, onPrint }: PrintLabelProps) {
  const handlePrint = () => {
    const printWindow = window.open("", "_blank")
    if (!printWindow) return

    const labelContent = `
      <!DOCTYPE html>
      <html>
      <head>
        <title>Etiqueta #${cut.id}</title>
        <style>
          body {
            font-family: Arial, sans-serif;
            margin: 0;
            padding: 20px;
            display: flex;
            justify-content: center;
            align-items: center;
            min-height: 100vh;
          }
          .label {
            width: 100mm;
            height: 150mm;
            border: 2px solid #000;
            padding: 10mm;
            box-sizing: border-box;
            display: flex;
            flex-direction: column;
            gap: 8mm;
          }
          .header {
            text-align: center;
            border-bottom: 2px solid #000;
            padding-bottom: 5mm;
          }
          .header h1 {
            margin: 0;
            font-size: 18pt;
            font-weight: bold;
          }
          .field {
            display: flex;
            flex-direction: column;
            gap: 2mm;
          }
          .field label {
            font-size: 10pt;
            font-weight: bold;
            color: #666;
          }
          .field .value {
            font-size: 14pt;
            font-weight: bold;
          }
          .qr-placeholder {
            width: 50mm;
            height: 50mm;
            border: 2px dashed #ccc;
            display: flex;
            align-items: center;
            justify-content: center;
            margin: 5mm auto;
            font-size: 10pt;
            color: #999;
          }
          .footer {
            text-align: center;
            font-size: 9pt;
            color: #666;
            margin-top: auto;
          }
          @media print {
            body { padding: 0; }
            .label { border: none; }
          }
        </style>
      </head>
      <body>
        <div class="label">
          <div class="header">
            <h1>Stargold Cortes</h1>
          </div>
          <div class="field">
            <label>Corte #</label>
            <div class="value">${cut.id}</div>
          </div>
          <div class="field">
            <label>Modelo</label>
            <div class="value">${cut.model}</div>
          </div>
          <div class="field">
            <label>Cor</label>
            <div class="value">${cut.color}</div>
          </div>
          <div class="field">
            <label>Tamanhos</label>
            <div class="value">${cut.size}</div>
          </div>
          <div class="field">
            <label>Quantidade</label>
            <div class="value">${cut.total} peças</div>
          </div>
          <div class="field">
            <label>Banca</label>
            <div class="value">${cut.bank || "Sem banca"}</div>
          </div>
          <div class="field">
            <label>Entrega prevista</label>
            <div class="value">${new Date(cut.due).toLocaleDateString("pt-BR")}</div>
          </div>
          <div class="qr-placeholder">
            QR Code: #${cut.id}
          </div>
          <div class="footer">
            <p>Gerado em ${new Date().toLocaleString("pt-BR")}</p>
          </div>
        </div>
        <script>
          window.onload = function() {
            window.print();
            window.onafterprint = function() {
              window.close();
            };
          };
        </script>
      </body>
      </html>
    `

    printWindow.document.write(labelContent)
    printWindow.document.close()

    onPrint()
  }

  return (
    <div className="print-label-modal">
      <div className="print-label-preview">
        <div className="label-card">
          <div className="label-header">
            <Icon name="shirt" size={24} />
            <strong>Etiqueta #{cut.id}</strong>
          </div>
          <div className="label-details">
            <div className="label-field">
              <span>Modelo</span>
              <strong>{cut.model}</strong>
            </div>
            <div className="label-field">
              <span>Cor</span>
              <strong>{cut.color}</strong>
            </div>
            <div className="label-field">
              <span>Tamanhos</span>
              <strong>{cut.size}</strong>
            </div>
            <div className="label-field">
              <span>Quantidade</span>
              <strong>{cut.total} peças</strong>
            </div>
            <div className="label-field">
              <span>Banca</span>
              <strong>{cut.bank || "Sem banca"}</strong>
            </div>
            <div className="label-field">
              <span>Entrega</span>
              <strong>{new Date(cut.due).toLocaleDateString("pt-BR")}</strong>
            </div>
          </div>
          <div className="label-qr">
            <Icon name="grid" size={40} />
            <span>QR Code: #{cut.id}</span>
          </div>
        </div>
      </div>
      <div className="modal-actions">
        <button className="button secondary" onClick={onClose}>
          Cancelar
        </button>
        <button className="button primary" onClick={handlePrint}>
          <Icon name="download" size={17} />
          Imprimir etiqueta
        </button>
      </div>
    </div>
  )
}
