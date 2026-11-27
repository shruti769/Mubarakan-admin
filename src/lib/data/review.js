import { supabase } from '../supabase'
import { fetchAll, firstError } from './core'

// The review queue: open reports (public.reports with no resolved_at) on posts, comments, profiles,
// stories, direct messages and wedding chat messages, plus posts waiting for approval
// (posts.status = 'pending'). Keeping closes the reports; removing takes the thing down (or, for a
// profile, suspends the account) and closes them.

/** "2m ago", "3h ago", "4d ago". */
export function ago(v) {
  const s = Math.max(0, (Date.now() - new Date(v).getTime()) / 1000)
  if (s < 3600) return Math.max(1, Math.round(s / 60)) + 'm ago'
  if (s < 86400) return Math.round(s / 3600) + 'h ago'
  return Math.round(s / 86400) + 'd ago'
}

const chunks = (ids, n = 150) => Array.from({ length: Math.ceil(ids.length / n) }, (_, i) => ids.slice(i * n, i * n + n))

/** Rows whose `col` is one of `ids`, a chunk at a time to keep URLs short. */
async function whereIn(table, select, col, ids, extra = (q) => q) {
  if (!ids.length) return { data: [], error: null }
  const rs = await Promise.all(chunks([...new Set(ids)]).map((part) => extra(supabase.from(table).select(select).in(col, part))))
  const error = firstError(...rs)
  return error ? { data: null, error } : { data: rs.flatMap((r) => r.data || []), error: null }
}

const titleCase = (s) => (s ? s.charAt(0).toUpperCase() + s.slice(1) : '')
const person = (r) => ({ n: r.full_name || (r.username ? '@' + r.username : '—'), s: r.username ? '@' + r.username : '', img: r.avatar_url || '' })
const whereOfPost = (p) => (p.event_id ? (p.event_title || 'A wedding') + (p.function_key ? ' . ' + titleCase(p.function_key) : '') : 'Public feed')
const typeOfPost = (p) => (p.event_id ? 'Album upload' : p.kind === 'reel' ? 'Reel' : p.kind === 'video' ? 'Video' : 'Post')
const cover = (p) => {
  const m = (p.media || [])[0]
  if (!m) return ''
  return m.kind === 'video' ? m.poster || '' : m.url
}

const POST_COLS = 'id, author_id, event_id, function_key, kind, caption, status, created_at, username, full_name, avatar_url, event_title, media'

const KIND_COL = { post: 'post_id', comment: 'comment_id', profile: 'profile_id', story: 'story_id', message: 'message_id', event_message: 'event_message_id' }
const kindOf = (r) => Object.keys(KIND_COL).find((k) => r[KIND_COL[k]])

export async function loadReview() {
  const [reports, pending] = await Promise.all([
    fetchAll(() =>
      supabase.from('reports').select('id, ' + Object.values(KIND_COL).join(', ') + ', reason, created_at').is('resolved_at', null).order('created_at', { ascending: false }),
    ),
    supabase.from('post_view').select(POST_COLS).eq('status', 'pending').order('created_at', { ascending: false }).limit(1000),
  ])
  let error = firstError(reports, pending)
  if (error) return { error }

  // Group the open reports per reported thing.
  const groups = {}
  const ids = { post: [], comment: [], profile: [], story: [], message: [], event_message: [] }
  for (const r of reports.data) {
    const kind = kindOf(r)
    if (!kind) continue
    const id = r[KIND_COL[kind]]
    const key = kind + ':' + id
    if (!groups[key]) {
      groups[key] = { reps: 0, reasons: [], last: r.created_at }
      ids[kind].push(id)
    }
    const g = groups[key]
    g.reps++
    if (r.reason && !g.reasons.includes(r.reason)) g.reasons.push(r.reason)
    if (r.created_at > g.last) g.last = r.created_at
  }

  const [comments, stories, dms, chats, reportedProfiles] = await Promise.all([
    whereIn('comment_view', 'id, post_id, user_id, body, created_at, username, full_name, avatar_url', 'id', ids.comment),
    whereIn('stories', 'id, author_id, url, kind, event_id, created_at', 'id', ids.story),
    whereIn('messages', 'id, sender_id, body, created_at', 'id', ids.message),
    whereIn('event_messages', 'id, event_id, user_id, body, channel, created_at', 'id', ids.event_message),
    whereIn('profiles', 'id, username, full_name, avatar_url, bio, city, created_at', 'id', ids.profile),
  ])
  error = firstError(comments, stories, dms, chats, reportedProfiles)
  if (error) return { error }
  const posts = await whereIn('post_view', POST_COLS, 'id', [...ids.post, ...comments.data.map((c) => c.post_id)])
  if (posts.error) return { error: posts.error }
  const postById = Object.fromEntries([...posts.data, ...pending.data].map((p) => [p.id, p]))

  // Who made each story and message, and which wedding a story or chat message is in.
  const makers = [...stories.data.map((x) => x.author_id), ...dms.data.map((x) => x.sender_id), ...chats.data.map((x) => x.user_id)]
  const weddingIds = [...stories.data.map((x) => x.event_id), ...chats.data.map((x) => x.event_id)].filter(Boolean)
  const [people, weddings] = await Promise.all([
    whereIn('profiles', 'id, username, full_name, avatar_url', 'id', makers),
    whereIn('events', 'id, title', 'id', weddingIds),
  ])
  error = firstError(people, weddings)
  if (error) return { error }
  const personById = Object.fromEntries([...people.data, ...reportedProfiles.data].map((p) => [p.id, p]))
  const titleById = Object.fromEntries(weddings.data.map((w) => [w.id, w.title]))
  const who = (id) => person(personById[id] || {})

  const items = []
  const add = (kind, id, m) => {
    const g = groups[kind + ':' + id]
    items.push({
      id: kind[0] + ':' + id, target: kind, targetId: id, pending: false, ai: [null, 0, 'grey'],
      reps: g ? g.reps : 0, reasons: g ? g.reasons : [], why: null, at: ago(g ? g.last : m.ts), ts: g ? g.last : m.ts,
      ...m,
    })
  }
  const addPost = (p, g) => {
    // Already removed: nothing left to review.
    if (!p || p.status === 'rejected') return
    const img = cover(p)
    items.push({
      id: 'p:' + p.id, target: 'post', targetId: p.id, authorId: p.author_id, pending: p.status === 'pending',
      type: typeOfPost(p), img, text: img ? undefined : p.caption || '—', who: person(p), where: whereOfPost(p),
      ai: [null, 0, 'grey'], reps: g ? g.reps : 0, reasons: g ? g.reasons : [],
      why: !g && p.status === 'pending' ? 'Waiting for approval before it shows in the wedding' : null,
      at: ago(g ? g.last : p.created_at), ts: g ? g.last : p.created_at, capLabel: 'Caption', cap: p.caption || '—',
    })
  }
  const seen = new Set()
  for (const id of ids.post) {
    seen.add(id)
    addPost(postById[id], groups['post:' + id])
  }
  for (const p of pending.data) if (!seen.has(p.id)) addPost(p, null)
  for (const c of comments.data) {
    const parent = postById[c.post_id]
    add('comment', c.id, {
      authorId: c.user_id, type: 'Comment', img: '', text: c.body, who: person(c), where: parent ? whereOfPost(parent) : '—', ts: c.created_at,
      capLabel: 'On', cap: parent ? person(parent).n + '’s post' + (parent.caption ? ': ' + parent.caption : '') : '—',
    })
  }
  for (const p of reportedProfiles.data) {
    add('profile', p.id, {
      authorId: p.id, type: 'Profile', img: p.avatar_url || '', text: p.bio || 'No bio', who: person(p), where: p.city || '—', ts: p.created_at,
      capLabel: 'Bio', cap: p.bio || '—',
    })
  }
  for (const x of stories.data) {
    const video = x.kind === 'video'
    add('story', x.id, {
      authorId: x.author_id, type: video ? 'Video story' : 'Story', img: video ? '' : x.url, text: video ? 'Video story: ' + x.url : undefined,
      who: who(x.author_id), where: x.event_id ? titleById[x.event_id] || 'A wedding' : 'Public', ts: x.created_at, capLabel: 'Story', cap: video ? x.url : '—',
    })
  }
  for (const x of dms.data) {
    add('message', x.id, {
      authorId: x.sender_id, type: 'Direct message', img: '', text: x.body || '—', who: who(x.sender_id), where: 'Direct messages', ts: x.created_at,
      capLabel: 'Message', cap: x.body || '—',
    })
  }
  for (const x of chats.data) {
    add('event_message', x.id, {
      authorId: x.user_id, type: 'Wedding chat', img: '', text: x.body, who: who(x.user_id),
      where: (titleById[x.event_id] || 'A wedding') + ' . #' + x.channel, ts: x.created_at, capLabel: 'Message', cap: x.body,
    })
  }

  // What we know about each person: posts removed before and when they joined.
  const authors = [...new Set(items.map((m) => m.authorId))]
  const [removed, profiles] = await Promise.all([
    whereIn('posts', 'author_id', 'author_id', authors, (q) => q.eq('status', 'rejected')),
    whereIn('profiles', 'id, created_at', 'id', authors),
  ])
  error = firstError(removed, profiles)
  if (error) return { error }
  const joined = Object.fromEntries(profiles.data.map((p) => [p.id, new Date(p.created_at).getFullYear()]))
  for (const m of items) {
    const n = removed.data.filter((r) => r.author_id === m.authorId).length
    m.about = (n ? n + (n === 1 ? ' post' : ' posts') + ' removed before.' : 'No problems before.') + (joined[m.authorId] ? ' On Mubarakan since ' + joined[m.authorId] + '.' : '')
  }

  items.sort((a, b) => (a.ts < b.ts ? 1 : -1))
  return { data: items }
}

/** Closes every open report on the item, as kept or removed. */
const closeReports = async (m, resolution) => {
  const { data } = await supabase.auth.getUser()
  return supabase
    .from('reports')
    .update({ resolved_at: new Date().toISOString(), resolved_by: data.user ? data.user.id : null, resolution })
    .eq(KIND_COL[m.target], m.targetId)
    .is('resolved_at', null)
}

/**
 * Remove: a post is rejected (the app shows it only to its author and, in a wedding, the hosts);
 * a comment, story or message is deleted (its reports go with it); a profile's account is
 * suspended, so it can no longer sign in.
 */
export async function removeItem(m) {
  const r = await removeOnly(m)
  if (!r.error) await logAction(m, 'removed')
  return r
}

async function removeOnly(m) {
  if (m.target === 'post') {
    const r = await supabase.from('posts').update({ status: 'rejected' }).eq('id', m.targetId)
    return r.error ? r : closeReports(m, 'removed')
  }
  if (m.target === 'profile') {
    const r = await supabase.rpc('admin_suspend_user', { p_user: m.targetId, p_on: true })
    return r.error ? r : closeReports(m, 'removed')
  }
  const table = { comment: 'comments', story: 'stories', message: 'messages', event_message: 'event_messages' }[m.target]
  return supabase.from(table).delete().eq('id', m.targetId)
}

/** Keep: a post waiting for approval is approved (the app tells its author); open reports close as kept. */
export async function keepItem(m) {
  if (m.pending) {
    const r = await supabase.from('posts').update({ status: 'approved' }).eq('id', m.targetId)
    if (r.error) return r
    if (!m.reps) return logAction(m, 'kept')
  }
  const r = await closeReports(m, 'kept')
  if (!r.error) await logAction(m, 'kept')
  return r
}

/** Records a decision for the day's totals. A failed write does not undo the decision. */
const logAction = async (m, action) => {
  await supabase.from('moderation_log').insert({ target: m.target, target_id: String(m.targetId), action })
  return { error: null }
}

/** How many items were reviewed and removed since midnight, by anyone on the team. */
export async function loadReviewToday() {
  const since = new Date()
  since.setHours(0, 0, 0, 0)
  const [all, removed] = await Promise.all([
    supabase.from('moderation_log').select('id', { count: 'exact', head: true }).gte('created_at', since.toISOString()),
    supabase.from('moderation_log').select('id', { count: 'exact', head: true }).gte('created_at', since.toISOString()).eq('action', 'removed'),
  ])
  const error = all.error || removed.error
  if (error) return { error }
  return { data: { reviewed: all.count || 0, removed: removed.count || 0 } }
}

/** Suspend an account, or lift the suspension. */
export const setSuspended = (userId, on) => supabase.rpc('admin_suspend_user', { p_user: userId, p_on: on })
export const isSuspended = (userId) => supabase.rpc('admin_is_suspended', { p_user: userId })
