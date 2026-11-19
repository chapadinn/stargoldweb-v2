import { useEffect, useState } from "react"

type InstallPromptEvent = Event & {
  prompt: () => Promise<void>
  userChoice: Promise<{ outcome: "accepted" | "dismissed"; platform: string }>
}

export function InstallApp() {
  const [installPrompt, setInstallPrompt] = useState<InstallPromptEvent | null>(null)
  const [showIosHelp, setShowIosHelp] = useState(false)
  const [installed, setInstalled] = useState(false)
  const [isIos, setIsIos] = useState(false)

  useEffect(() => {
    const standalone =
      window.matchMedia("(display-mode: standalone)").matches ||
      ("standalone" in window.navigator &&
        (window.navigator as Navigator & { standalone?: boolean }).standalone === true)
    setInstalled(standalone)

    const isAppleMobile =
      /iPhone|iPad|iPod/i.test(window.navigator.userAgent) ||
      (window.navigator.platform === "MacIntel" && window.navigator.maxTouchPoints > 1)
    setIsIos(isAppleMobile)

    const handleInstallAvailable = (event: Event) => {
      event.preventDefault()
      setInstallPrompt(event as InstallPromptEvent)
    }
    const handleInstalled = () => {
      setInstalled(true)
      setInstallPrompt(null)
    }

    window.addEventListener("beforeinstallprompt", handleInstallAvailable)
    window.addEventListener("appinstalled", handleInstalled)
    return () => {
      window.removeEventListener("beforeinstallprompt", handleInstallAvailable)
      window.removeEventListener("appinstalled", handleInstalled)
    }
  }, [])

  if (installed || (!isIos && !installPrompt)) return null

  async function install() {
    if (installPrompt) {
      await installPrompt.prompt()
      const choice = await installPrompt.userChoice
      if (choice.outcome === "accepted") setInstalled(true)
      setInstallPrompt(null)
      return
    }
    setShowIosHelp((open) => !open)
  }

  return (
    <div className="install-app">
      {showIosHelp && (
        <div className="install-app-help" role="status">
          <strong>Instale no iPhone</strong>
          <p>
            No Safari, toque em <span aria-label="Compartilhar">Compartilhar ↑</span> e depois em
            <b> Adicionar à Tela de Início</b>.
          </p>
          <button type="button" onClick={() => setShowIosHelp(false)}>
            Entendi
          </button>
        </div>
      )}
      <button className="install-app-button" type="button" onClick={install}>
        Adicionar app à tela inicial
      </button>
    </div>
  )
}
