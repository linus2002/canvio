/* What may be used, and on which terms. Anything that is not in this list is left out of the results. */

/** `credit`: the maker has to be named wherever the work is shown. */
const KNOWN = {
  MIT: { name: 'MIT licence', credit: false }, 'Apache-2.0': { name: 'Apache licence 2.0', credit: false }, ISC: { name: 'ISC licence', credit: false },
  'BSD-3-Clause': { name: 'BSD licence', credit: false }, 'BSD-2-Clause': { name: 'BSD licence', credit: false }, 'OFL-1.1': { name: 'Open Font License', credit: false },
  'CC0-1.0': { name: 'CC0, public domain', credit: false }, Unlicense: { name: 'Unlicense, public domain', credit: false },
  'CC-BY-4.0': { name: 'CC BY 4.0', credit: true }, 'CC-BY-3.0': { name: 'CC BY 3.0', credit: true },
}
/** Share-alike, non-commercial and copyleft terms would reach into people's own designs. */
export const licenceOf = (spdx, url = '') => { const k = KNOWN[spdx]; return k ? { ...k, url: /^https:\/\//.test(url) ? url : '' } : null }

export const STOCK = {
  unsplash: { name: 'Unsplash licence', url: 'https://unsplash.com/license', credit: true },
  pexels: { name: 'Pexels licence', url: 'https://www.pexels.com/license/', credit: true },
  nasa: { name: 'NASA media guidelines', url: 'https://www.nasa.gov/nasa-brand-center/images-and-media/', credit: true },
  pixabay: { name: 'Pixabay content licence', url: 'https://pixabay.com/service/license-summary/', credit: false },
}

/** Licences as Openverse names them. The others it knows would bind the whole design. */
export const ccOf = (id, version, url) => (id === 'cc0' ? { name: 'CC0, public domain', url, credit: false } : id === 'pdm' ? { name: 'Public domain', url, credit: false } : id === 'by' ? { name: `CC BY ${version}`, url, credit: true } : null)
