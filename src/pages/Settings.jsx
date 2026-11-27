import Card from '../components/common/Card'
import PayToForm from '../components/common/PayToForm'
import { ROLES } from '../data/constants'
import useAdmin from '../hooks/useAdmin'
import { advanceDataRequest, loadEventFunctions, loadFeedback, loadPrivacyRequests, loadStorage } from '../lib/data/settings'
import useLoad from '../lib/useLoad'

const TABS = [['team', 'Team and roles'], ['events', 'Wedding events'], ['app', 'Photos and storage'], ['privacy', 'Privacy and data'], ['pay', 'Payment details'], ['feedback', 'Feedback']]

// A settings row shows a value chip. `run` makes the chip a button.
const row = (t, s, v, extra) => ({ t, s, v, ...extra })

// Not in the backend: the list of admins (only the signed in admin is known) and policy versions.
function blocksFor(tab, me, requests, runRequest, feedback, fns, storage) {
  if (tab === 'team') {
    return [
      { title: 'Team', sub: 'People who can use this admin', rows: me ? [row(me.name, me.role + ' . ' + me.email, 'Active now')] : [] },
      { title: 'Roles', sub: 'What each role can see', rows: Object.keys(ROLES).map((k) => row(k, ROLES[k].desc, ROLES[k].pages.split(' ').length + ' sections')) },
    ]
  }
  if (tab === 'events') {
    // Couples pick from the app's list or type their own, so this is what they actually chose.
    return [
      {
        title: 'Wedding events', sub: 'The functions couples added to their weddings, most used first',
        rows: (fns.data || []).map((f) => row(f.name, f.weddings === 1 ? 'In 1 wedding' : 'In ' + f.weddings + ' weddings', String(f.weddings), { key: f.name })),
        empty: fns.error ? 'Could not load: ' + fns.error : 'No weddings have functions yet.',
      },
    ]
  }
  if (tab === 'app') {
    const used = (storage.data || []).reduce((n, b) => n + b.bytes, 0)
    return [
      {
        title: 'Photos', sub: 'How photos are stored',
        rows: [
          row('Stories disappear after', 'For everyone except the person who posted', '24 hours'),
          row('Largest file people can upload', 'Photos and videos; profile pictures and covers up to 10 MB', '50 MB'),
        ],
      },
      {
        title: 'Storage used', sub: storage.data ? 'Everything people have uploaded: ' + (used >= 1073741824 ? (used / 1073741824).toFixed(1) + ' GB' : Math.round(used / 1048576) + ' MB') : 'Files people uploaded',
        rows: (storage.data || []).map((b) => row(b.name, b.files === 1 ? '1 file' : b.files.toLocaleString() + ' files', b.size, { key: b.id })),
        empty: storage.error ? 'Could not load: ' + storage.error : 'Nothing uploaded yet.',
      },
    ]
  }
  if (tab === 'feedback') {
    const list = feedback.data || []
    const avg = list.length ? (list.reduce((n, f) => n + f.rating, 0) / list.length).toFixed(1) : null
    return [
      {
        title: 'Feedback', sub: avg ? list.length + (list.length === 1 ? ' rating' : ' ratings') + ' . average ' + avg + ' out of 5' : 'What people send from Rate Mubarakan in the app',
        rows: list.map((f) => row(f.name, f.what, '★'.repeat(f.rating) + '☆'.repeat(5 - f.rating), { key: f.id })),
        empty: feedback.error ? 'Could not load feedback: ' + feedback.error : 'No feedback yet.',
      },
    ]
  }
  return [
    {
      title: 'Data requests', sub: 'People who asked us to delete or send them their data',
      rows: (requests || []).map((r) => row(r.name, r.what, r.chip, { key: r.id, run: r.next ? () => runRequest(r) : null })),
    },
    { title: 'Policies', sub: 'What people agree to when they join', rows: [row('Terms of use', 'Last changed —', '—'), row('Privacy policy', 'Last changed —', '—')] },
  ]
}

export default function Settings() {
  const { state, setState, toast, ask, auth } = useAdmin()
  const tab = state.setTab || 'team'
  const { data: requests, reload } = useLoad(loadPrivacyRequests, [])
  const feedback = useLoad(loadFeedback, [])
  const fns = useLoad(loadEventFunctions, [])
  const storage = useLoad(loadStorage, [])


  // A data request moves from To do, to Ready (export prepared), to Done (link sent).
  const runRequest = (r) =>
    ask({
      title: r.next === 'ready' ? 'Mark ' + r.name + '’s data as ready?' : 'Mark ' + r.name + '’s data as sent?',
      body: r.next === 'ready' ? 'Do this once their copy of the data is prepared.' : 'Do this once the link to their data has been emailed to them.',
      label: r.next === 'ready' ? 'Mark as ready' : 'Mark as sent',
      then: async () => {
        const { error } = await advanceDataRequest(r)
        if (error) return toast('Could not save: ' + error.message)
        toast(r.name + (r.next === 'ready' ? '’s data is marked as ready' : '’s data is marked as sent'))
        reload()
      },
    })

  return (
    <div style={{ display: 'grid', gridTemplateColumns: '220px minmax(0,1fr)', gap: 16, alignItems: 'start' }}>
      <Card style={{ padding: 6 }}>
        {TABS.map(([key, t]) => {
          const on = key === tab
          return (
            <div key={key} onClick={() => setState({ setTab: key })} style={{ padding: '9px 12px', borderRadius: 7, fontSize: 13.5, fontWeight: on ? 600 : 400, cursor: 'pointer', background: on ? '#F7F1E7' : 'transparent', color: on ? '#A6192E' : '#3d3a4a' }}>
              {t}
            </div>
          )
        })}
      </Card>
      <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
        {tab === 'pay' && <PayToForm />}
        {tab !== 'pay' && blocksFor(tab, auth.me, requests, runRequest, feedback, fns, storage).map((b) => (
          <Card key={b.title} style={{ overflow: 'hidden' }}>
            <div style={{ padding: '13px 18px', borderBottom: '1px solid #EFEAE2' }}>
              <div style={{ fontSize: 14.5, fontWeight: 600 }}>{b.title}</div>
              <div style={{ fontSize: 12.5, color: '#8A8590' }}>{b.sub}</div>
            </div>
            {b.rows.map((r) => (
              <div key={r.key || r.t} style={{ display: 'flex', alignItems: 'center', gap: 14, padding: '11px 18px', borderBottom: '1px solid #F4F0E9' }}>
                <div style={{ flex: 1, minWidth: 0 }}>
                  <div style={{ fontSize: 13.5, fontWeight: 500 }}>{r.t}</div>
                  <div style={{ fontSize: 12.5, color: '#8A8590' }}>{r.s}</div>
                </div>
                <span onClick={r.run || undefined} style={{ fontSize: 13, color: '#3d3a4a', background: '#F7F4EF', borderRadius: 6, padding: '3px 9px', cursor: r.run ? 'pointer' : 'default' }}>{r.v}</span>
              </div>
            ))}
            {!b.rows.length && <div style={{ padding: '22px 18px', fontSize: 13, color: '#8A8590' }}>{b.empty || 'Nothing here yet.'}</div>}
          </Card>
        ))}
      </div>
    </div>
  )
}
