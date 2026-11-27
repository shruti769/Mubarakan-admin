import { useState } from 'react'
import useAdmin from '../../hooks/useAdmin'
import { fmtDate } from '../../lib/data/core'
import { loadPayTo, PAY_TO_FIELDS, savePayTo } from '../../lib/data/settings'
import useLoad from '../../lib/useLoad'
import Button from './Button'
import Card from './Card'

const field = { height: 36, border: '1px solid #E4E0DA', borderRadius: 8, padding: '0 10px', fontSize: 13.5 }

// Settings › Payment details: where businesses send money for a wallet top-up. The app reads it
// each time its top-up screen opens, so saving here is enough; no app update is needed.
export default function PayToForm() {
  const { toast } = useAdmin()
  const { data, error, reload } = useLoad(loadPayTo, [])
  const [edit, setEdit] = useState(null)
  const [busy, setBusy] = useState(false)
  if (error) return <Card style={{ padding: 18, fontSize: 13, color: '#8A8590' }}>{'Could not load payment details: ' + error}</Card>
  if (!data) return null
  const v = edit || data.value

  const set = (method, k, x) => setEdit({ ...v, [method]: { ...v[method], [k]: x } })
  const save = async () => {
    if (busy || !edit) return
    setBusy(true)
    const { error: err } = await savePayTo(edit)
    setBusy(false)
    if (err) return toast('Could not save: ' + err.message)
    toast('Saved. Businesses see the new details next time they top up.')
    setEdit(null)
    reload()
  }

  return (
    <>
      {PAY_TO_FIELDS.map(([method, fields]) => (
        <Card key={method} style={{ overflow: 'hidden' }}>
          <div style={{ padding: '13px 18px', borderBottom: '1px solid #EFEAE2' }}>
            <div style={{ fontSize: 14.5, fontWeight: 600 }}>{method}</div>
            <div style={{ fontSize: 12.5, color: '#8A8590' }}>Leave it empty to hide {method} from businesses; they are asked to write to finance instead.</div>
          </div>
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(220px, 1fr))', gap: 12, padding: '14px 18px' }}>
            {fields.map(([k, label, ph]) => (
              <label key={k} style={{ display: 'flex', flexDirection: 'column', gap: 5, fontSize: 12.5, color: '#6F6A78' }}>
                {label}
                <input value={v[method][k]} placeholder={ph} onChange={(e) => set(method, k, e.target.value)} style={field} />
              </label>
            ))}
          </div>
        </Card>
      ))}
      <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
        <Button primary onClick={save} style={{ opacity: edit ? 1 : 0.5 }}>{busy ? 'Saving…' : 'Save payment details'}</Button>
        {edit && <Button onClick={() => setEdit(null)}>Discard changes</Button>}
        <span style={{ fontSize: 12.5, color: '#8A8590' }}>{data.updatedAt ? 'Last changed ' + fmtDate(data.updatedAt) : ''}</span>
      </div>
    </>
  )
}
