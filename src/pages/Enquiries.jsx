import DataList from '../components/list/DataList'
import useAdmin from '../hooks/useAdmin'
import useNavigation from '../hooks/useNavigation'
import { closeEnquiries, loadEnquiries, resendEnquiry, setEnquiryProblem } from '../lib/data/business'
import { downloadCsv } from '../lib/data/csv'
import useLoad from '../lib/useLoad'

const RESENT = { delivered: 'Sent to the business', reminded: 'The business was reminded to reply', no_business: 'This business is not on the app, so there is nobody to send it to' }

export default function Enquiries() {
  const { toast, ask } = useAdmin()
  const { open } = useNavigation()
  const { data, reload } = useLoad(loadEnquiries, [])
  const rows = data ? data.rows : []

  const resend = async (ids) => {
    const out = {}
    for (const id of ids) {
      const { data: r, error } = await resendEnquiry(id)
      const k = error ? 'error' : r
      out[k] = (out[k] || 0) + 1
    }
    toast(ids.length === 1 ? (out.error ? 'Could not send it' : RESENT[Object.keys(out)[0]]) : Object.entries(out).map(([k, n]) => n + ' ' + (k === 'error' ? 'failed' : k.replace('_', ' '))).join(', '))
    reload()
  }

  const close = (ids) =>
    ask({
      title: 'Close ' + ids.length + (ids.length === 1 ? ' enquiry?' : ' enquiries?'), body: 'They stay in the list, marked closed. The customer and the business are not told.', label: 'Close',
      then: async () => {
        const { error } = await closeEnquiries(ids)
        toast(error ? 'Could not close: ' + error.message : ids.length === 1 ? 'Enquiry closed' : ids.length + ' enquiries closed')
        reload()
      },
    })

  const problem = async (r) => {
    const { error } = await setEnquiryProblem(r.id, !r.problem)
    toast(error ? 'Could not save: ' + error.message : r.problem ? 'No longer marked as a problem' : 'Marked as a problem')
    reload()
  }

  const exportMany = (ids) =>
    downloadCsv(
      'enquiries',
      ['Reference', 'Customer', 'Phone', 'Prefers', 'Business', 'Category', 'From ad', 'Date', 'Status'],
      rows.filter((r) => ids.includes(r.id)).map((r) => [r.ref, r.cust, r.phone, r.prefers, r.biz, r.cat, r.ad, r.date, r.st[0]]),
    )

  return (
    <DataList
      listKey="enquiries"
      cfg={{
        sub: 'Customers who contacted a business through an ad.', noun: 'enquiries', one: 'enquiry', ph: 'Search by customer, business or reference',
        rows, search: (r) => r.cust + r.biz + r.ref,
        // How fast businesses reply is not recorded: their replies carry no time.
        stats: [
          ['This week', data ? String(data.week) : '—', ''],
          ['Not replied yet', data ? String(data.waiting) : '—', ''],
          ['Usually replied within', '—', ''],
          ['Reached the business', data && data.reached !== null ? data.reached + '%' : '—', ''],
        ],
        cols: [
          { key: 'ref', label: 'Reference', type: 'code', w: '1fr', sort: (r) => r.ref, value: (r) => r.ref },
          { key: 'cust', label: 'Customer', type: 'text', w: '1.3fr', sort: (r) => r.cust, value: (r) => [r.cust, r.phone] },
          { key: 'biz', label: 'Business', type: 'text', w: '1.4fr', sort: (r) => r.biz, value: (r) => [r.biz, r.cat] },
          { key: 'date', label: 'Date', type: 'text', w: '1.1fr', sort: (r) => r.age, value: (r) => r.date },
          { key: 'reply', label: 'Replied in', type: 'num', w: '.7fr', sort: (r) => r.reply, value: (r) => r.reply },
          { key: 'st', label: 'Status', type: 'pill', w: '.9fr', sort: (r) => r.st[0], value: (r) => r.st },
        ],
        bulk: [
          { label: 'Send to business again', run: resend },
          { label: 'Export', run: exportMany },
          { label: 'Close', run: close, danger: 1 },
        ],
        menu: (r) => [
          { label: 'Open', run: () => open('enquiry', r.id) },
          { label: 'Send to business again', run: () => resend([r.id]) },
          { label: r.problem ? 'No longer a problem' : 'Mark as a problem', run: () => problem(r), danger: r.problem ? 0 : 1 },
          ...(r.closed ? [] : [{ label: 'Close', run: () => close([r.id]), danger: 1 }]),
        ],
        open: (r) => open('enquiry', r.id),
      }}
    />
  )
}
