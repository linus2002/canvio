import { linkedin, linkedinLogin } from './linkedin.mjs'
import { facebook, instagram, meta } from './meta.mjs'
import { pinterest, pinterestLogin } from './pinterest.mjs'
import { tiktok, tiktokLogin } from './tiktok.mjs'
import { x, xLogin } from './x.mjs'
import { youtube, youtubeLogin } from './youtube.mjs'

/**
 * A new platform is one more file with the same parts:
 *   login     { settings, scopes, authorize, connect, refresh?, revoke?, check, fail }
 *   platform  { advance, numbers, accountNumbers, choices? }
 * `advance` does the next piece of work and says when to come back, or that the platform confirmed the post.
 */
export const LOGINS = { meta, tiktok: tiktokLogin, linkedin: linkedinLogin, pinterest: pinterestLogin, youtube: youtubeLogin, x: xLogin }
export const POSTS = { facebook, instagram, tiktok, linkedin, pinterest, youtube, x }
