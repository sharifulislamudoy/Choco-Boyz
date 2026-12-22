/** First parts of a Facebook address that are pages of Facebook itself, not somebody's username. */
const NOT_A_NAME = new Set(['share', 'groups', 'pages', 'photo', 'photos', 'photo.php', 'watch', 'reel', 'reels', 'stories', 'story.php', 'permalink.php', 'events', 'marketplace', 'login', 'login.php', 'home.php', 'friends', 'messages', 'hashtag', 'search', 'media', 'public', 'p', 'l.php'])

const title = (words: string[]) => words.map((w) => w[0]!.toUpperCase() + w.slice(1)).join(' ').slice(0, 40).trim()

/**
 * Reads a pasted profile link, also from inside a shared sentence.
 * Facebook gives an app no name or photo for a link, so the name is only a guess from the address itself, or '' when it holds none.
 */
export function readFacebookLink(text: string): { url: string; name: string } | null {
  const found = /(?<![\w.-])(?:https?:\/\/)?(?:[\w-]+\.)*(?:facebook\.com|fb\.com|fb\.me)\/[^\s<>"']+/i.exec(text)?.[0]
  if (!found) return null
  let link: URL
  try { link = new URL(/^https?:/i.test(found) ? found : `https://${found}`) } catch { return null }
  if (!/^(?:[\w-]+\.)*(?:facebook\.com|fb\.com|fb\.me)$/i.test(link.hostname)) return null
  link.protocol = 'https:'
  const words = (s: string | undefined) => {
    let plain = s ?? ''
    try { plain = decodeURIComponent(plain) } catch { /* keep it as it came */ }
    return plain.split(/[^\p{L}\p{M}]+/u).filter(Boolean)
  }
  const [first = '', second] = link.pathname.split('/').filter(Boolean)
  const people = first.toLowerCase() === 'people'
  if (people) return { url: link.href, name: title(words(second)) }
  const none = first.toLowerCase() === 'profile.php' || NOT_A_NAME.has(first.toLowerCase())
  return { url: link.href, name: none ? '' : title(words(first)) }
}
