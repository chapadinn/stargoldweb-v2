import { Icon } from "./icons"

type Shortcut = {
  keys: string
  description: string
}

const shortcuts: Shortcut[] = [
  { keys: "Ctrl + K", description: "Buscar" },
  { keys: "Ctrl + N", description: "Novo corte" },
  { keys: "Ctrl + D", description: "Alternar tema" },
  { keys: "Esc", description: "Fechar modal" },
  { keys: "1-6", description: "Navegar páginas" },
]

export function KeyboardShortcuts() {
  return (
    <div className="keyboard-shortcuts">
      <h3>Atalhos de teclado</h3>
      <ul>
        {shortcuts.map((shortcut) => (
          <li key={shortcut.keys}>
            <kbd>{shortcut.keys}</kbd>
            <span>{shortcut.description}</span>
          </li>
        ))}
      </ul>
    </div>
  )
}
