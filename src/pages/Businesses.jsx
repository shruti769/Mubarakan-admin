import DataList from '../components/list/DataList'
import { EMPTY_BUSINESS } from '../data/constants'
import { face } from '../data/images'
import { num } from '../data/selectors'
import useActions from '../hooks/useActions'
import useAdmin from '../hooks/useAdmin'
import useNavigation from '../hooks/useNavigation'
import { loadBusinesses, reviewBusiness, suspendBusinesses } from '../lib/data/business'
import { downloadCsv } from '../lib/data/csv'
import useLoad from '../lib/useLoad'

export default function Businesses() {
  const { setState, toast } = useAdmin() 
  const { open } = useNavigation()                                  
  const { businessAction } = useActions()
  const { data, reload } = useLoad(loadBusinesses, [])
  const rows = data ? data.rows : []                       
  const suspendMany = async (ids) => {
    const { error } = await suspendBusinesses(rows.filter((r) => ids.includes(r.id)))
    if (error) return toast('Could not save: ' + error.message)
    toast(ids.length + (ids.length === 1 ? ' business suspended' : ' businesses suspended'))
    reload()
  }
  // Approves the selected businesses that are waiting for approval; others are left as they are.
  const approveMany = async (ids) => {
    const waiting = rows.filter((r) => ids.includes(r.id) && r.waiting)
    if (!waiting.length) return toast('None of these are waiting for approval')
    for (const r of waiting) {
      const { error } = await reviewBusiness(r.id, true)
      if (error) return toast('Could not save: ' + error.message)
    }
    toast(waiting.length + (waiting.length === 1 ? ' business approved' : ' businesses approved'))
    reload()
  }

  return (
    <DataList
      listKey="businesses"
      cfg={{
        sub: 'Wedding businesses that take enquiries through Mubarakan.', noun: 'businesses', one: 'business', ph: 'Search businesses',
        rows, search: (r) => r.name + r.cat + r.city,
        btns: [{ label: 'Add business', run: () => setState({ bzForm: { f: EMPTY_BUSINESS, tried: false, after: reload } }), primary: 1 }],
        // Reply times are not in the backend.
        stats: [['Total businesses', data ? String(data.total) : '—', ''], ['Verified', data ? String(data.verified) : '—', ''], ['Waiting for approval', data ? String(data.waiting) : '—', ''], ['Usually reply within', '—', '']],
        cols: [
          { key: 'name', label: 'Business', type: 'person', w: '2fr', sort: (r) => r.name, value: (r) => [r.name, r.cat, face(r.img, 96)] },
          { key: 'city', label: 'City', type: 'text', w: '.9fr', sort: (r) => r.city, value: (r) => r.city },
          { key: 'rating', label: 'Rating', type: 'num', w: '.6fr', sort: (r) => num(r.rating), value: (r) => r.rating },
          { key: 'leads', label: 'Enquiries', type: 'num', w: '.8fr', sort: (r) => num(r.leads), value: (r) => r.leads },
          { key: 'plan', label: 'Account', type: 'text', w: '.8fr', sort: (r) => r.plan, value: (r) => r.plan },
          { key: 'st', label: 'Status', type: 'pill', w: '1.1fr', sort: (r) => r.st[0], value: (r) => r.st },
        ],
        bulk: [
          { label: 'Approve', run: approveMany },
          {
            label: 'Export',
            run: (ids) =>
              downloadCsv('businesses', ['Business', 'Category', 'City', 'Rating', 'Enquiries', 'Account', 'Status'],
                rows.filter((r) => ids.includes(r.id)).map((r) => [r.name, r.cat, r.city, r.rating, r.leads, r.plan, r.st[0]])),
          },
          { label: 'Suspend', run: suspendMany, danger: 1 },
        ],
        menu: (r) => [
          { label: 'Open', run: () => open('business', r.id) },
          { label: 'Create an ad', run: () => businessAction('ad', r, reload) },
          ...(r.waiting ? [{ label: 'Approve', run: () => businessAction('approve', r, reload) }, { label: 'Send back', run: () => businessAction('reject', r, reload) }] : []),
          r.active ? { label: 'Suspend', run: () => businessAction('suspend', r, reload), danger: 1 } : { label: 'Turn back on', run: () => businessAction('suspend', r, reload) },
        ],
        open: (r) => open('business', r.id),
      }}
    />
  )
}
