import { expect, it } from 'vitest'
import { plain } from '@/services/problems'

it('error reports leave out titles, file names and addresses', () => {
  const out = plain('Error: "Secret merger plan" failed at https://canvio.example/s/AbCdEf123?x=1 and blob:https://canvio.example/123\n    at f (https://canvio.example/assets/index-abc.js:12:345)')
  for (const s of ['Secret', 'AbCdEf123', 'canvio.example']) expect(out).not.toContain(s)
  expect(out).toContain('/assets/index-abc.js:12:345')
})
