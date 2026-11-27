import { supabase } from '../supabase'
import { fetchAll, firstError, fmtDate } from './core'

// Privacy requests: data copies people asked for (data_requests) and account deletions waiting out
// their 14 days (account_deletions; a daily job deletes them, nothing for an admin to do).

const NEXT = { pending: 'ready', ready: 'sent' }
const CHIP = { pending: 'To do', ready: 'Ready', sent: 'Done' }
const nameOf = (p) => (p && (p.full_name || (p.username ? '@' + p.username : ''))) || '—'

export async function loadPrivacyRequests() {
  const [reqs, dels] = await Promise.all([
    fetchAll(() => supabase.from('data_requests').select('id, items, status, created_at, profiles(full_name, username)').order('created_at', { ascending: false })),
    fetchAll(() => supabase.from('account_deletions').select('user_id, requested_at, purge_after').order('purge_after')),
  ])
  let error = firstError(reqs, dels)
  if (error) return { error }
  // account_deletions points at auth.users, so the names come from profiles separately.
  const ids = dels.data.map((d) => d.user_id)
  const profs = ids.length ? await supabase.from('profiles').select('id, full_name, username').in('id', ids) : { data: [] }
  error = firstError(profs)
  if (error) return { error }
  const byId = Object.fromEntries(profs.data.map((p) => [p.id, p]))
  return {
    data: [
      ...reqs.data.map((r) => ({
        id: r.id, name: nameOf(r.profiles), what: 'Send me my data . ' + r.items.join(', ') + ' . asked ' + fmtDate(r.created_at),
        chip: CHIP[r.status] || r.status, status: r.status, next: NEXT[r.status] || null,
      })),
      ...dels.data.map((d) => ({
        id: 'del:' + d.user_id, name: nameOf(byId[d.user_id]), what: 'Delete my account . deleted automatically on ' + fmtDate(d.purge_after),
        chip: 'Automatic', next: null,
      })),
    ],
  }
}

/** pending → ready (the export is prepared) → sent (the link was emailed). */
export const advanceDataRequest = (r) => supabase.from('data_requests').update({ status: r.next }).eq('id', r.id)

/** What people sent from Settings › Rate Mubarakan in the app (app_feedback), newest first. */
export async function loadFeedback() {
  const r = await fetchAll(() =>
    supabase.from('app_feedback').select('id, rating, body, platform, created_at, profiles(full_name, username)').order('created_at', { ascending: false }),
  )
  if (r.error) return { error: r.error }
  const app = { ios: 'iPhone', android: 'Android' }
  return {
    data: r.data.map((f) => ({
      id: f.id, name: nameOf(f.profiles), rating: f.rating,
      what: (f.body || 'No comment') + ' . ' + (app[f.platform] || f.platform || 'App') + ' . ' + fmtDate(f.created_at),
    })),
  }
}

/** The functions couples added to their weddings (event_functions), most used first. */
export async function loadEventFunctions() {
  const r = await fetchAll(() => supabase.from('event_functions').select('name, event_id'))
  if (r.error) return { error: r.error }
  const by = {}
  for (const f of r.data) {
    const k = (f.name || '').trim()
    if (!k) continue
    by[k] = by[k] || new Set()
    by[k].add(f.event_id)
  }
  return { data: Object.entries(by).map(([name, ids]) => ({ name, weddings: ids.size })).sort((a, b) => b.weddings - a.weddings) }
}

const SIZE = (b) => (b >= 1073741824 ? (b / 1073741824).toFixed(1) + ' GB' : b >= 1048576 ? Math.round(b / 1048576) + ' MB' : Math.round(b / 1024) + ' KB')
const BUCKET = { media: 'Photos and videos', avatars: 'Profile pictures', covers: 'Wedding covers', 'vendor-docs': 'Business documents' }

/** How much each storage bucket holds (rpc admin_storage_usage). */
export async function loadStorage() {
  const { data, error } = await supabase.rpc('admin_storage_usage')
  if (error) return { error }
  return {
    data: (data || []).map((b) => ({
      id: b.bucket, name: BUCKET[b.bucket] || b.bucket, files: Number(b.files), bytes: Number(b.bytes), size: SIZE(Number(b.bytes)),
    })),
  }
}

// Where businesses send top-up money (app_settings 'pay_to'), shown on the app's top-up screen.
export const PAY_TO_FIELDS = [
  ['JazzCash', [['number', 'JazzCash number', '0300 1234567'], ['name', 'Account name', 'Mubarakan Technologies']]],
  ['Easypaisa', [['number', 'Easypaisa number', '0345 1234567'], ['name', 'Account name', 'Mubarakan Technologies']]],
  ['Bank transfer', [['bank', 'Bank', 'Meezan Bank'], ['title', 'Account title', 'Mubarakan Technologies'], ['iban', 'IBAN', 'PK36MEZN0000001234567890']]],
]

export async function loadPayTo() {
  const { data, error } = await supabase.from('app_settings').select('value, updated_at').eq('key', 'pay_to').maybeSingle()
  if (error) return { error }
  const v = (data && data.value) || {}
  const out = {}
  for (const [method, fields] of PAY_TO_FIELDS) out[method] = Object.fromEntries(fields.map(([k]) => [k, (v[method] && v[method][k]) || '']))
  return { data: { value: out, updatedAt: data ? data.updated_at : null } }
}

export async function savePayTo(value) {
  const { data: u } = await supabase.auth.getUser()
  const clean = Object.fromEntries(Object.entries(value).map(([m, f]) => [m, Object.fromEntries(Object.entries(f).map(([k, x]) => [k, String(x).trim()]))]))
  return supabase.from('app_settings').upsert({ key: 'pay_to', value: clean, updated_at: new Date().toISOString(), updated_by: u.user ? u.user.id : null })
}

// The admin team (private.admins), through admin-only functions. Only an Owner can change it.
export async function loadTeam() {
  const { data, error } = await supabase.rpc('admin_team')
  if (error) return { error }
  return { data: data || [] }
}
export const setMember = (email, role, name) => supabase.rpc('admin_set_member', { p_email: email, p_role: role, p_name: name })
export const removeMember = (userId) => supabase.rpc('admin_remove_member', { p_user: userId })
