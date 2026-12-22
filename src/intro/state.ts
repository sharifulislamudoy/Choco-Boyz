/** Plays when the site is opened on the home page, not when moving around inside it, and not for people who asked for less motion. */
export const playsIntro = location.pathname === '/' && !location.hash && !matchMedia('(prefers-reduced-motion: reduce)').matches

let finish = () => {}
/** Resolves when the film is over (at once if it does not play), so that heavy work can wait for it. */
export const afterIntro = new Promise<void>((resolve) => { finish = resolve })
export const introDone = () => finish()
if (!playsIntro) finish()
