import DataList from '../components/list/DataList'
import { face } from '../data/images'
import { num } from '../data/selectors'
import useActions from '../hooks/useActions'
import useAdmin from '../hooks/useAdmin'
import useNavigation from '../hooks/useNavigation'
import { loadPayments } from '../lib/data/business'
import useLoad from '../lib/useLoad'

// Ad wallet top-ups and ad spend of businesses run from the app. Online payment is not connected:
// a top-up waits for payment until it is marked paid here.
export default function Payments() {
  const { toast } = useAdmin()
  const { open } = useNavigation()
  const { markPaid } = useActions()
  const { data, reload } = useLoad(loadPayments, [])
  const rows = data ? data.rows : []
  const notConnected = () => toast('Bills and refunds are not connected yet')

  return (
    <DataList
      listKey="payments"
      cfg={{
        sub: 'Ad wallet top-ups from businesses, and what their ads spent.', noun: 'payments', one: 'payment', ph: 'Search by business or invoice number',
        rows, search: (r) => r.biz + r.ref + r.item,
        stats: [
          ['Top-ups paid this month', data ? data.earned : '—', ''],
          ['Waiting to be paid', data ? data.waiting : '—', data ? data.waitingN + ' top-ups' : ''],
          ['Ad spend this month', data ? data.spent : '—', ''],
          ['Refunded', '—', ''],
        ],
        cols: [
          { key: 'ref', label: 'Invoice', type: 'code', w: '1fr', sort: (r) => r.ref, value: (r) => r.ref },
          { key: 'biz', label: 'Business', type: 'person', w: '1.6fr', sort: (r) => r.biz, value: (r) => [r.biz, r.item, face(r.img, 96)] },
          { key: 'amt', label: 'Amount', type: 'num', w: '1fr', sort: (r) => num(r.amt), value: (r) => r.amt },
          { key: 'date', label: 'Date', type: 'text', w: '1fr', sort: (r) => r.age, value: (r) => r.date },
          { key: 'st', label: 'Status', type: 'pill', w: '1.1fr', sort: (r) => r.st[0], value: (r) => r.st },
        ],
        bulk: [{ label: 'Download bills', off: 'Bills are not connected yet' }],
        menu: (r) => [
          { label: 'Open', run: () => open('payment', r.id) },
          ...(r.status === 'pending' ? [{ label: 'Mark as paid', run: () => markPaid(r, reload) }] : []),
          { label: 'Open the business', run: () => open('business', r.vendorId) },
          { label: 'Refund', run: notConnected, danger: 1 },
        ],
        open: (r) => open('payment', r.id),
      }}
    />
  )
}
