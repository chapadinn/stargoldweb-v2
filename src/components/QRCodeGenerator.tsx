import { Icon } from "./icons"

type QRCodeGeneratorProps = {
  cutId: string
  onClose: () => void
}

export function QRCodeGenerator({ cutId, onClose }: QRCodeGeneratorProps) {
  const generateQRUrl = () => {
    // Using a free QR code API
    const data = `https://stargold.app/cut/${cutId}`
    return `https://api.qrserver.com/v1/create-qr-code/?size=200x200&data=${encodeURIComponent(data)}`
  }

  const downloadQR = () => {
    const qrUrl = generateQRUrl()
    const link = document.createElement("a")
    link.href = qrUrl
    link.download = `qr-code-${cutId}.png`
    link.target = "_blank"
    document.body.appendChild(link)
    link.click()
    document.body.removeChild(link)
  }

  return (
    <div className="qr-code-modal">
      <div className="qr-code-content">
        <div className="qr-code-preview">
          <img
            src={generateQRUrl()}
            alt={`QR Code para corte ${cutId}`}
            className="qr-image"
          />
        </div>
        <div className="qr-code-info">
          <strong>QR Code #{cutId}</strong>
          <p>Escaneie para acessar os detalhes do corte</p>
        </div>
      </div>
      <div className="modal-actions">
        <button className="button secondary" onClick={onClose}>
          Fechar
        </button>
        <button className="button primary" onClick={downloadQR}>
          <Icon name="download" size={17} />
          Baixar QR Code
        </button>
      </div>
    </div>
  )
}
