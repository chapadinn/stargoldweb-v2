import type { Data } from "../api"
import { Icon } from "../components/icons"

type SettingsPageProps = {
  data: Pick<Data, "factoryName" | "lowWorkThreshold">
  busy: boolean
  onCreateAdmin: (account: { name: string; email: string; password: string }) => Promise<boolean>
  onSave: (factoryName: string, lowWorkThreshold: number) => void
}
export function SettingsPage({ data, busy, onSave, onCreateAdmin }: SettingsPageProps) {
  return (
    <>
    <section className="panel settings-panel">
      <div className="panel-heading">
        <div>
          <h2>Minha fábrica</h2>
          <p>Identificação do espaço de produção.</p>
        </div>
        <Icon name="factory" size={22} />
      </div>
      <form
        className="settings-form"
        onSubmit={(e) => {
          e.preventDefault()
          const form = new FormData(e.currentTarget)
          onSave(String(form.get("name")), Number(form.get("lowWorkThreshold")))
        }}
      >
        <label>
          Nome da fábrica
          <input
            name="name"
            required
            key={data.factoryName}
            defaultValue={data.factoryName}
            maxLength={80}
          />
        </label>
        <label>
          Avisar quando uma banca tiver até este saldo
          <input
            name="lowWorkThreshold"
            type="number"
            min="0"
            max="1000000"
            step="1"
            required
            key={data.lowWorkThreshold}
            defaultValue={data.lowWorkThreshold}
          />
          <span className="settings-help">
            Peças ainda não recebidas. O alerta aparece na visão geral.
          </span>
        </label>
        <label>
          Perfil de acesso
          <input value="Administrador da fábrica" disabled />
        </label>
        <div className="settings-info">
          <Icon name="warning" size={20} />
          <p>
            <strong>Dados compartilhados com segurança</strong>A fábrica
            gerencia a produção e cada banca acessa apenas seus próprios cortes.
            Alterações são salvas no servidor.
          </p>
        </div>
        <button className="button primary" disabled={busy}>
          Salvar alterações
        </button>
      </form>
    </section>
    <section className="panel settings-panel" style={{ marginTop: 20 }}>
      <div className="panel-heading">
        <div>
          <h2>Acessos de administrador</h2>
          <p>Crie um login individual com acesso completo à fábrica.</p>
        </div>
        <Icon name="users" size={22} />
      </div>
      <form
        className="settings-form"
        onSubmit={async (event) => {
          event.preventDefault()
          const form = event.currentTarget
          const values = new FormData(form)
          const created = await onCreateAdmin({
            name: String(values.get("adminName")),
            email: String(values.get("adminEmail")),
            password: String(values.get("adminPassword")),
          })
          if (created) form.reset()
        }}
      >
        <label>
          Nome do administrador
          <input name="adminName" autoComplete="off" maxLength={80} required />
        </label>
        <label>
          E-mail de acesso
          <input name="adminEmail" type="email" autoComplete="off" maxLength={254} required />
        </label>
        <label>
          Senha inicial
          <input name="adminPassword" type="password" autoComplete="new-password" minLength={12} maxLength={128} required />
          <span className="settings-help">Use pelo menos 12 caracteres.</span>
        </label>
        <button type="submit" className="button primary" disabled={busy}>
          Criar acesso de administrador
        </button>
      </form>
    </section>
    </>
  )
}
