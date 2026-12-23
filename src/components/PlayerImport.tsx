import { FileSpreadsheet } from 'lucide-react'
import { useMemo, useState } from 'react'
import { savePlayers, usePlayers } from '../lib/data'
import { planPlayers } from '../lib/playerSheet'
import { requireLogin, toast } from '../lib/session'
import { Button, buttonClass, cx, Sheet } from './ui'

const count = (n: number) => `${n} player${n === 1 ? '' : 's'}`

/** Adds and updates players from an .xlsx file, after showing what will happen. */
export function PlayerImport({ onDone }: { onDone: () => void }) {
  const { all } = usePlayers()
  const [rows, setRows] = useState<unknown[][] | null>(null)
  // Worked out again when the squad arrives from the server while the preview is open, so nobody is added twice.
  const plan = useMemo(() => rows && planPlayers(rows, all), [rows, all])
  const [busy, setBusy] = useState(false)
  const read = async (file: File) => {
    try {
      if (!/\.xlsx$/i.test(file.name)) throw new Error('Choose an Excel file that ends in .xlsx')
      const { readSheet } = await import('read-excel-file/browser')
      const found = await readSheet(file).catch(() => { throw new Error('This Excel file could not be read') })
      planPlayers(found, all) // throws when it is some other sheet
      setRows(found)
    } catch (e) { toast((e as Error).message, 'bad') }
  }
  const action = plan && [plan.add.length && `Add ${count(plan.add.length)}`, plan.update.length && `${plan.add.length ? 'update' : 'Update'} ${plan.add.length ? plan.update.length : count(plan.update.length)}`].filter(Boolean).join(', ')

  return (<>
    <label className={cx(buttonClass('dark'), 'w-full cursor-pointer focus-within:outline-3 focus-within:outline-offset-2 focus-within:outline-bright')}><FileSpreadsheet aria-hidden size={20} />Import Excel
      <input type="file" accept=".xlsx,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" className="sr-only" onChange={(e) => {
        const file = e.target.files?.[0]
        e.target.value = ''
        if (file) void read(file)
      }} />
    </label>
    {plan && <Sheet title="Players from Excel" onClose={() => setRows(null)}>
      <div className="space-y-4 text-left">
        {plan.problems.length > 0 && <section role="alert" className="cut border border-wicket p-3"><h3 className="font-bold">Left out, please fix in the file</h3><ul className="mt-1 list-disc space-y-1 pl-5 text-sm">{plan.problems.map((x) => <li key={x}>{x}</li>)}</ul></section>}
        {plan.add.length > 0 && <section><h3 className="title text-2xl text-gold">New</h3>
          <ul className="divide-y divide-line">{plan.add.map((p) => <li key={p.id} className="flex items-center gap-3 py-2"><span className="title num w-10 shrink-0 text-2xl text-gold">{p.jersey}</span><span className="min-w-0"><b className="block truncate">{p.name}</b><span className="block text-sm text-dim">{p.role} · Bats {p.batting.toLowerCase()} · {p.bowling}</span></span></li>)}</ul></section>}
        {plan.update.length > 0 && <section><h3 className="title text-2xl text-gold">Changed</h3>
          <ul className="divide-y divide-line">{plan.update.map(({ player, changes }) => <li key={player.id} className="py-2"><b>{player.name}</b>{changes.map((c) => <span key={c} className="block text-sm text-dim">{c}</span>)}</li>)}</ul></section>}
        {plan.same.length > 0 && <p className="text-sm text-dim">No change: {plan.same.join(', ')}</p>}
        {!action && !plan.problems.length && !plan.same.length && <p className="text-dim">There are no players in this file.</p>}
        {action
          ? <Button className="w-full" disabled={busy} onClick={async () => {
            if (!(await requireLogin())) return
            setBusy(true)
            try { await savePlayers([...plan.add, ...plan.update.map((x) => x.player)]); toast('Squad updated', 'good'); onDone() } catch { toast('The players could not be saved', 'bad') } finally { setBusy(false) }
          }}>{action}</Button>
          : <Button className="w-full" tone="ghost" onClick={() => setRows(null)}>Close</Button>}
      </div>
    </Sheet>}
  </>)
}
