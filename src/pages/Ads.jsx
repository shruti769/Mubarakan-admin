import DataList from '../components/list/DataList'
import { img } from '../data/images'
import { num } from '../data/selectors'
import useActions from '../hooks/useActions'
import useAdmin from '../hooks/useAdmin'
import useNavigation from '../hooks/useNavigation'
import { loadAds, setAdsActive } from '../lib/data/business'
import { downloadCsv } from '../lib/data/csv'
import useLoad from '../lib/useLoad'

export default function Ads() {
  const { setState, toast } = useAdmin()
  const { open } = useNavigation()
  const { togglePaused, endAd, campaignAction } = useActions()
  const { data, reload } = useLoad(loadAds, [])
  const rows = data ? data.rows : []
  const firstBiz = (rows.find((r) => !r.campaign) || {}).biz || ''
  // Pausing and ending both stop the ads showing (ads.active = false).
  // Ads made in the app are paused or ended by their business; these act on the ads added here.
  const stopMany = (word) => async (picked) => {
    const ids = picked.filter((id) => !rows.find((r) => r.id === id && r.campaign))
    if (!ids.length) return toast('Businesses pause their own app ads')
    const { error } = await setAdsActive(ids, false)
    if (error) return toast('Could not save: ' + error.message)
    toast(ids.length + (ids.length === 1 ? ' ad ' : ' ads ') + word)
    reload()
  }

  return (
    <DataList
      listKey="ads"
      cfg={{
        sub: 'Ads businesses are running inside the app. Ads they make themselves wait here for approval.', noun: 'ads', one: 'ad', ph: 'Search ads',
        rows, search: (r) => r.biz + r.head + r.type,
        btns: [{ label: 'Create an ad', run: () => setState({ modal: { biz: firstBiz, head: '', cities: [], after: reload } }), primary: 1 }],
        // Impressions and spend are tracked only for ads businesses make in the app.
        stats: [['Ads running', data ? String(data.running) : '—', ''], ['Waiting for approval', data ? String(data.waiting) : '—', ''], ['Enquiries from ads', data ? String(data.fromAds) : '—', ''], ['Spent this month', '—', '']],
        cols: [
          { key: 'biz', label: 'Business and ad', type: 'person', w: '2.1fr', sort: (r) => r.biz, value: (r) => [r.biz, r.head, img(r.img, 96, 110)] },
          { key: 'type', label: 'Ad type', type: 'text', w: '1fr', sort: (r) => r.type, value: (r) => r.type },
          { key: 'seen', label: 'Seen by', type: 'num', w: '.8fr', sort: (r) => r.seen, value: (r) => r.seen },
          { key: 'enq', label: 'Enquiries', type: 'num', w: '.7fr', sort: (r) => num(r.enq), value: (r) => r.enq },
          { key: 'spend', label: 'Spent', type: 'num', w: '1fr', sort: (r) => r.spend, value: (r) => r.spend },
          { key: 'st', label: 'Status', type: 'pill', w: '.8fr', sort: (r) => r.st[0], value: (r) => r.st },
        ],
        bulk: [
          { label: 'Pause', run: stopMany('paused') },
          {
            label: 'Export',
            run: (ids) =>
              downloadCsv('ads', ['Business', 'Headline', 'Ad type', 'Seen by', 'Enquiries', 'Spent', 'Status'],
                rows.filter((r) => ids.includes(r.id)).map((r) => [r.biz, r.head, r.type, r.seen, r.enq, r.spend, r.st[0]])),
          },
          { label: 'End', run: stopMany('ended'), danger: 1 },
        ],
        menu: (r) => r.campaign ? [
          { label: 'Open the business', run: () => open('business', r.vendorId) },
          ...(r.status === 'review' ? [{ label: 'Approve', run: () => campaignAction('approve', r, reload) }, { label: 'Send back', run: () => campaignAction('reject', r, reload), danger: 1 }] : []),
        ] : [
          { label: 'Open', run: () => open('ad', r.id) },
          { label: r.st[0] === 'Paused' ? 'Resume' : 'Pause', run: () => togglePaused(r, (wasPaused) => r.biz + (wasPaused ? ' ad running again' : ' ad paused'), reload) },
          { label: 'End ad', run: () => endAd(r.biz + '’s ad stops showing now.', r, reload), danger: 1 },
        ],
        open: (r) => (r.campaign ? open('business', r.vendorId) : open('ad', r.id)),
      }}
    />
  )
}
