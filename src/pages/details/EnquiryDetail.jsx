import { useParams } from 'react-router-dom'
import { BlockCard, KvBlock, TimelineBlock } from '../../components/detail/Blocks'
import DetailView from '../../components/detail/DetailView'
import { face } from '../../data/images'
import useAdmin from '../../hooks/useAdmin'
import useDetailTab from '../../hooks/useDetailTab'
import { answerPairs, closeEnquiries, loadEnquiry, resendEnquiry, setEnquiryProblem } from '../../lib/data/business'
import useLoad from '../../lib/useLoad'

const RESENT = { delivered: 'Sent to the business', reminded: 'The business was reminded to reply', no_business: 'This business is not on the app, so there is nobody to send it to' }

export default function EnquiryDetail() {
  const { id } = useParams()
  const { data, reload } = useLoad(() => loadEnquiry(id), [id])
  // Nothing to show while loading, or when no enquiry has this id.
  if (!data) return null
  return <Enquiry e={data} reload={reload} />
}

function Enquiry({ e, reload }) {
  const { toast, ask } = useAdmin()
  const resend = async () => {
    const { data, error } = await resendEnquiry(e.id)
    toast(error ? 'Could not send: ' + error.message : RESENT[data])
    reload()
  }
  const problem = async () => {
    const { error } = await setEnquiryProblem(e.id, !e.problem)
    toast(error ? 'Could not save: ' + error.message : e.problem ? 'No longer marked as a problem' : 'Marked as a problem')
    reload()
  }
  const close = () =>
    ask({
      title: 'Close this enquiry?', body: 'It stays in the list, marked closed. The customer and the business are not told.', label: 'Close',
      then: async () => {
        const { error } = await closeEnquiries([e.id])
        toast(error ? 'Could not close: ' + error.message : 'Enquiry closed')
        reload()
      },
    })
  const tabs = ['Details', 'What happened']
  const [tab, setTab] = useDetailTab('enquiry', e.id, tabs)
  const asked = answerPairs(e)

  return (
    <DetailView
      img={face(e.avatar, 160)}
      title={e.cust}
      code={e.ref}
      sub={'to ' + e.biz + ' . ' + e.date}
      status={e.st}
      stats={[['Business', e.biz], ['Category', e.cat], ['From ad', e.ad], ['Replied in', e.reply]]}
      actions={[
        { label: 'Send to business again', run: resend },
        { label: 'Call customer', run: () => { window.location.href = 'tel:' + e.phone.replace(/\s/g, '') }, primary: 1 },
      ]}
      more={[
        { label: e.problem ? 'No longer a problem' : 'Mark as a problem', run: problem, danger: e.problem ? 0 : 1 },
        ...(e.closed ? [] : [{ label: 'Close enquiry', run: close, danger: 1 }]),
      ]}
      tabs={tabs}
      tab={tab}
      onTab={setTab}
    >
      {tab === 'Details' && (
        <>
          <BlockCard title="Customer">
            {/* The app only sends an enquiry after the customer agrees to share their number. */}
            <KvBlock pairs={[['Name', e.cust], ['Phone', e.phone, 1], ['Prefers', e.prefers], ['Agreed to share their number', 'Yes, ' + e.date]]} />
          </BlockCard>
          <BlockCard title="What they asked">
            <KvBlock pairs={asked} />
          </BlockCard>
        </>
      )}
      {tab === 'What happened' && (
        <BlockCard>
          {/* Only the sending is dated; delivery, replies and closing carry no time. */}
          <TimelineBlock
            items={[
              [e.date, 'Customer sent the enquiry' + (e.ad !== '—' ? ' from the ' + e.ad.toLowerCase() + ' ad' : ''), '#1E5A4A'],
              ['', e.delivered ? 'It reached ' + e.biz + '’s leads inbox' : 'It did not reach a business on the app', e.delivered ? '#1E5A4A' : '#8A8590'],
              ['', 'Now: ' + e.st[0], e.st[1] === 'maroon' ? '#A6192E' : '#8A8590'],
            ]}
          />
        </BlockCard>
      )}
    </DetailView>
  )
}
