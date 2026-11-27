import { useState } from 'react'
import { ROLES } from '../../data/constants'
import useAdmin from '../../hooks/useAdmin'
import { fmtDate } from '../../lib/data/core'
import { loadTeam, removeMember, setMember } from '../../lib/data/settings'
import useLoad from '../../lib/useLoad'
import Button from './Button'
import Card from './Card'

const field = { height: 34, border: '1px solid #E4E0DA', borderRadius: 8, padding: '0 10px', fontSize: 13.5, background: '#fff' }

// Settings › Team and roles: who can use this admin. Everyone sees the team; an Owner adds people
// by the email of their Mubarakan account, changes roles and removes them.
export default function TeamCard() {
  const { auth, toast, ask } = useAdmin()
  const owner = auth.me && auth.me.role === 'Owner'
  const { data, error, reload } = useLoad(loadTeam, [])
  const [form, setForm] = useState({ email: '', name: '', role: 'Support' })
  const [busy, setBusy] = useState(false)

  const add = async () => {
    if (busy || !form.email.trim()) return
    setBusy(true)
    const { error: err } = await setMember(form.email, form.role, form.name)
    setBusy(false)
    if (err) return toast(err.message)
    toast((form.name.trim() || form.email.trim()) + ' can now use the admin as ' + form.role)
    setForm({ email: '', name: '', role: 'Support' })
    reload()
  }
  const changeRole = async (m, role) => {
    const { error: err } = await setMember(m.email, role, m.name)
    if (err) return toast(err.message)
    toast(m.name + ' is now ' + role)
    reload()
  }
  const remove = (m) =>
    ask({
      title: 'Remove ' + m.name + ' from the team?', body: 'They can no longer open this admin. Their Mubarakan account stays as it is.', label: 'Remove',
      then: async () => {
        const { error: err } = await removeMember(m.user_id)
        if (err) return toast(err.message)
        toast(m.name + ' was removed from the team')
        reload()
      },
    })

  return (
    <Card style={{ overflow: 'hidden' }}>
      <div style={{ padding: '13px 18px', borderBottom: '1px solid #EFEAE2' }}>
        <div style={{ fontSize: 14.5, fontWeight: 600 }}>Team</div>
        <div style={{ fontSize: 12.5, color: '#8A8590' }}>{owner ? 'People who can use this admin. Add them by the email of their Mubarakan account.' : 'People who can use this admin. Only an Owner can change the team.'}</div>
      </div>
      {error && <div style={{ padding: '16px 18px', fontSize: 13, color: '#8A8590' }}>{'Could not load the team: ' + error}</div>}
      {(data || []).map((m) => {
        const me = auth.me && m.user_id === auth.me.id
        return (
          <div key={m.user_id} style={{ display: 'flex', alignItems: 'center', gap: 14, padding: '11px 18px', borderBottom: '1px solid #F4F0E9' }}>
            <div style={{ flex: 1, minWidth: 0 }}>
              <div style={{ fontSize: 13.5, fontWeight: 500 }}>{m.name + (me ? ' (you)' : '')}</div>
              <div style={{ fontSize: 12.5, color: '#8A8590' }}>{m.email + ' . added ' + fmtDate(m.added_at) + (m.last_sign_in_at ? ' . last signed in ' + fmtDate(m.last_sign_in_at) : '')}</div>
            </div>
            {owner && !me ? (
              <>
                <select value={m.role} onChange={(e) => changeRole(m, e.target.value)} style={field}>
                  {Object.keys(ROLES).map((r) => <option key={r} value={r}>{r}</option>)}
                </select>
                <span onClick={() => remove(m)} style={{ fontSize: 13, color: '#A6192E', cursor: 'pointer' }}>Remove</span>
              </>
            ) : (
              <span style={{ fontSize: 13, color: '#3d3a4a', background: '#F7F4EF', borderRadius: 6, padding: '3px 9px' }}>{m.role}</span>
            )}
          </div>
        )
      })}
      {owner && (
        <div style={{ display: 'flex', gap: 8, padding: '12px 18px', flexWrap: 'wrap', alignItems: 'center', background: '#FCFBF8' }}>
          <input value={form.email} onChange={(e) => setForm({ ...form, email: e.target.value })} placeholder="Their account email" style={{ ...field, flex: '2 1 200px' }} />
          <input value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} placeholder="Name (optional)" style={{ ...field, flex: '1 1 140px' }} />
          <select value={form.role} onChange={(e) => setForm({ ...form, role: e.target.value })} style={field}>
            {Object.keys(ROLES).map((r) => <option key={r} value={r}>{r}</option>)}
          </select>
          <Button primary onClick={add} style={{ opacity: form.email.trim() ? 1 : 0.5 }}>{busy ? 'Adding…' : 'Add to team'}</Button>
        </div>
      )}
    </Card>
  )
}
