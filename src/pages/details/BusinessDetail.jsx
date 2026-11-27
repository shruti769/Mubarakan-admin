import { useParams } from 'react-router-dom'
import { BlockCard, KvBlock, PhotosBlock, TableBlock } from '../../components/detail/Blocks'
import DetailView from '../../components/detail/DetailView'
import { face, img } from '../../data/images'
import useActions from '../../hooks/useActions'
import useDetailTab from '../../hooks/useDetailTab'
import useNavigation from '../../hooks/useNavigation'
import { loadBusiness } from '../../lib/data/business'
import useLoad from '../../lib/useLoad'

const MONO = "'JetBrains Mono',monospace"

function OpenButton({ href }) {
  const base = { display: 'inline-flex', alignItems: 'center', gap: 6, padding: '6px 12px', borderRadius: 8, border: '1px solid #E3B9BF', background: '#fff', color: '#A6192E', fontSize: 12.5, fontWeight: 600, textDecoration: 'none', transition: 'background .15s, border-color .15s' }
  return (
    <div style={{ display: 'flex', justifyContent: 'flex-end' }}>
      <a
        href={href}
        target="_blank"
        rel="noopener noreferrer"
        style={base}
        onMouseEnter={(e) => Object.assign(e.currentTarget.style, { background: '#FBEFF1', borderColor: '#A6192E' })}
        onMouseLeave={(e) => Object.assign(e.currentTarget.style, { background: '#fff', borderColor: '#E3B9BF' })}
      >
        Open
        <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round">
          <path d="M14 4h6v6" />
          <path d="M20 4 10 14" />
          <path d="M19 14v5a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1V6a1 1 0 0 1 1-1h5" />
        </svg>
      </a>
    </div>
  )
}

export default function BusinessDetail() {
  const { id } = useParams()
  const { data, reload } = useLoad(() => loadBusiness(id), [id])
  // Nothing to show while loading, or when no business has this id.
  if (!data) return null
  return <Business {...data} after={reload} />
}

function Business({ b, ads, enquiries, app, after }) {
  const { open } = useNavigation()
  const { businessAction, campaignAction, markPaid } = useActions()
  const tabs = app ? ['Overview', 'Ads', 'Enquiries', 'Bookings', 'Payments'] : ['Overview', 'Ads', 'Enquiries', 'Payments']
  const [tab, setTab] = useDetailTab('business', b.id, tabs)
  // The photos the business shows in the app: its own picture, its portfolio and the photos in its ads.
  const work = [b.img, ...(app ? app.portfolio : []), ...ads.flatMap((a) => a.photos)].filter(Boolean)
  const actions = b.waiting
    ? [{ label: 'Send back', run: () => businessAction('reject', b, after) }, { label: 'Approve', run: () => businessAction('approve', b, after), primary: 1 }]
    : [{ label: 'Create an ad', run: () => businessAction('ad', b, after), primary: 1 }]

  return (
    <DetailView
      img={face(b.img, 160)}
      title={b.name}
      sub={b.cat + ' . ' + b.city}
      status={b.st}
      stats={[['Rating', b.rating], ['Weddings done', b.weds], ['Enquiries this month', b.leadsMonth], app ? ['Ad wallet', 'PKR ' + app.balance.toLocaleString('en-US')] : ['Usually replies in', b.resp]]}
      actions={actions}
      more={[
        ...(b.app && b.status === 'approved' ? [{ label: 'Send back for changes', run: () => businessAction('reject', b, after) }] : []),
        b.active ? { label: 'Suspend business', run: () => businessAction('suspend', b, after), danger: 1 } : { label: 'Turn business back on', run: () => businessAction('suspend', b, after) },
      ]}
      tabs={tabs}
      tab={tab}
      onTab={setTab}
    >
      {tab === 'Overview' && (
        <>
          {app && app.reason && (
            <BlockCard title="Sent back because">
              <div style={{ padding: '12px 18px', fontSize: 13.5, lineHeight: 1.55 }}>{app.reason}</div>
            </BlockCard>
          )}
          <BlockCard title="Details">
            <KvBlock
              pairs={[
                ['Type of work', b.cat], ['City', b.city], ['Account', b.plan + (app && app.featured ? ' . featured (' + app.featured + ')' : '')],
                ['Rating', b.rating + ' out of 5'], ['Weddings done', b.weds], ['Usually replies in', b.resp],
                ...(app ? [['Contact person', app.contact], ['Business phone', app.phone, 1], ['Email', app.email], ['Areas served', app.areas]] : []),
              ]}
            />
            {app && app.desc && <div style={{ padding: '12px 18px', fontSize: 13.5, lineHeight: 1.55, color: '#3d3a4a' }}>{app.desc}</div>}
          </BlockCard>
          {app && (
            <BlockCard title="Verification documents">
              <TableBlock
                cols={['Document', 'File', '']}
                grid="minmax(0,1fr) minmax(0,1.6fr) minmax(0,.6fr)"
                rows={
                  app.docs.length
                    ? app.docs.map((d) => ({ c: [{ t: d.label, fw: 600 }, { t: d.name, f: MONO }, d.url ? { t: <OpenButton href={d.url} /> } : '—'] }))
                    : [['Nothing uploaded yet', '', '']]
                }
              />
            </BlockCard>
          )}
          {app && app.packages.length > 0 && (
            <BlockCard title="Packages">
              <TableBlock
                cols={['Package', 'Includes', 'Price']}
                grid="minmax(0,1.2fr) minmax(0,2fr) minmax(0,.8fr)"
                rows={app.packages.map((p) => [{ t: p.n, fw: 600 }, p.inc + (p.dur ? ' · ' + p.dur : ''), 'PKR ' + p.p])}
              />
            </BlockCard>
          )}
          <BlockCard title="Recent work">
            <PhotosBlock photos={work.slice(0, 8).map((k) => img(k, 240, 300))} />
          </BlockCard>
        </>
      )}
      {tab === 'Ads' && (
        <>
          {app && (
            <BlockCard title="Ads made in the app">
              <TableBlock
                cols={['Ad', 'Budget', 'Spent', 'Leads', 'Status', '']}
                grid="minmax(0,1.6fr) minmax(0,1fr) minmax(0,.9fr) minmax(0,.6fr) minmax(0,1fr) minmax(0,1fr)"
                rows={app.campaigns.map((c) => ({
                  c: [{ t: c.head, fw: 600 }, c.daily + ' a day', c.spend, c.enq, c.st, c.status === 'review' ? { t: 'Approve or send back', fw: 600 } : ''],
                  go: c.status === 'review' ? () => campaignAction('approve', c, after) : undefined,
                }))}
              />
            </BlockCard>
          )}
          <BlockCard title={app ? 'Ads added here' : undefined}>
            <TableBlock
              cols={['Ad', 'Type', 'Seen by', 'Enquiries', 'Status']}
              grid="minmax(0,1.8fr) minmax(0,1fr) minmax(0,.8fr) minmax(0,.8fr) minmax(0,.8fr)"
              rows={ads.map((a) => ({ c: [{ t: a.head, fw: 600 }, a.type, a.seen, a.enq, a.st], go: () => open('ad', a.id) }))}
            />
          </BlockCard>
        </>
      )}
      {tab === 'Enquiries' && (
        <>
          {app && (
            <BlockCard title="Quote requests from couples">
              <TableBlock
                cols={['Reference', 'Couple', 'Wedding', 'Date', 'Status']}
                grid="minmax(0,.9fr) minmax(0,1.1fr) minmax(0,1.2fr) minmax(0,.9fr) minmax(0,.7fr)"
                rows={app.quotes.map((q) => [{ t: q.id, f: MONO }, { t: q.host, fw: 600 }, q.wedding, q.date, q.st])}
              />
            </BlockCard>
          )}
          <BlockCard title={app ? 'Enquiries from ads' : undefined}>
            <TableBlock
              cols={['Reference', 'Customer', 'Date', 'Status']}
              grid="minmax(0,1fr) minmax(0,1.2fr) minmax(0,1.2fr) minmax(0,.8fr)"
              rows={enquiries.map((e) => ({ c: [{ t: e.ref, f: MONO }, { t: e.cust, fw: 600 }, e.date, e.st], go: () => open('enquiry', e.id) }))}
            />
          </BlockCard>
        </>
      )}
      {tab === 'Bookings' && app && (
        <BlockCard>
          <TableBlock
            cols={['Booking', 'Couple', 'Package', 'Price', 'Wedding day', 'Status']}
            grid="minmax(0,.8fr) minmax(0,1fr) minmax(0,1.4fr) minmax(0,.9fr) minmax(0,.8fr) minmax(0,1fr)"
            rows={app.bookings.map((x) => [{ t: x.id, f: MONO }, { t: x.host, fw: 600 }, x.pkg, x.price, x.day, x.st])}
          />
        </BlockCard>
      )}
      {tab === 'Payments' && (
        <BlockCard>
          {/* Ad wallet top-ups and spend. A top-up waiting for payment opens "Mark as paid". */}
          <TableBlock
            cols={['Invoice', 'What for', 'Amount', 'Date', 'Status']}
            grid="minmax(0,1fr) minmax(0,1.5fr) minmax(0,1fr) minmax(0,.8fr) minmax(0,1fr)"
            rows={(app ? app.wallet : []).map((p) => ({
              c: [{ t: p.ref, f: MONO }, p.item, p.amt, p.date, p.st],
              go: p.status === 'pending' ? () => markPaid(p, after) : () => open('payment', p.id),
            }))}
          />
        </BlockCard>
      )}
    </DetailView>
  )
}
