import { supabase } from '../supabase'
import { countRows, daysAgo, fetchAll, firstError, fmtCount, fmtDate, fmtNum } from './core'

// Businesses (vendors), their ads and the enquiries (leads) customers send through those ads.
// vendors and ads are not linked by a key in the database: an ad belongs to the business whose
// name matches ads.brand, and an enquiry to the business named in leads.brand.
//
// Businesses people run from the app (vendors.owner_id set) also have private details
// (vendor_private), quote requests and bookings with couples (vendor_leads, vendor_bookings), their
// own ads (vendor_campaigns) and a prepaid ad wallet (vendor_wallet_tx). They go through approval:
// draft, then waiting for approval, then verified or sent back with a reason.

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec']

/** "05 Oct 2026, 14:12". */
export function fmtDateTime(v) {
  if (!v) return '—'
  const d = new Date(v)
  return String(d.getDate()).padStart(2, '0') + ' ' + MONTHS[d.getMonth()] + ' ' + d.getFullYear() + ', ' + String(d.getHours()).padStart(2, '0') + ':' + String(d.getMinutes()).padStart(2, '0')
}

const monthStart = () => {
  const d = new Date()
  return new Date(d.getFullYear(), d.getMonth(), 1).toISOString()
}

// What the app calls each ad format, as the admin names them.
export const AD_FORMAT = { ba: 'Before and after', film: 'Wedding film', dates: 'Open dates calendar', edit: 'Single photo', cat: 'Product grid', pack: 'Menu and prices' }

// vendors.category is "Category, City", as the app's Explore list shows it.
export const splitCategory = (s) => {
  const i = String(s || '').lastIndexOf(', ')
  return i < 0 ? [s || '—', '—'] : [s.slice(0, i), s.slice(i + 2)]
}

const APP_ST = { draft: ['Draft', 'grey'], review: ['Waiting for approval', 'gold'], rejected: ['Sent back', 'maroon'], approved: ['Verified', 'green'] }
const BIZ_ST = (v) => (!v.active ? ['Suspended', 'maroon'] : v.owner_id ? APP_ST[v.status] || ['Active', 'green'] : ['Active', 'green'])
const CAMP_ST = { review: ['Waiting for approval', 'gold'], live: ['Running', 'green'], paused: ['Paused', 'gold'], rejected: ['Sent back', 'maroon'], ended: ['Ended', 'grey'] }
const TX_ST = { paid: ['Paid', 'green'], pending: ['Waiting for payment', 'gold'], failed: ['Failed', 'maroon'] }
const BOOK_ST = { pending: ['Waiting to confirm', 'gold'], confirmed: ['Confirmed', 'green'], completed: ['Completed', 'grey'], cancelled: ['Cancelled', 'maroon'] }
const pkr = (n) => 'PKR ' + fmtNum(Math.abs(n))
const isUrl = (s) => /^https?:\/\//.test(s || '')
const AD_ST = (active) => (active ? ['Running', 'green'] : ['Paused', 'gold'])

/** Every enquiry, just enough to count them per business and per ad. */
const leadStubs = () => fetchAll(() => supabase.from('leads').select('id, brand, ad_id, created_at').order('created_at', { ascending: false }))

function toBusiness(v, leads) {
  const [cat, city] = splitCategory(v.category)
  const mine = leads.filter((l) => l.brand === v.name)
  const since = monthStart()
  return {
    id: v.id, name: v.name, cat, city, img: v.image, rating: Number(v.rating).toFixed(1), weds: fmtCount(v.jobs),
    plan: v.owner_id ? 'On the app' : 'Added by team', resp: '—', leads: fmtCount(mine.length), leadsMonth: fmtCount(mine.filter((l) => l.created_at >= since).length),
    st: BIZ_ST(v), active: v.active, sponsored: v.sponsored, age: daysAgo(v.created_at), vendor: v,
    app: !!v.owner_id, status: v.status, waiting: v.status === 'review',
  }
}

function toAd(a, leads) {
  return {
    id: a.id, biz: a.brand, type: AD_FORMAT[a.format] || a.format, head: a.line, city: a.city, category: a.category,
    seen: '—', clicks: '—', spend: '—', enq: fmtCount(leads.filter((l) => l.ad_id === a.id).length),
    img: (a.photos || [])[0] || '', photos: a.photos || [], st: AD_ST(a.active), active: a.active, age: daysAgo(a.created_at), raw: a,
  }
}

/**
 * Closed or marked as a problem by an admin first; otherwise what the business did with it in
 * its leads inbox. "Not delivered" means no business on the app owns the ad it came from.
 */
function enquiryStatus(x) {
  if (x.closed_at) return ['Closed', 'grey']
  if (x.problem) return ['Problem', 'maroon']
  const vl = x.vendor_leads
  if (!vl) return ['Not delivered', 'grey']
  if (vl.declined) return ['Declined', 'grey']
  if (vl.status === 'converted') return ['Booked', 'green']
  if (vl.status === 'replied') return ['Replied', 'green']
  return ['Waiting for reply', 'gold']
}

function toEnquiry(x, vendorCat) {
  const ad = x.ads
  const prof = x.profiles
  return {
    id: x.id, ref: x.reference, cust: x.name, phone: x.phone, biz: x.brand, adId: x.ad_id,
    ad: ad ? AD_FORMAT[ad.format] || ad.format : '—',
    cat: (ad && ad.category) || vendorCat[x.brand] || '—',
    date: fmtDateTime(x.created_at), day: fmtDate(x.created_at), reply: '—', prefers: x.contact_pref || '—',
    st: enquiryStatus(x), closed: !!x.closed_at, problem: !!x.problem, delivered: !!x.vendor_lead_id,
    waiting: !x.closed_at && !!x.vendor_leads && x.vendor_leads.status === 'new' && !x.vendor_leads.declined,
    city: (prof && prof.city) || '—', avatar: (prof && prof.avatar_url) || '',
    answers: x.answers || {}, note: x.note || '', leadKey: x.ad_key, age: daysAgo(x.created_at),
  }
}

const vendorCategories = async () => {
  const { data, error } = await supabase.from('vendors').select('name, category')
  return { data: Object.fromEntries((data || []).map((v) => [v.name, splitCategory(v.category)[0]])), error }
}

const enquiryQuery = () =>
  supabase.from('leads').select('*, profiles(city, avatar_url), ads(format, category), vendor_leads(status, declined)').order('created_at', { ascending: false })

// Businesses ---------------------------------------------------------------------------------

export async function loadBusinesses() {
  const [v, l] = await Promise.all([supabase.from('vendors').select('*').order('sort'), leadStubs()])
  const error = firstError(v, l)
  if (error) return { error }
  const rows = v.data.map((x) => toBusiness(x, l.data))
  return { data: { rows, total: rows.length, verified: rows.filter((r) => r.app && r.status === 'approved').length, waiting: rows.filter((r) => r.waiting).length } }
}

/** One business with its ads and enquiries, or null. App businesses add their details, documents, quotes, bookings, ads and wallet. */
export async function loadBusiness(id) {
  const v = await supabase.from('vendors').select('*').eq('id', id).maybeSingle()
  if (v.error) return { error: v.error }
  if (!v.data) return { data: null }
  const name = v.data.name
  const [ads, leads, cats, priv, camps, tx, quotes, books] = await Promise.all([
    supabase.from('ads').select('*').eq('brand', name).is('campaign_id', null).order('sort'),
    fetchAll(() => enquiryQuery().eq('brand', name)),
    vendorCategories(),
    supabase.from('vendor_private').select('*').eq('vendor_id', id).maybeSingle(),
    supabase.from('vendor_campaigns').select('*').eq('vendor_id', id).order('created_at', { ascending: false }),
    supabase.from('vendor_wallet_tx').select('*').eq('vendor_id', id).order('created_at', { ascending: false }),
    supabase.from('vendor_leads').select('id, host, event_name, service, status, created_at').eq('vendor_id', id).order('created_at', { ascending: false }),
    supabase.from('vendor_bookings').select('id, host, event_name, package, price, wedding_date, status').eq('vendor_id', id).order('created_at', { ascending: false }),
  ])
  const error = firstError(ads, leads, cats, priv, camps, tx, quotes, books)
  if (error) return { error }
  const stubs = leads.data.map((x) => ({ brand: x.brand, ad_id: x.ad_id, created_at: x.created_at }))
  const p = priv.data
  // Documents are private: a link that works for an hour.
  const docs = await Promise.all(
    Object.entries((p && p.docs) || {}).map(async ([k, d]) => {
      const { data } = await supabase.storage.from('vendor-docs').createSignedUrl(d.path, 3600)
      return { k, label: DOC_LABEL[k] || k, name: d.name, url: (data && data.signedUrl) || '' }
    }),
  )
  return {
    data: {
      b: toBusiness(v.data, stubs),
      ads: ads.data.map((a) => toAd(a, stubs)),
      enquiries: leads.data.map((x) => toEnquiry(x, cats.data)),
      app: v.data.owner_id
        ? {
            contact: (p && p.contact) || '—', phone: (p && p.phone) || '—', email: (p && p.email) || '—', reason: (p && p.reason) || '',
            areas: v.data.areas || '—', desc: v.data.description || '', logo: v.data.logo, featured: v.data.featured,
            packages: v.data.packages || [], portfolio: (v.data.portfolio || []).filter(isUrl), docs,
            campaigns: camps.data.map((c) => toCampaign({ ...c, vendors: { name } })),
            wallet: tx.data.map((t) => toPayment({ ...t, vendors: { name, image: v.data.image } })),
            balance: tx.data.filter((t) => t.status === 'paid').reduce((a, t) => a + t.amount, 0),
            quotes: quotes.data.map((q) => ({ id: q.id, host: q.host, wedding: q.event_name, service: q.service, st: [q.status === 'new' ? 'New' : q.status === 'replied' ? 'Replied' : 'Booked', q.status === 'new' ? 'gold' : 'green'], date: fmtDate(q.created_at) })),
            bookings: books.data.map((x) => ({ id: x.id, host: x.host, wedding: x.event_name, pkg: x.package, price: 'PKR ' + x.price, day: x.wedding_date, st: BOOK_ST[x.status] })),
          }
        : null,
    },
  }
}

const DOC_LABEL = { cnic: 'Owner ID', addr: 'Proof of address', reg: 'Business registration' }

/** Approve a business waiting for approval, or send it back with a reason the business sees in the app. */
export const reviewBusiness = (id, ok, reason = '') => supabase.rpc('admin_review_vendor', { p_vendor: id, p_ok: ok, p_reason: reason })

/** Names and the vendor row of every business, for the ad form. */
export async function loadBusinessChoices() {
  const { data, error } = await supabase.from('vendors').select('*').order('name')
  return { data: data || [], error }
}

/** Suspend hides the business and all its ads in the app; turning it back on shows the business only. */
export async function setBusinessActive(b, active) {
  const r = await supabase.from('vendors').update({ active }).eq('id', b.id)
  if (r.error || active) return r
  return supabase.from('ads').update({ active: false }).eq('brand', b.name)
}

/** Uploads a photo into the admin's own folder of the public media bucket and returns its URL. */
async function uploadPhoto(file, folder) {
  const { data: u } = await supabase.auth.getUser()
  const path = u.user.id + '/' + folder + '/' + Date.now() + '.' + (file.name.split('.').pop() || 'jpg').toLowerCase()
  const up = await supabase.storage.from('media').upload(path, file, { contentType: file.type })
  if (up.error) return { error: up.error }
  return { url: supabase.storage.from('media').getPublicUrl(path).data.publicUrl }
}

/**
 * Adds a business to the end of the Explore list. The photo is uploaded into the admin's own
 * folder of the public media bucket (the only place storage lets them write).
 */
/**
 * Adds a business from the admin. Verified ones show in the app at once; the rest wait in review
 * until approved on the Businesses page. The owner's name and contact details are kept privately.
 */
export async function createBusiness({ name, cat, city, file, owner, phone, email, link, verified }) {
  let image = ''
  if (file) {
    const up = await uploadPhoto(file, 'vendors')
    if (up.error) return up
    image = up.url
  }
  const last = await supabase.from('vendors').select('sort').order('sort', { ascending: false }).limit(1)
  if (last.error) return { error: last.error }
  const v = await supabase
    .from('vendors')
    .insert({ name: name.trim(), category: cat + ', ' + city, city, image, status: verified ? 'approved' : 'review', sort: ((last.data[0] && last.data[0].sort) || 0) + 1 })
    .select('id')
    .single()
  if (v.error) return v
  return supabase.from('vendor_private').insert({
    vendor_id: v.data.id, contact: (owner || '').trim(), phone: (phone || '').trim(), email: (email || '').trim().toLowerCase(), website: (link || '').trim(),
  })
}

/** Suspends several businesses and their ads. */
export async function suspendBusinesses(rows) {
  const ids = rows.map((r) => r.id)
  const r = await supabase.from('vendors').update({ active: false }).in('id', ids)
  if (r.error) return r
  return supabase.from('ads').update({ active: false }).in('brand', rows.map((x) => x.name))
}

// Ads ----------------------------------------------------------------------------------------

/** An ad a business made in the app. It runs once approved here. */
function toCampaign(c) {
  const img = c.config && isUrl(c.config.img) ? c.config.img : ''
  return {
    id: c.id, campaign: true, vendorId: c.vendor_id, biz: (c.vendors && c.vendors.name) || '—', head: c.name, type: 'Made in the app',
    city: ((c.config && c.config.cities) || []).join(', ') || '—', seen: fmtCount(c.views), clicks: fmtCount(c.taps), enq: fmtCount(c.leads),
    spend: pkr(c.spent), daily: pkr(c.daily), total: pkr(c.total), img, photos: img ? [img] : [], st: CAMP_ST[c.status] || [c.status, 'grey'],
    status: c.status, reason: c.reason, active: c.status === 'live', age: daysAgo(c.created_at), text: (c.config && c.config.text) || '',
  }
}

/** Approve an app ad (it goes live) or send it back with a reason. */
export const reviewCampaign = (id, ok, reason = '') => supabase.rpc('admin_review_campaign', { p_campaign: id, p_ok: ok, p_reason: reason })

export async function loadAds() {
  const [a, l, withAd, c] = await Promise.all([
    // Ads made in the app have a feed row (campaign_id) kept in step by the database; they are listed as campaigns.
    supabase.from('ads').select('*').is('campaign_id', null).order('sort'),
    leadStubs(),
    countRows('leads', (q) => q.not('ad_id', 'is', null)),
    fetchAll(() => supabase.from('vendor_campaigns').select('*, vendors(name)').order('created_at', { ascending: false })),
  ])
  const error = firstError(a, l, withAd, c)
  if (error) return { error }
  const camps = c.data.map(toCampaign)
  const rows = [...camps.filter((x) => x.status === 'review'), ...a.data.map((x) => toAd(x, l.data)), ...camps.filter((x) => x.status !== 'review')]
  return { data: { rows, running: rows.filter((r) => r.active).length, waiting: camps.filter((x) => x.status === 'review').length, fromAds: withAd.count } }
}

/** One ad with its enquiries, or null. */
export async function loadAd(id) {
  const a = await supabase.from('ads').select('*').eq('id', id).maybeSingle()
  if (a.error) return { error: a.error }
  if (!a.data) return { data: null }
  const [leads, cats] = await Promise.all([fetchAll(() => enquiryQuery().eq('ad_id', id)), vendorCategories()])
  const error = firstError(leads, cats)
  if (error) return { error }
  const stubs = leads.data.map((x) => ({ ad_id: x.ad_id }))
  return { data: { a: toAd(a.data, stubs), enquiries: leads.data.map((x) => toEnquiry(x, cats.data)) } }
}

export const setAdActive = (id, active) => supabase.from('ads').update({ active }).eq('id', id)

/** Several ads at once, by id. */
export const setAdsActive = (ids, active) => supabase.from('ads').update({ active }).in('id', ids)

// The enquiry form the app opens for an ad, guessed from the business's category.
const LEAD_KEYS = [
  [/decor|flor|flower/i, 'decor'], [/film|photo|video/i, 'film'], [/venue|banquet|hall|marquee/i, 'venue'],
  [/makeup|make up|beauty|henna|mehndi/i, 'makeup'], [/jewel|polki|gold/i, 'jewel'], [/cater|food|sweet/i, 'cater'],
  [/invit|card|stationery/i, 'invite'], [/couture|wear|bridal|dress|lehenga|outfit/i, 'wear'],
]
const leadKeyFor = (cat) => (LEAD_KEYS.find(([re]) => re.test(cat)) || [null, 'decor'])[1]

// What each ad design needs, as the app's ad card draws it. `extra` describes the design's extra
// field; `photos` is how many photos (or a video for the film) it shows.
export const AD_DESIGNS = {
  edit: { photos: 1, hint: 'One photo with the headline over it.' },
  ba: { photos: 2, hint: 'Two photos side by side: before, then after.' },
  film: { photos: 1, video: true, hint: 'A short vertical video that plays in the feed.' },
  dates: { photos: 1, extra: 'Open dates, separated by |', example: '7 Nov|14 Nov|21 Nov|28 Nov', hint: 'One photo and the dates still open.' },
  cat: { photos: 6, extra: 'Items as name|price, separated by #', example: 'Jadau set|1.2 to 2 lakh#Polki choker|80k to 1.4 lakh', hint: 'Up to six photos, each with a name and price.' },
  pack: { photos: 1, extra: 'Packages as function|what|price, separated by #', example: 'Mehndi|Chaat and grill|28 per head#Walima|Six course|58 per head', hint: 'One photo and a short price list.' },
}

/** Uploads the picked files in order and returns their URLs. */
async function uploadAll(files) {
  const urls = []
  for (const f of files) {
    const up = await uploadPhoto(f, 'ads')
    if (up.error) return { error: up.error }
    urls.push(up.url)
  }
  return { urls }
}

/**
 * Creates an ad from the form: business, design, headline, supporting line, button, the design's
 * extra field, cities and photos (or a video). Without photos it uses the business's own picture.
 * The enquiry form is guessed from the business's category. It runs now, last in the order.
 */
export async function createAd({ vendor, format = 'edit', head, support = '', cta = '', extra = '', cities, files = [] }) {
  const [cat, city] = splitCategory(vendor.category)
  const up = await uploadAll(files)
  if (up.error) return up
  const last = await supabase.from('ads').select('sort').order('sort', { ascending: false }).limit(1)
  if (last.error) return { error: last.error }
  const photos = up.urls.length ? up.urls : vendor.image ? [vendor.image] : []
  return supabase.from('ads').insert({
    brand: vendor.name, category: cat, city: cities.length ? cities.join(', ') : city, format, line: head.trim(),
    support: support.trim(), cta: cta.trim() || 'Get a quote', lead_key: leadKeyFor(cat), photos, extra: extra.trim(),
    active: true, sort: ((last.data[0] && last.data[0].sort) || 0) + 1,
  })
}

/**
 * Edits an existing ad from the same form; other columns stay as they are. New files replace the
 * photos. An ad still without a photo picks up the business's, so it never shows up blank in the app.
 */
export async function updateAd(id, { vendor, format, head, support, cta, extra, cities, files = [], photos = [] }) {
  const up = await uploadAll(files)
  if (up.error) return up
  const next = up.urls.length ? up.urls : photos.length ? null : vendor.image ? [vendor.image] : null
  return supabase.from('ads').update({
    brand: vendor.name, category: splitCategory(vendor.category)[0], line: head.trim(),
    ...(format ? { format } : {}), ...(support !== undefined ? { support: support.trim() } : {}), ...(cta ? { cta: cta.trim() } : {}),
    ...(extra !== undefined ? { extra: extra.trim() } : {}),
    ...(cities.length ? { city: cities.join(', ') } : {}), ...(next ? { photos: next } : {}),
  }).eq('id', id)
}

// Payments: ad wallet top-ups ------------------------------------------------------------------
// A business tops up its ad wallet in the app; the top-up waits for payment until it is marked
// paid here, which adds it to the balance and gives it an invoice number.

function toPayment(t) {
  return {
    // Before it is paid, the reference the app gave the business to quote with its payment.
    id: t.id, ref: t.invoice || 'MB-' + t.id.replace(/-/g, '').slice(0, 8).toUpperCase(), biz: (t.vendors && t.vendors.name) || '—', vendorId: t.vendor_id, img: (t.vendors && t.vendors.image) || '',
    item: t.title + (t.method ? ' · ' + t.method : ''), method: t.method || '—', amt: (t.amount < 0 ? '− ' : '') + pkr(t.amount), amount: t.amount,
    date: fmtDate(t.created_at), st: TX_ST[t.status] || [t.status, 'grey'], status: t.status, age: daysAgo(t.created_at), when: t.created_at,
  }
}

export async function loadPayments() {
  const t = await fetchAll(() => supabase.from('vendor_wallet_tx').select('*, vendors(name, image)').order('created_at', { ascending: false }))
  if (t.error) return { error: t.error }
  const rows = t.data.map(toPayment)
  const since = monthStart()
  const sum = (xs) => pkr(xs.reduce((a, x) => a + x.amount, 0))
  return {
    data: {
      rows,
      earned: sum(rows.filter((r) => r.status === 'paid' && r.amount > 0 && r.when >= since)),
      waiting: sum(rows.filter((r) => r.status === 'pending')),
      waitingN: rows.filter((r) => r.status === 'pending').length,
      spent: sum(rows.filter((r) => r.status === 'paid' && r.amount < 0 && r.when >= since)),
    },
  }
}

export async function loadPayment(id) {
  const { data, error } = await supabase.from('vendor_wallet_tx').select('*, vendors(name, image)').eq('id', id).maybeSingle()
  return { data: data ? toPayment(data) : null, error }
}

/** The money arrived: the top-up counts towards the wallet and gets an invoice number. */
export const markTopUpPaid = (id) => supabase.rpc('admin_mark_topup_paid', { p_tx: id })

// Enquiries ----------------------------------------------------------------------------------

export async function loadEnquiries() {
  const [l, cats] = await Promise.all([fetchAll(enquiryQuery), vendorCategories()])
  const error = firstError(l, cats)
  if (error) return { error }
  const rows = l.data.map((x) => toEnquiry(x, cats.data))
  return {
    data: {
      rows, week: rows.filter((r) => r.age < 7).length, waiting: rows.filter((r) => r.waiting).length,
      reached: rows.length ? Math.round((rows.filter((r) => r.delivered).length / rows.length) * 100) : null,
    },
  }
}

/** Closes enquiries: nothing more to do on them. */
export const closeEnquiries = (ids) => supabase.from('leads').update({ closed_at: new Date().toISOString() }).in('id', ids)

/** Marks an enquiry as a problem for the team to look into, or clears the mark. */
export const setEnquiryProblem = (id, on) => supabase.from('leads').update({ problem: on }).eq('id', id)

/** Delivers an enquiry that never reached a business, or reminds the business to reply. Resolves to 'delivered', 'reminded' or 'no_business'. */
export const resendEnquiry = (id) => supabase.rpc('admin_resend_enquiry', { p_lead: id })

export async function loadEnquiry(id) {
  const [l, cats] = await Promise.all([enquiryQuery().eq('id', id).maybeSingle(), vendorCategories()])
  const error = firstError(l, cats)
  if (error) return { error }
  return { data: l.data ? toEnquiry(l.data, cats.data) : null }
}

// The questions of the app's enquiry form (LEADCFG in the app), so answers read as they were asked.
export const ANSWER_LABELS = {
  date: 'Wedding date', fn: 'Functions', venue: 'Venue', guests: 'Guests', where: 'Indoor or outdoor', style: 'Style', budget: 'Budget',
  cov: 'What they need', crew: 'How many shooters', deliv: 'Delivery timeline', seat: 'Seating style', cat: 'Catering needed',
  sil: 'Silhouette', weeks: 'Timeline', size: 'Size', fab: 'Fabric', slot: 'Appointment slot', loc: 'Where', party: 'Party size',
  trial: 'Trial needed', mode: 'Rent or buy', pieces: 'Which pieces', menu: 'Menu type', serv: 'Service style', qty: 'How many', fin: 'Finish',
}

export const answerPairs = (e) => {
  const pairs = Object.entries(e.answers).map(([k, v]) => [ANSWER_LABELS[k] || k, Array.isArray(v) ? v.join(', ') || '—' : v === true ? 'Yes' : v === false ? 'No' : String(v ?? '—')])
  if (e.note) pairs.push(['Note', e.note])
  return pairs
}
