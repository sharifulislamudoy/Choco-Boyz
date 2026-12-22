type Env = Record<string, string | undefined>

/** The public address: SITE_URL if set, else the project's main Vercel domain. */
export function siteUrl(env: Env = process.env): string {
  const url = env.SITE_URL?.trim() || env.VERCEL_PROJECT_PRODUCTION_URL?.trim() || 'https://choco-boyz.vercel.app'
  return (/^https?:\/\//.test(url) ? url : `https://${url}`).replace(/\/+$/, '')
}

/** Accepts the bare code or the whole <meta> tag that Search Console shows. */
export function googleCode(env: Env = process.env): string | null {
  const raw = env.GOOGLE_SITE_VERIFICATION?.trim() ?? ''
  const code = /content=["']([^"']+)["']/.exec(raw)?.[1] ?? raw.replace(/^google-site-verification=/, '')
  return /^[\w-]{10,100}$/.test(code) ? code : null
}

export const ABOUT = 'Choco Boyz is a group of friends who play cricket every Friday. Follow Choco Boyz cricket here: live scores, scorecards, player rankings and match photos.'

export const siteData = (site: string) => ({
  '@context': 'https://schema.org',
  '@graph': [
    { '@type': 'WebSite', '@id': `${site}/#website`, url: `${site}/`, name: 'Choco Boyz', alternateName: ['Choco Boyz Cricket', 'ChocoBoyz', 'চকো বয়েজ'], description: ABOUT, inLanguage: 'en', publisher: { '@id': `${site}/#team` } },
    { '@type': 'SportsTeam', '@id': `${site}/#team`, name: 'Choco Boyz', alternateName: ['Choco Boyz Cricket', 'ChocoBoyz', 'চকো বয়েজ'], sport: 'Cricket', url: `${site}/`, description: ABOUT, logo: `${site}/icon-512.png`, image: `${site}/og.jpg` },
  ],
})
/** JSON that is safe inside a <script> element. */
export const scriptJson = (x: unknown) => JSON.stringify(x).replace(/</g, '\\u003c')
