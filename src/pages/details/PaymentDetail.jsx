import { useParams } from 'react-router-dom'
import { BlockCard, KvBlock } from '../../components/detail/Blocks'
import DetailView from '../../components/detail/DetailView'
import { face } from '../../data/images'
import useActions from '../../hooks/useActions'
import useAdmin from '../../hooks/useAdmin'
import useNavigation from '../../hooks/useNavigation'
import { loadPayment } from '../../lib/data/business'
import useLoad from '../../lib/useLoad'

export default function PaymentDetail() {
  const { id } = useParams()
  const { data, reload } = useLoad(() => loadPayment(id), [id])
  if (!data) return null
  return <Payment p={data} after={reload} />
}

function Payment({ p, after }) {
  const { toast } = useAdmin()
  const { open } = useNavigation()
  const { markPaid } = useActions()

  return (
    <DetailView
      img={face(p.img, 160)}
      title={p.biz}
      code={p.ref}
      sub={p.item}
      status={p.st}
      stats={[['Amount', p.amt], ['Date', p.date], ['Paid by', p.method], ['Invoice', p.ref]]}
      actions={[
        { label: 'Open the business', run: () => open('business', p.vendorId) },
        ...(p.status === 'pending' ? [{ label: 'Mark as paid', run: () => markPaid(p, after), primary: 1 }] : []),
      ]}
      more={[{ label: 'Refund', run: () => toast('Refunds are not connected yet'), danger: 1 }]}
      tabs={['Details']}
      tab="Details"
      onTab={() => {}}
    >
      <BlockCard title={p.amount < 0 ? 'Ad spend' : 'Wallet top-up'}>
        <KvBlock pairs={[['Invoice', p.ref, 1], ['Business', p.biz], ['For', p.item], ['Amount', p.amt], ['Date', p.date], ['Status', p.st[0]]]} />
      </BlockCard>
    </DetailView>
  )
}
