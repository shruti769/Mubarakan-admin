import { markTopUpPaid, reviewBusiness, reviewCampaign, setAdActive, setBusinessActive } from '../lib/data/business'
import { supabase } from '../lib/supabase'
import { setSuspended } from '../lib/data/review'
import { updateProfile, userEmail } from '../lib/data/users'
import { deleteWedding, downloadAlbum, remindGuests, setWeddingLocked, updateWedding } from '../lib/data/weddings'
import useAdmin from './useAdmin'

// Actions on users, weddings, businesses and ads, shared by list rows and detail pages.
export default function useActions() {
  const { setState, toast, ask } = useAdmin()

  // Users. `after` reloads the page once a change is saved.
  const userAction = (a, u, after) => {
    const run = {
      reset: async () => {
        const { data: email, error } = await userEmail(u.id)
        if (error) return toast('Could not send: ' + error.message)
        if (!email) return toast(u.name + ' has no email to send a reset link to')
        const r = await supabase.auth.resetPasswordForEmail(email)
        if (r.error) return toast('Could not send: ' + r.error.message)
        toast('Password reset link sent to ' + u.name)
      },
      verify: async () => {
        const on = !u.verified
        const { error } = await updateProfile(u.id, { verified: on })
        saved(error, u.name + (on ? ' is now verified' : ' is no longer verified'), after)
      },
      signout: () =>
        ask({
          title: 'Sign ' + u.name + ' out everywhere?', body: 'Every phone they use has to sign in again.', label: 'Sign out',
          then: async () => saved((await supabase.rpc('admin_sign_out_user', { p_user: u.id })).error, u.name + ' is signed out of every device', after),
        }),
      // A suspended account cannot sign in until the suspension is lifted.
      suspend: () =>
        ask({
          title: 'Suspend ' + u.name + '?', body: 'They are signed out everywhere and cannot sign in again until you lift it. Their posts stay up.', label: 'Suspend',
          then: async () => saved((await setSuspended(u.id, true)).error, u.name + ' is suspended', after),
        }),
      unsuspend: async () => saved((await setSuspended(u.id, false)).error, u.name + ' can sign in again', after),
      // At once, with no 14 day wait. Typing their username confirms it.
      del: () =>
        ask({
          title: 'Delete ' + u.name + '’s account?', body: 'Their profile, posts, comments, messages and follows are deleted now. This cannot be undone.',
          type: u.username || u.name, label: 'Delete account',
          then: async () => {
            const { error } = await supabase.rpc('admin_delete_user', { p_user: u.id })
            // Their photos and files go now rather than in tonight's clean up; it runs nightly anyway.
            if (!error) supabase.functions.invoke('purge-accounts').catch(() => {})
            saved(error, u.name + '’s account is deleted', after)
          },
        }),
    }
    run[a]()
  }

  // A privacy switch on a user's profile: allow_downloads or show_in_explore.
  const userSetting = async (u, patch, msg, after) => saved((await updateProfile(u.id, patch)).error, msg, after)

  // Weddings.
  const weddingAction = (a, w, after) => {
    const run = {
      remind: () =>
        ask({
          title: 'Remind ' + w.name + '’s guests?', body: 'Guests who joined but have not replied get the invite again, in the app and as a push.', label: 'Send reminder',
          then: async () => {
            const { data, error } = await remindGuests(w.id)
            if (error) return toast('Could not send: ' + error.message)
            toast(data ? 'Reminder sent to ' + data + (data === 1 ? ' guest' : ' guests') : 'Every guest has already replied')
          },
        }),
      zip: async () => {
        toast('Preparing ' + w.name + '’s photos…')
        const { data, error } = await downloadAlbum(w)
        if (error) return toast('Could not download: ' + error.message)
        if (!data.saved && !data.failed) return toast(w.name + ' has no photos yet')
        toast('Downloaded ' + data.saved + (data.saved === 1 ? ' file' : ' files') + (data.failed ? '. ' + data.failed + ' could not be fetched.' : ''))
      },
      // While locked nobody joins and nothing new is posted; what is there stays.
      lock: () =>
        ask({
          title: 'Lock ' + w.name + '?', body: 'Nobody new can join, and no new photos, stories or chat messages go in. Everything already there stays.', label: 'Lock wedding',
          then: async () => saved((await setWeddingLocked(w.id, true)).error, w.name + ' is locked', after),
        }),
      unlock: async () => saved((await setWeddingLocked(w.id, false)).error, w.name + ' is unlocked', after),
      del: () =>
        ask({
          title: 'Delete ' + w.name + '?', body: 'Every photo, message and guest list is deleted. Guests lose their memories.', type: w.code, label: 'Delete wedding',
          then: async () => saved((await deleteWedding(w.id)).error, w.name + ' deleted', after),
        }),
    }
    run[a]()
  }

  // A setting on a wedding: privacy or allow_downloads.
  const weddingSetting = async (w, patch, msg, after) => saved((await updateWedding(w.id, patch)).error, msg, after)

  // `after` reloads the page's data once a change is saved.
  const saved = (error, msg, after) => {
    if (error) return toast('Could not save: ' + (error.message || error))
    toast(msg)
    if (after) after()
  }

  const businessAction = (a, b, after) => {
    const run = {
      // Only businesses run from the app go through approval; hand added ones are shown as they are.
      approve: () =>
        !b.app
          ? toast(b.name + ' was added here, so it needs no approval')
          : ask({
              title: 'Approve ' + b.name + '?', body: 'Their profile goes live in the vendor directory and couples can send them quote requests.', label: 'Approve',
              then: async () => saved((await reviewBusiness(b.id, true)).error, b.name + ' is approved', after),
            }),
      reject: () =>
        ask({
          title: 'Send ' + b.name + ' back?', body: 'They see your reason in the app, fix their profile and submit it again.', label: 'Send back',
          input: 'What needs to change, for example: the proof of address is unreadable.',
          then: async (reason) => saved((await reviewBusiness(b.id, false, reason)).error, b.name + ' was sent back', after),
        }),
      verify: () => run.approve(),
      ad: () => setState({ modal: { biz: b.name, head: '', cities: b.city && b.city !== '—' ? [b.city] : [], after } }),
      suspend: () =>
        b.active
          ? ask({ title: 'Suspend ' + b.name + '?', body: 'Their profile and ads are hidden until you turn them back on.', label: 'Suspend', then: async () => saved((await setBusinessActive(b, false)).error, b.name + ' suspended', after) })
          : setBusinessActive(b, true).then((r) => saved(r.error, b.name + ' is shown in the app again', after)),
    }
    run[a]()
  }

  const togglePaused = (ad, message, after) => {
    const paused = !ad.active
    setAdActive(ad.id, paused).then((r) => saved(r.error, message(paused), after))
  }

  // There is no separate "ended" state in the backend: ending an ad stops it showing, like a pause.
  const endAd = (body, ad, after) =>
    ask({ title: 'End this ad?', body, label: 'End ad', then: async () => saved((await setAdActive(ad.id, false)).error, 'Ad ended', after) })

  // Ads businesses make in the app wait here for approval.
  const campaignAction = (a, c, after) => {
    if (a === 'approve') {
      return ask({ title: 'Approve this ad?', body: c.biz + '’s ad goes live now and spends from their wallet.', label: 'Approve', then: async () => saved((await reviewCampaign(c.id, true)).error, c.biz + '’s ad is live', after) })
    }
    ask({
      title: 'Send this ad back?', body: c.biz + ' sees your reason in the app and can edit the ad.', label: 'Send back', input: 'What needs to change, for example: the headline makes a claim we can’t check.',
      then: async (reason) => saved((await reviewCampaign(c.id, false, reason)).error, c.biz + '’s ad was sent back', after),
    })
  }

  // A wallet top-up waiting for payment.
  const markPaid = (p, after) =>
    ask({
      title: 'Mark ' + p.amt + ' as paid?', body: 'Only once the money from ' + p.biz + ' has arrived (' + p.method + '). It is added to their ad wallet.', label: 'Mark as paid',
      then: async () => saved((await markTopUpPaid(p.id)).error, p.amt + ' added to ' + p.biz + '’s wallet', after),
    })

  return { userAction, userSetting, weddingAction, weddingSetting, businessAction, campaignAction, markPaid, togglePaused, endAd }
}
