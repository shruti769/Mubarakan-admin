import DataList from '../components/list/DataList'
import { face } from '../data/images'
import useActions from '../hooks/useActions'
import useAdmin from '../hooks/useAdmin'
import useNavigation from '../hooks/useNavigation'
import { fmtNum } from '../lib/data/core'
import { exportWeddings, loadWeddings, setWeddingLocked } from '../lib/data/weddings'
import useLoad from '../lib/useLoad'

const thisMonth = () => {
  const d = new Date()
  return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0')
}

export default function Weddings() {
  const { open } = useNavigation()
  const { weddingAction } = useActions()
  const { ask, toast } = useAdmin()
  const { data, error, reload } = useLoad(loadWeddings, [])
  const rows = data || []

  const lockMany = (ids) =>
    ask({
      title: 'Lock ' + ids.length + (ids.length === 1 ? ' wedding?' : ' weddings?'),
      body: 'Nobody new can join, and no new photos, stories or chat messages go in. Everything already there stays.',
      label: 'Lock',
      then: async () => {
        let done = 0
        for (const id of ids) if (!(await setWeddingLocked(id, true)).error) done++
        toast(done + (done === 1 ? ' wedding is' : ' weddings are') + ' locked' + (done < ids.length ? '. ' + (ids.length - done) + ' could not be.' : ''))
        reload()
      },
    })

  const month = thisMonth()
  const invited = rows.reduce((a, r) => a + r.invited, 0)
  const withApp = rows.reduce((a, r) => a + r.withApp, 0)

  return (
    <DataList
      listKey="weddings"
      cfg={{
        sub: error ? 'Could not load weddings: ' + error : 'Every wedding created on Mubarakan.', noun: 'weddings', one: 'wedding', ph: 'Search by couple or wedding code',
        rows, search: (r) => r.name + r.code + r.venue,
        stats: data
          ? [
              ['Total weddings', fmtNum(rows.length), ''],
              ['Live now', fmtNum(rows.filter((r) => r.st[0] === 'Live').length), ''],
              ['Created this month', fmtNum(rows.filter((r) => String(r.raw.created_at).slice(0, 7) === month).length), ''],
              ['Guests who downloaded the app', invited ? ((withApp / invited) * 100).toFixed(1) + '%' : '—', ''],
            ]
          : [['Total weddings', '—', ''], ['Live now', '—', ''], ['Created this month', '—', ''], ['Guests who downloaded the app', '—', '']],
        cols: [
          { key: 'name', label: 'Wedding', type: 'person', w: '2fr', sort: (r) => r.name, value: (r) => [r.name, r.code, face(r.img, 96), 1] },
          { key: 'dates', label: 'Dates', type: 'text', w: '1.3fr', sort: (r) => r.starts, value: (r) => r.dates },
          { key: 'city', label: 'Place', type: 'text', w: '1.3fr', sort: (r) => r.city, value: (r) => [r.city, r.venueName] },
          { key: 'joined', label: 'Guests joined', type: 'num', w: '.9fr', sort: (r) => r.joined, value: (r) => (r.invited ? r.joined + ' of ' + r.invited : r.joined ? String(r.joined) : '—') },
          { key: 'photos', label: 'Photos', type: 'num', w: '.7fr', sort: (r) => r.photosN, value: (r) => r.photos },
          { key: 'st', label: 'Status', type: 'pill', w: '.8fr', sort: (r) => r.st[0], value: (r) => r.st },
        ],
        bulk: [
          { label: 'Export', run: (ids) => exportWeddings(rows.filter((r) => ids.includes(r.id))) },
          { label: 'Lock', run: lockMany, danger: 1 },
        ],
        menu: (r) => [
          { label: 'Open wedding', run: () => open('wedding', r.id) },
          { label: 'Remind guests who have not replied', run: () => weddingAction('remind', r) },
          r.locked ? { label: 'Unlock wedding', run: () => weddingAction('unlock', r, reload) } : { label: 'Lock wedding', run: () => weddingAction('lock', r, reload), danger: 1 },
          { label: 'Delete wedding', run: () => weddingAction('del', r, reload), danger: 1 },
        ],
        open: (r) => open('wedding', r.id),
      }}
    />
  )
}
