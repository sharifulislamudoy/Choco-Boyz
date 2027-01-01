import { create } from 'zustand'
import { api } from './sync'

/** Total visits, once the server has answered. */
export const useVisits = create<{ total: number | null }>()(() => ({ total: null }))

/** Once per opening of the site, repeat visits included. Without a server or internet there is simply no number. */
export async function recordVisit() {
  try {
    const { count } = await api<{ count: number }>('/visits', { method: 'POST', json: { page: location.pathname } })
    if (count > 0) useVisits.setState({ total: count })
  } catch { /* the number is only decoration */ }
}
