import type { DocumentSettings } from '@/types'

/** Ready-made documents. All text and layouts were written for CANVIO; people and companies in them are made up. */
export interface Sample { id: string; name: string; group: string; html: string; settings: Partial<DocumentSettings> }

const s = (style: string, text: string) => `<span style="${style}">${text}</span>`
const ink = (color: string, text: string) => s(`color: ${color}`, text)
const face = (family: string, size: number, color: string, text: string) => s(`color: ${color}; font-family: ${family}; font-size: ${size}pt`, text)
const p = (text: string, attrs = '') => `<p${attrs}>${text}</p>`
const title = (text: string) => `<p data-variant="title">${text}</p>`
const sub = (text: string) => `<p data-variant="subtitle">${text}</p>`
const lead = (text: string) => `<p data-variant="lead">${text}</p>`
const small = (text: string) => `<p data-variant="caption">${text}</p>`
const h1 = (t: string) => `<h1>${t}</h1>`, h2 = (t: string) => `<h2>${t}</h2>`, h3 = (t: string) => `<h3>${t}</h3>`
const list = (items: string[], tag = 'ul') => `<${tag}>${items.map((i) => `<li><p>${i}</p></li>`).join('')}</${tag}>`
const right = ' style="text-align: right"', center = ' style="text-align: center"'
const BREAK = '<div data-page-break="" class="doc-break"></div>'
const gap = (points: number) => `<p data-after="${points}" style="padding-bottom: ${points}pt"><span style="font-size: 4pt"> </span></p>`

type Cell = string | { html: string; fill?: string; head?: boolean; span?: number }
/** Column widths are in pixels and add up to the width of the text. */
function table(look: 'grid' | 'lines' | 'none', widths: number[], rows: Cell[][], heading = false): string {
  const body = rows.map((r, n) => {
    let col = 0
    return `<tr>${r.map((c) => {
      const o = typeof c === 'string' ? { html: c } : c
      const span = o.span ?? 1, w = widths.slice(col, col + span)
      col += span
      const tag = o.head || (heading && n === 0) ? 'th' : 'td'
      return `<${tag}${span > 1 ? ` colspan="${span}"` : ''} colwidth="${w.join(',')}"${o.fill ? ` data-fill="" style="background-color: ${o.fill}"` : ''}>${/^<(p|h\d|ul|ol|table)/.test(o.html) ? o.html : p(o.html)}</${tag}>`
    }).join('')}</tr>`
  }).join('')
  return `<table data-look="${look}"><colgroup>${widths.map((w) => `<col style="width: ${w}px">`).join('')}</colgroup><tbody>${body}</tbody></table>`
}

const notes: Sample = {
  id: 'doc-notes', name: 'Meeting notes', group: 'Documents', settings: { footer: 'Meeting notes', numbers: 'right' },
  html: title('Website relaunch') + sub('Weekly meeting, Tuesday 10:00 to 10:45')
    + table('none', [120, 507], [[`<p><strong>Present</strong></p>`, 'Imani, Tomas, Ravi, Sofia'], [`<p><strong>Notes by</strong></p>`, 'Sofia'], [`<p><strong>Goal</strong></p>`, 'Agree what has to be ready before we show the new site to customers']])
    + h2('What we talked about') + list(['<strong>Home page.</strong> The new opening text is shorter and tests well. Ravi will try one version without the video.', '<strong>Shop.</strong> Search is quick now, but the filters are hard to find on a phone.', '<strong>Old links.</strong> About forty pages still need a new address, so nobody lands on an error page.'])
    + h2('Decisions') + list(['We show the site to ten customers before the end of the month.', 'The blog moves over later. It does not hold up the launch.'], 'ol')
    + h2('Who does what') + table('lines', [320, 157, 150], [['Task', 'Who', 'By'], ['Move the filters to the top on phones', 'Ravi', 'Friday'], ['List the old pages and their new addresses', 'Tomas', 'Monday'], ['Invite ten customers and plan the calls', 'Imani', 'Wednesday']], true)
    + h2('Next time') + p('Tuesday 10:00, same room. We start with the first customer reactions.'),
}

const guide: Sample = {
  id: 'doc-guide', name: 'How-to guide', group: 'Documents', settings: { header: 'Reading corner guide', headerAlign: 'right', numbers: 'center', cleanFirst: true },
  html: `<p data-variant="title">${face('Playfair Display', 32, '#1f4e5f', '<strong>Set up a reading corner</strong>')}</p>` + lead('A quiet spot, good light and a handful of books are all you need. This guide takes you through it in one afternoon.')
    + h2(ink('#1f4e5f', 'What you need')) + list(['A chair you can sit in for an hour', 'A lamp with a warm bulb, ideally one you can turn', 'A low shelf or a sturdy crate', 'Eight to twelve books, and room for more'])
    + h2(ink('#1f4e5f', 'Step by step'))
    + list(['<strong>Pick the place.</strong> Look for a corner that people do not walk through. Near a window is nice, but keep books out of direct sun.', '<strong>Place the lamp.</strong> The light should come over your shoulder and fall on the page, not in your eyes.', '<strong>Fill the shelf.</strong> Show a few covers instead of only the spines. It makes choosing easier, above all for children.', '<strong>Make it yours.</strong> Add a blanket, a plant or a small table for tea.'], 'ol')
    + table('grid', [627], [[{ fill: '#e4f1f4', html: p('<strong>Good to know</strong>') + p('Swap a few books every month. A shelf that changes gets used far more than one that stays the same.') }]])
    + h2(ink('#1f4e5f', 'Keep it going')) + p('Agree on a moment in the day, such as twenty minutes after dinner. Leave a notebook on the shelf, and let everyone write one line about what they read.'),
}

const letter: Sample = {
  id: 'doc-letter', name: 'Business letter', group: 'Letters', settings: { margins: { top: 20, right: 24, bottom: 20, left: 24 }, footer: 'Harbour & Pine Studio  ·  12 Quay Street  ·  hello@example.com', footerAlign: 'center' },
  html: table('none', [330, 282], [[p(face('DM Serif Display', 21, '#24483e', 'Harbour &amp; Pine')) + small('Interior studio'), `<p style="text-align: right">12 Quay Street<br>Portside 4021<br>hello@example.com</p>`]])
    + '<hr>' + gap(4) + p('Ms A. Okafor<br>Lantern Books<br>8 Mill Lane<br>Portside 4019') + p('14 March')
    + p('<strong>Your new reading room</strong>') + p('Dear Ms Okafor,')
    + p('Thank you for showing us around Lantern Books last week. We loved the tall windows and the old counter, and we would be glad to help you turn the back room into a place where people want to stay.')
    + p('We suggest starting with the light and the seating. Both make a large difference, and neither means closing the shop. The shelves can follow in the summer, when it is quieter.')
    + p('With this letter you will find a first sketch and a price for each part. Shall we go through them together? I can come by on Thursday or Friday morning.')
    + p('Kind regards,') + gap(26) + p('<strong>Elena Marsh</strong><br>Harbour &amp; Pine Studio'),
}

const cover: Sample = {
  id: 'doc-cover', name: 'Cover letter', group: 'Letters', settings: { margins: { top: 22, right: 26, bottom: 22, left: 26 } },
  html: `<p data-variant="title">${face('Montserrat', 26, '#4b00a8', '<strong>Daniel Reyes</strong>')}</p>` + sub('Event coordinator') + small('daniel.reyes@example.com  ·  Riverton') + '<hr>'
    + p('Dear hiring team,')
    + p('When I read that you are looking for someone to run the summer programme, I thought of the street festival I organised last year: three stages, sixty volunteers and one very sudden thunderstorm. We were playing again within the hour.')
    + p('That is what I like about this work. Plans matter, and so does staying calm when they change. In my current job at the Riverton community centre I plan around forty events a year, from small workshops to open days with two thousand visitors.')
    + p('Three things I would bring:')
    + list(['Clear schedules that volunteers and suppliers can follow without calling me', 'Careful budgets: the last six events all stayed within theirs', 'Good contacts with local bands, caterers and the city'])
    + p('I would love to hear what you have in mind for next summer, and I am happy to come by for a talk.') + p('Kind regards,') + gap(14) + p('Daniel Reyes'),
}

const figure = (n: string, t: string, fill: string, color: string) => ({ fill, html: p(face('Space Grotesk', 22, color, `<strong>${n}</strong>`)) + p(s(`color: ${color}; font-size: 9pt`, t)) })
const report: Sample = {
  id: 'doc-report', name: 'Quarterly report', group: 'Reports', settings: { header: 'Second quarter report', footer: 'Northfield Cycles', numbers: 'right', cleanFirst: true },
  html: small(ink('#a000e8', '<strong>Northfield Cycles</strong>')) + title('A quarter of steady growth') + sub('Results from April to June')
    + table('none', [209, 209, 209], [[figure('+14%', 'More bikes sold than last year', '#4b00a8', '#ffffff'), figure('9 days', 'Average repair time, down from 13', '#f2e6ff', '#4b00a8'), figure('4.7 of 5', 'Customer rating over the quarter', '#ffe3f6', '#8a0f66')]])
    + lead('We sold more, repaired faster and opened a second workshop. Costs went up as well, mainly because parts became more expensive.')
    + h1('Sales') + p('City bikes were again the largest group. Cargo bikes grew the most, helped by the new test track behind the shop: one in three people who took a test ride bought a bike within a month.')
    + table('lines', [237, 130, 130, 130], [['Type', `<p${right}>Last year</p>`, `<p${right}>This year</p>`, `<p${right}>Change</p>`], ['City bikes', `<p${right}>412</p>`, `<p${right}>448</p>`, `<p${right}>+9%</p>`], ['Cargo bikes', `<p${right}>96</p>`, `<p${right}>141</p>`, `<p${right}>+47%</p>`], ['Children’s bikes', `<p${right}>173</p>`, `<p${right}>187</p>`, `<p${right}>+8%</p>`], ['<strong>Total</strong>', `<p${right}><strong>681</strong></p>`, `<p${right}><strong>776</strong></p>`, `<p${right}><strong>+14%</strong></p>`]], true)
    + h1('Workshop') + p('The second workshop opened on 6 May. Since then the waiting time has dropped from thirteen days to nine. We expect to reach seven days in the autumn, once the two new mechanics have finished their training.')
    + h2('What slowed us down') + list(['Brake parts arrived three weeks late in April.', 'The booking page did not show the new workshop until the end of May.', 'Two weekends were understaffed because of illness.'])
    + h1('Costs') + p('Parts cost 11% more than a year ago. We raised repair prices by 4% in June and took over the rest ourselves. Rent and energy stayed within the plan.')
    + '<blockquote>' + p('“I dropped my bike off on Monday and was riding again on Thursday. That used to take two weeks.”') + small('A customer, in our June survey') + '</blockquote>'
    + h1('Plans for the next quarter') + list(['Let people book a repair at either workshop, and see the waiting time before they choose', 'Add a second evening each week for test rides', 'Agree fixed prices with two suppliers of brake parts'], 'ol')
    + p('We will report on these three points in October.'),
}

const resume: Sample = {
  id: 'doc-resume', name: 'Two-column resume', group: 'Resumes', settings: { margins: { top: 14, right: 14, bottom: 14, left: 14 } },
  html: table('none', [226, 462], [[
    { fill: '#26324a', html: p(face('Montserrat', 21, '#ffffff', '<strong>Maya Lindqvist</strong>')) + p(ink('#c9d3ea', 'Product designer')) + gap(10)
      + p(ink('#ffffff', '<strong>Contact</strong>')) + p(s('color: #dfe5f3; font-size: 9.5pt', 'maya@example.com<br>+00 555 0142<br>Gothenburg')) + gap(6)
      + p(ink('#ffffff', '<strong>Skills</strong>')) + p(s('color: #dfe5f3; font-size: 9.5pt', 'Interface design<br>Prototypes<br>User interviews<br>Design systems<br>Workshops')) + gap(6)
      + p(ink('#ffffff', '<strong>Languages</strong>')) + p(s('color: #dfe5f3; font-size: 9.5pt', 'Swedish, native<br>English, fluent<br>German, good')) + gap(6)
      + p(ink('#ffffff', '<strong>Education</strong>')) + p(s('color: #dfe5f3; font-size: 9.5pt', 'Interaction design, MA<br>Coast University<br>2014 to 2016')) + gap(150) },
    { fill: '#ffffff', html: h2(ink('#26324a', 'Profile')) + p('Designer with nine years of experience in health and travel apps. I like problems with many rules and people who have little time, and I test early and often.')
      + h2(ink('#26324a', 'Experience'))
      + h3('Lead designer, Fjord Health') + small('2021 to now') + list(['Led the redesign of an app that 300,000 patients use every month', 'Cut the time to book a visit from four minutes to ninety seconds', 'Set up a design system for five teams'])
      + h3('Product designer, Waypoint Travel') + small('2017 to 2021') + list(['Designed the search and booking of train journeys in six countries', 'Ran weekly tests with travellers at the station'])
      + h3('Junior designer, Studio Alm') + small('2016 to 2017') + list(['Made websites and small apps for museums and schools'])
      + h2(ink('#26324a', 'Also')) + p('Teaches an evening class on prototypes, and speaks at local design meetings.') },
  ]]),
}
const classic: Sample = {
  id: 'doc-resume-classic', name: 'Classic resume', group: 'Resumes', settings: { margins: { top: 20, right: 24, bottom: 20, left: 24 } },
  html: `<p${center}>${face('Playfair Display', 26, '#2a2a2a', '<strong>Owen Achebe</strong>')}</p>` + `<p${center} data-after="4">owen.achebe@example.com  ·  +00 555 0177  ·  Leeds</p>` + '<hr>'
    + h2(face('Playfair Display', 15, '#7a3b2e', 'Experience'))
    + table('none', [440, 172], [['<strong>Head chef, The Copper Pot</strong>', `<p${right}>2019 to now</p>`]]) + list(['Run a kitchen of eight and a menu that follows the seasons', 'Brought food waste down by a third in one year', 'Trained four apprentices, who all found work in good kitchens'])
    + table('none', [440, 172], [['<strong>Sous chef, Saltmarsh</strong>', `<p${right}>2015 to 2019</p>`]]) + list(['Planned the daily fish menu with boats from the harbour', 'Ran the kitchen two evenings a week'])
    + h2(face('Playfair Display', 15, '#7a3b2e', 'Training')) + p('Professional cookery, Northern Catering College, 2012 to 2014') + p('Food safety, level 3, renewed in 2024')
    + h2(face('Playfair Display', 15, '#7a3b2e', 'What I am good at')) + p('Menu planning, buying, bread and pastry, teaching, keeping calm on a full Saturday night')
    + h2(face('Playfair Display', 15, '#7a3b2e', 'References')) + p('Happily given when you ask.'),
}

const proposal: Sample = {
  id: 'doc-proposal', name: 'Project proposal', group: 'Proposals', settings: { header: 'Proposal for Willow Primary School', footer: 'Greenhand Gardens', numbers: 'right', cleanFirst: true },
  html: table('none', [627], [[{ fill: '#1f4d3a', html: gap(130) + p(face('DM Serif Display', 38, '#ffffff', 'A garden to learn in')) + p(s('color: #cfe8d8; font-size: 14pt', 'Proposal for Willow Primary School')) + gap(150) + p(ink('#ffffff', '<strong>Greenhand Gardens</strong><br>April')) + gap(10) }]])
    + BREAK + h1(ink('#1f4d3a', 'The idea')) + lead('Turn the paved yard behind the school into a garden where children grow food, see insects and can sit in the shade.')
    + p('The yard is 340 square metres. In summer it is too hot to use, and in the rain the water stays for days. Plants, soil and a few trees solve both. Teachers also get a place for lessons outside, close to the classrooms.')
    + h1(ink('#1f4d3a', 'What we will do')) + list(['Take out two thirds of the paving and improve the soil', 'Build six raised beds, one for each class', 'Plant five trees and a hedge with flowers and berries', 'Place a round bench for thirty children', 'Show teachers how to use and look after the garden'])
    + h1(ink('#1f4d3a', 'Planning')) + table('lines', [150, 477], [['When', 'What'], ['May', 'Final drawing, together with two teachers and the pupils’ council'], ['July', 'Paving out, soil and beds in, during the summer holidays'], ['September', 'Bench and beds ready for the first lessons'], ['November', 'Trees and hedge, when it is the best time to plant']], true)
    + BREAK + h1(ink('#1f4d3a', 'Price')) + table('lines', [447, 180], [['Part', `<p${right}>Price</p>`], ['Design and planning', `<p${right}>1,800</p>`], ['Paving, soil and raised beds', `<p${right}>9,400</p>`], ['Bench', `<p${right}>2,600</p>`], ['Trees, hedge and plants', `<p${right}>3,100</p>`], ['Two training afternoons', `<p${right}>600</p>`], [{ html: '<strong>Total</strong>', fill: '#e6f2ea' }, { html: `<p${right}><strong>17,500</strong></p>`, fill: '#e6f2ea' }]], true)
    + small('Prices are without tax and hold until the end of June.')
    + h1(ink('#1f4d3a', 'Next step')) + p('If you like the plan, sign below and send this page back. We will call you within two days to choose a date for the first meeting.')
    + gap(22) + table('none', [313, 314], [['Name and date<br>..............................................', 'Signature<br>..............................................']]),
}

const panel = 290
const brochure: Sample = {
  id: 'doc-brochure', name: 'Walking tour brochure', group: 'Brochures', settings: { orientation: 'landscape', margins: { top: 12, right: 12, bottom: 12, left: 12 } },
  html: table('none', [panel + 163, panel - 1, panel - 1], [[
    { fill: '#ffd9b8', html: gap(26) + p(face('Abril Fatface', 38, '#7b2d12', 'Old Town on foot')) + p(s('color: #7b2d12; font-size: 14pt', 'Two hours, nine stops and one very good bakery')) + gap(80) + p(ink('#7b2d12', '<strong>Every Saturday and Sunday</strong><br>Start: 10:00 at the clock tower')) + p(ink('#7b2d12', 'No need to book. Just turn up.')) + gap(110) },
    { fill: '#fff6ee', html: h2(ink('#b4451f', 'The route')) + list(['Clock tower', 'Glassmakers’ Row', 'The hidden courtyard', 'Mill bridge', 'Weaver’s house', 'Fish steps', 'Bakery with the blue door', 'City wall', 'Lookout over the river'], 'ol') + h3('Good to know') + p('The walk is three kilometres long, with some stairs near the river. Dogs on a lead are welcome.') },
    { fill: '#fff6ee', html: h2(ink('#b4451f', 'Our guides')) + p('Nadia, Piet and Lucía grew up here. They know the stories that are not on the signs, and they love questions.') + h2(ink('#b4451f', 'Price')) + table('lines', [150, 100], [['Adults', `<p${right}>12</p>`], ['Up to 16 years', `<p${right}>5</p>`], ['Up to 6 years', `<p${right}>free</p>`]]) + h2(ink('#b4451f', 'Groups')) + p('Coming with ten people or more? Pick your own time and language.') + p('<strong>tours@example.com</strong><br>+00 555 0119') },
  ]]),
}

const newsletter: Sample = {
  id: 'doc-newsletter', name: 'Neighbourhood newsletter', group: 'Newsletters', settings: { margins: { top: 15, right: 16, bottom: 18, left: 16 }, footer: 'The Maple Street Post', numbers: 'right' },
  html: table('none', [673], [[{ fill: '#ffd84d', html: `<p${center}>${face('Abril Fatface', 34, '#1b1226', 'The Maple Street Post')}</p>` + `<p${center}>News from around the corner  ·  Spring</p>` }]])
    + h1('The playground is open again') + lead('After eight weeks of building, the slide is back, and there is a swing that everyone can use, with or without a wheelchair.')
    + table('none', [345, 328], [[
      p('More than thirty neighbours helped on the last Saturday. They painted the fence, planted lavender and carried a surprising amount of sand.') + p('The city paid for the new swing. The rest came from the street party last summer, which raised enough for the slide and two benches.') + p('The gate opens at eight in the morning and closes when it gets dark.'),
      { fill: '#e8f3ff', html: h3('Dates to remember') + p('<strong>5 April</strong><br>Plant swap, community garden') + p('<strong>18 April</strong><br>Repair café, 13:00 to 16:00') + p('<strong>3 May</strong><br>Street breakfast. Bring a chair!') },
    ]])
    + h2('Three questions for Mr Haddad') + p('<strong>You have run the corner shop for twenty years. What has changed?</strong><br>People stay longer. They used to buy milk and leave. Now they tell me about their day.')
    + p('<strong>What do you sell most?</strong><br>Flatbread, on Fridays. By noon it is gone.') + p('<strong>And what should everybody try once?</strong><br>My mother’s lemon pickles. Ask for a taste.')
    + '<hr>' + h2('Looking for') + list(['Someone to water the tomatoes in the first two weeks of July', 'A piano that needs a new home, for the music room at the school', 'Readers! The library asks for volunteers on Wednesday afternoons']) + p('Do you have news for the next Post? Write to <strong>post@example.com</strong> before 1 June.'),
}

const line = (what: string, n: string, price: string, sum: string): Cell[] => [what, `<p${right}>${n}</p>`, `<p${right}>${price}</p>`, `<p${right}>${sum}</p>`]
const total = (label: string, sum: string, strong = false): Cell[] => [{ span: 3, html: `<p${right}>${strong ? `<strong>${label}</strong>` : label}</p>` }, `<p${right}>${strong ? `<strong>${sum}</strong>` : sum}</p>`]
const invoice: Sample = {
  id: 'doc-invoice', name: 'Invoice', group: 'Business documents', settings: { margins: { top: 20, right: 22, bottom: 20, left: 22 }, footer: 'Bluebird Print  ·  4 Foundry Road  ·  accounts@example.com', footerAlign: 'center' },
  html: table('none', [350, 277], [[p(face('Space Grotesk', 30, '#0a4d8c', '<strong>Invoice</strong>')), `<p style="text-align: right"><strong>Bluebird Print</strong><br>4 Foundry Road<br>Easton 2210</p>`]]) + gap(10)
    + table('none', [350, 120, 157], [['<p><strong>For</strong></p><p>Corner Café<br>21 Station Square<br>Easton 2208</p>', '<p>Number<br>Date<br>Pay by</p>', `<p${right}>2024-031<br>2 May<br>16 May</p>`]]) + gap(8)
    + table('lines', [317, 80, 110, 120], [['What', `<p${right}>Number</p>`, `<p${right}>Price</p>`, `<p${right}>Amount</p>`], line('Menu cards, A5, both sides', '200', '0.85', '170.00'), line('Window sticker, 60 × 40 cm', '2', '38.00', '76.00'), line('Design changes, per hour', '1.5', '60.00', '90.00'), total('Subtotal', '336.00'), total('Tax 20%', '67.20'), total('To pay', '403.20', true)], true)
    + p('Please pay before 16 May and mention the invoice number.') + table('grid', [627], [[{ fill: '#e7f1fb', html: p('<strong>Account</strong>  00 1234 5678  ·  Easton Bank  ·  in the name of Bluebird Print') }]])
    + p('Thank you for your order. Questions? Reply to the email this came with, and Hana will help you.'),
}
const job: Sample = {
  id: 'doc-job', name: 'Job description', group: 'Business documents', settings: { footer: 'Tidewater Coffee', numbers: 'right' },
  html: small(ink('#d000d9', '<strong>We are hiring</strong>')) + title('Coffee roaster') + sub('Tidewater Coffee, Harbour district  ·  32 hours a week')
    + lead('You roast the coffee for our four cafés and two hundred online customers, and you help decide which beans we buy.')
    + h2('What you do') + list(['Roast three days a week and keep notes on every batch', 'Taste with the team on Tuesday mornings', 'Pack orders, and keep the roastery clean and safe', 'Visit one or two growers each year'])
    + h2('What you bring') + list(['Two years of experience with roasting, or a lot of it as a barista', 'A good palate and tidy notes', 'You do not mind an early start'])
    + h2('What you get') + table('grid', [180, 447], [[{ html: 'Pay', head: true }, 'Between 2,600 and 3,100 a month, for 32 hours'], [{ html: 'Holiday', head: true }, '27 days a year'], [{ html: 'Learning', head: true }, 'A yearly budget for courses, and time to follow them'], [{ html: 'Coffee', head: true }, 'As much as is wise']])
    + h2('How to apply') + p('Send a short letter to <strong>jobs@example.com</strong> before 20 June. Tell us about the best cup you had this year. First talks are in the last week of June.'),
}

const lesson: Sample = {
  id: 'doc-lesson', name: 'Lesson plan', group: 'Educational materials', settings: { footer: 'Lesson plan: the water cycle', numbers: 'right' },
  html: title(ink('#0b5c8a', 'The water cycle')) + sub('Science, ages 9 to 10, one lesson of 50 minutes')
    + table('none', [313, 314], [[{ fill: '#dff1fb', html: h3('At the end, pupils can') + list(['explain evaporation, clouds, rain and rivers', 'draw the cycle and name each step', 'say why puddles disappear']) }, { fill: '#fff4cf', html: h3('You need') + list(['A clear bowl, cling film and a small cup', 'Warm water and a few ice cubes', 'Paper and blue pencils']) }]])
    + h2('The lesson') + table('lines', [90, 387, 150], [['Minutes', 'What happens', 'How'], ['0 to 5', 'Ask: where does a puddle go when it dries up? Collect the ideas on the board, right or wrong.', 'Everyone'], ['5 to 20', 'Pour warm water into the bowl, with the cup in the middle. Cover it and put ice on the film. Watch the drops form and fall into the cup.', 'Groups of four'], ['20 to 30', 'Match what they saw to the real world. The bowl is the sea, the film is cold air, the cup is a lake.', 'Everyone'], ['30 to 45', 'Pupils draw the cycle and name every step.', 'Alone'], ['45 to 50', 'Go back to the ideas on the board. Which ones were right?', 'Everyone']], true)
    + h2('Make it easier or harder') + p('<strong>Easier:</strong> hand out the drawing, so pupils only add the words.') + p('<strong>Harder:</strong> let pupils explain what changes when a forest is cut down.')
    + h2('How it went') + p('Notes for next time:') + gap(30),
}
const answer = '<hr><hr>'
const sheet: Sample = {
  id: 'doc-worksheet', name: 'Worksheet', group: 'Educational materials', settings: { header: 'Name:                                                  Class:', numbers: 'center' },
  html: `<p data-variant="title">${face('Nunito', 28, '#7100d6', '<strong>Fractions at the bakery</strong>')}</p>` + lead('Read each question carefully. You may draw the cakes if it helps.')
    + h3('1. A cake is cut into 8 equal slices. Tom eats 2 slices. Which part of the cake is that?') + answer
    + h3('2. Colour the right number of boxes.') + table('grid', [177, 75, 75, 75, 75, 75, 75], [['Three sixths', '', '', '', '', '', ''], ['One third', '', '', '', '', '', ''], ['Five sixths', '', '', '', '', '', '']])
    + h3('3. Which is more: half a loaf, or three quarters of a loaf? Explain how you know.') + answer
    + h3('4. The baker uses a quarter of a kilo of butter for each cake. How much does she need for 6 cakes?') + answer
    + table('grid', [627], [[{ fill: '#f2e6ff', html: p('<strong>Extra challenge</strong>') + p('Twelve rolls are shared by five friends. Everyone gets the same amount. How much does each friend get?') }]]) + answer,
}

export const SAMPLES: Sample[] = [notes, guide, letter, cover, report, resume, classic, proposal, brochure, newsletter, invoice, job, lesson, sheet]
