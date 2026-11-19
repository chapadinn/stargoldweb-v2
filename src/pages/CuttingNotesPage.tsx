import { useEffect, useRef, useState } from "react"
import { api } from "../api"
import { Icon } from "../components/icons"

type Note = { id: string; text: string; done: boolean }

export default function CuttingNotesPage() {
  const [notes, setNotes] = useState<Note[]>([])
  const [draft, setDraft] = useState("")
  const [editing, setEditing] = useState<string | null>(null)
  const [loading, setLoading] = useState(true)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState("")
  const [showDone, setShowDone] = useState(false)
  const locked = useRef(false)
  const input = useRef<HTMLTextAreaElement>(null)

  useEffect(() => {
    let current = true
    api<Note[]>("/cutting-notes")
      .then(data => { if (current) setNotes(data) })
      .catch(error => { if (current) setError(error.message) })
      .finally(() => { if (current) setLoading(false) })
    return () => { current = false }
  }, [])

  async function change(action: () => Promise<void>) {
    if (locked.current) return
    locked.current = true
    setBusy(true)
    setError("")
    try { await action() }
    catch (error) { setError(error instanceof Error ? error.message : "Não foi possível salvar a alteração.") }
    finally { locked.current = false; setBusy(false) }
  }

  return (
    <section className="panel cutting-notes">
      <div className="panel-heading"><h2>Anotações</h2></div>
      <form className="cutting-note-form" onSubmit={event => {
        event.preventDefault()
        const text = draft.trim()
        if (!text) return
        void change(async () => {
          const note = await api<Note>(editing ? `/cutting-notes/${editing}` : "/cutting-notes", editing ? "PATCH" : "POST", { text })
          setNotes(current => editing ? current.map(item => item.id === note.id ? note : item) : [note, ...current])
          setDraft("")
          setEditing(null)
        })
      }}>
        <label htmlFor="cutting-note">{editing ? "Editar anotação" : "Nova anotação"}</label>
        <textarea id="cutting-note" ref={input} rows={3} maxLength={1000} required disabled={busy || loading}
          value={draft} onChange={event => setDraft(event.target.value)} placeholder="Ex.: Moletom preto, tamanhos M e G, para sexta-feira." />
        <div className="cutting-note-actions">
          {editing && <button type="button" className="button secondary small" disabled={busy} onClick={() => { setEditing(null); setDraft("") }}>Cancelar edição</button>}
          <button className="button primary small" disabled={busy || loading || !draft.trim()}><Icon name={editing ? "check" : "plus"} size={16} />{editing ? "Salvar edição" : "Adicionar anotação"}</button>
        </div>
      </form>
      {error && <p className="warning-message" role="alert">{error}</p>}
      {loading && <p role="status">Carregando anotações…</p>}
      <label className="cutting-notes-toggle"><input type="checkbox" checked={showDone} onChange={event => setShowDone(event.target.checked)} /> Mostrar concluídas ({notes.filter(note => note.done).length})</label>
      {!loading && !notes.some(note => showDone || !note.done) && <p className="muted">Nenhuma anotação nesta lista.</p>}
      <ul className="cutting-note-list">
        {notes.filter(note => showDone || !note.done).map(note => <li key={note.id}>
          <p>{note.text}</p>
          {note.done && <span className="status complete">Concluída</span>}
          <div className="cutting-note-actions">
            <button type="button" className="button secondary small" disabled={busy || !!editing} onClick={() => void change(async () => {
              const updated = await api<Note>(`/cutting-notes/${note.id}`, "PATCH", { done: !note.done })
              setNotes(current => current.map(item => item.id === note.id ? updated : item))
            })}>{note.done ? "Reabrir" : "Concluir"}</button>
            <button type="button" className="text-button" disabled={busy || !!editing} onClick={() => {
              setEditing(note.id); setDraft(note.text); input.current?.focus()
            }}>Editar</button>
            <button type="button" className="text-button" disabled={busy || !!editing} onClick={() => {
              if (!window.confirm("Excluir esta anotação?")) return
              void change(async () => {
                await api(`/cutting-notes/${note.id}`, "DELETE")
                setNotes(current => current.filter(item => item.id !== note.id))
              })
            }}>Excluir</button>
          </div>
        </li>)}
      </ul>
    </section>
  )
}
