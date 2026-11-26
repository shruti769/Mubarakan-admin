import DataList from '../components/list/DataList'
import { face } from '../data/images'
import useActions from '../hooks/useActions'
import useAdmin from '../hooks/useAdmin'
import useNavigation from '../hooks/useNavigation'
import { fmtNum } from '../lib/data/core'
import { setSuspended } from '../lib/data/review'
import { exportUsers, loadUsers, userEmail } from '../lib/data/users'
import { supabase } from '../lib/supabase'
import useLoad from '../lib/useLoad'

export default function Users() {
  const { toast, ask } = useAdmin()
  const { open } = useNavigation()
  const { userAction } = useActions()
  const { data, error, reload } = useLoad(loadUsers, [])
  const rows = data ? data.rows : []

  // Sends a reset link to each selected account that has an email.
  const resetMany = async (ids) => {
    let sent = 0
    for (const id of ids) {
      const { data: email } = await userEmail(id)
      if (email && !(await supabase.auth.resetPasswordForEmail(email)).error) sent++
    }
    toast('Password reset sent to ' + sent + (sent === 1 ? ' user' : ' users'))
  }

  const exportMany = async (ids) => {
    const picked = rows.filter((r) => ids.includes(r.id))
    const { error: err } = await exportUsers(picked)
    toast(err ? 'Could not export: ' + err.message : 'Exported ' + picked.length + (picked.length === 1 ? ' user' : ' users'))
  }

  const suspendMany = (ids) =>
    ask({
      title: 'Suspend ' + ids.length + (ids.length === 1 ? ' user?' : ' users?'),
      body: 'They are signed out everywhere and cannot sign in again until you lift it. Their posts stay up.',
      label: 'Suspend',
      then: async () => {
        let done = 0
        for (const id of ids) if (!(await setSuspended(id, true)).error) done++
        toast(done + (done === 1 ? ' user is' : ' users are') + ' suspended' + (done < ids.length ? '. ' + (ids.length - done) + ' could not be.' : ''))
        reload()
      },
    })

  return (
    <DataList
      listKey="users"
      cfg={{
        sub: error ? 'Could not load users: ' + error : 'Everyone with a Mubarakan account.', noun: 'users', one: 'user', ph: 'Search by name or username',
        rows, search: (r) => r.name + r.handle + r.city,
        // When someone last opened the app is not recorded in the backend.
        stats: [['Total users', data ? fmtNum(rows.length) : '—', ''], ['Joined today', data ? fmtNum(data.joinedToday) : '—', ''], ['Opened the app today', '—', ''], ['Suspended', data ? fmtNum(data.suspended) : '—', '']],
        cols: [
          { key: 'name', label: 'Name', type: 'person', w: '2fr', sort: (r) => r.name, value: (r) => [r.name, r.handle, face(r.img, 96), 1] },
          { key: 'type', label: 'Type', type: 'text', w: '.9fr', sort: (r) => r.type, value: (r) => r.type },
          { key: 'city', label: 'City', type: 'text', w: '.9fr', sort: (r) => r.city, value: (r) => r.city },
          { key: 'joined', label: 'Joined', type: 'text', w: '1fr', sort: (r) => r.age, value: (r) => r.joined },
          { key: 'followers', label: 'Followers', type: 'num', w: '.8fr', sort: (r) => r.followersN, value: (r) => r.followers },
          { key: 'st', label: 'Status', type: 'pill', w: '.9fr', sort: (r) => r.st[0], value: (r) => r.st },
        ],
        bulk: [
          { label: 'Send password reset', run: resetMany },
          { label: 'Export', run: exportMany },
          { label: 'Suspend', run: suspendMany, danger: 1 },
        ],
        menu: (r) => [
          { label: 'Open profile', run: () => open('user', r.id) },
          { label: 'Send password reset', run: () => userAction('reset', r, reload) },
          { label: 'Suspend', run: () => userAction('suspend', r, reload) },
          { label: 'Delete account', run: () => userAction('del', r, reload), danger: 1 },
        ],
        open: (r) => open('user', r.id),
      }}
    />
  )
}
