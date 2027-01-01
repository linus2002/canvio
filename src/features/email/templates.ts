import type { EmailBlock, EmailBox, EmailDoc, EmailField, EmailLook, EmailPic, EmailStyle } from '@/types'
import { STYLE, block, box, contact, cta, emptyEmail, heading, section, unsubscribe, words } from './model'

/* Ready-made emails, written for CANVIO. Their pictures are the ones in public/brand/email; they become files of the
   project once a template is used. Addresses are left empty on purpose: the check lists every link that still needs one. */

export const CATEGORIES = ['Business newsletters', 'Company announcements', 'Product launches', 'Promotional campaigns', 'Sales and discounts', 'Welcome emails', 'Event invitations', 'Event reminders', 'Educational newsletters', 'Healthcare newsletters', 'E-commerce emails', 'Product updates', 'Seasonal campaigns', 'Holiday greetings', 'Personal newsletters', 'Portfolio updates', 'Restaurant promotions', 'Technology updates'] as const
export type EmailCategory = (typeof CATEGORIES)[number]
export interface EmailTemplate { id: string; name: string; category: EmailCategory; about: string; words: string; make: () => EmailDoc }

export const ART = 'art:'
const pic = (name: string, alt: string): EmailPic => ({ assetId: ART + name, alt, w: name.endsWith('-square') ? 600 : 1200, h: 600 })
const mid: EmailLook = { align: 'center' }
const hero = (name: string, alt: string, more: Partial<{ radius: number; box: EmailBox }> = {}) => block('image', { pic: pic(name, alt), width: 100, align: 'center', href: '', box: box(0, 0), ...more })
const spot = (name: string, alt: string, width = 100, radius = 10) => block('image', { pic: pic(`${name}-square`, alt), width, align: width < 100 ? 'center' : 'left', href: '', radius, box: box(0, 0, 10) })
const gapless = (t = 4, b = t) => box(t, 0, b)
const line = (color: string, b = box(18, 32)) => block('divider', { color, thick: 1, width: 100, style: 'solid', box: b })
const room = (height: number) => block('spacer', { height, box: box(0, 0) })
/** A name in letters, until a logo takes its place. */
const mast = (name: string, links: string[], look: EmailLook, b: Partial<EmailBox> = {}) => links.length
  ? section('Header', [[heading(name, 3, look, gapless(0))], [block('nav', { links: links.map((label) => ({ label, href: '' })), gap: 18, look: { align: 'right', size: 14, color: look.color }, box: gapless(0) })]], { widths: [45, 55], stack: false, valign: 'middle', box: box(20, 32, 20, b) })
  : heading(name, 3, { align: 'center', ...look }, box(22, 32, 18, b))
const goods = (name: string, alt: string, title: string, text: string, price: string, label: string, was = '', layout: 'top' | 'side' = 'top', b = gapless(0), align: 'left' | 'center' = 'left') => block('product', { pic: pic(`${name}-square`, alt), name: title, text, price, was, button: { label, href: '' }, layout, look: { align }, box: b })
const foot = (bg: string, color: string, marketing = true) => section('Footer', [[...(marketing ? [block('social', { links: [{ kind: 'facebook', href: '' }, { kind: 'instagram', href: '' }, { kind: 'website', href: '' }], size: 28, gap: 10, align: 'center', shape: 'circle', box: gapless(4, 10) })] : []), contact(gapless(6), 'center', color), ...(marketing ? [unsubscribe(gapless(6), 'center', color)] : [])]], { box: box(24, 32, 28, { bg }) })
const mail = (subject: string, preview: string, style: Partial<EmailStyle>, blocks: EmailBlock[], marketing = true, own: EmailField[] = []): EmailDoc => { const d = emptyEmail({ subject, preview, marketing, style: { ...STYLE, ...style }, blocks }); return own.length ? { ...d, fields: [...d.fields, ...own] } : d }
/** A small story: picture, heading, line and link. */
const story = (art: string, alt: string, title: string, text: string, link = 'Read more') => [spot(art, alt), heading(title, 3, {}, gapless(4, 2)), words(text, { size: 15 }, gapless(2)), words(`[${link}](https://example.com/story)`, { size: 15 }, gapless(2))]
/** A number or sign next to a few words. */
const step = (mark: string, title: string, text: string, bg: string, color: string) => section(`Step ${mark}`, [[heading(mark, 2, { align: 'center', color, size: 22 }, box(10, 4, 10, { bg, radius: 12 }))], [heading(title, 3, {}, gapless(0, 2)), words(text, { size: 15 }, gapless(0))]], { widths: [13, 87], gap: 18, stack: false, valign: 'middle', box: box(8, 32) })

export const EMAIL_TEMPLATES: EmailTemplate[] = [
  { id: 'weekly-briefing', name: 'Weekly briefing', category: 'Business newsletters', about: 'A lead story, two shorter ones and dates', words: 'news company team update week', make: () => mail('This week: three things worth knowing', 'The plan for spring, a new tool and two dates for your calendar.', { page: '#f1ebfb' }, [
    mast('Northlight Weekly', ['Archive', 'Ideas', 'Contact'], { color: '#4b00a8' }),
    hero('news', 'A newsletter page between a mug and a lamp'),
    heading('The plan for spring is ready', 1, {}, box(28, 32, 6)),
    words('Hi {{first_name}},\n\nAfter two months of planning, the spring programme is set. We are putting our energy into fewer projects and finishing each one properly. Here is what that means for you, in about three minutes of reading.'),
    cta('Read the full plan'),
    line('#e6ddf3'),
    section('Two stories', [story('chip', 'A computer chip', 'A faster way to share files', 'The new workspace replaces four older tools. Your files are already there.'), story('chat', 'Two speech bubbles', 'Five questions for the support team', 'What customers ask most, and how the answers changed this year.')]),
    section('Dates', [[heading('In your calendar', 3, {}, gapless(0, 6)), words('**Tuesday, 10:00** Town hall, main room and online\n\n**Thursday, 15:30** Workshop: writing shorter emails', { size: 15 }, gapless(0))]], { box: box(22, 32, 22, { bg: '#f6f0ff' }) }),
    foot('#ffffff', '#6b6178'),
  ]) },
  { id: 'monthly-digest', name: 'Monthly digest', category: 'Business newsletters', about: 'A quiet, text-first letter with numbers', words: 'news digest report numbers editorial', make: () => mail('The month in four paragraphs', 'What we shipped, what we learned and what comes next.', { page: '#eceae4', body: '#fffdf8', text: '#3d3a33', heading: '#1f1d18', link: '#8a3b12', fontFamily: 'Georgia', headingFont: 'Georgia', size: 17, line: 1.65, button: '#1f1d18', buttonText: '#ffffff', buttonRadius: 0 }, [
    words('Issue 12, January', { align: 'center', size: 14, color: '#6d675a' }, box(30, 40, 4)),
    heading('The Ledger', 1, { align: 'center', size: 42, weight: 400 }, box(0, 40, 14)),
    line('#1f1d18', box(4, 40, 20)),
    words('Dear {{first_name|reader}},\n\nA good month is easy to describe. We finished what we started, we said no twice, and one small idea turned out to be the best thing we did.', {}, box(8, 40)),
    section('Numbers', [['1,240', 'new members'], ['38', 'projects finished'], ['4.8', 'average rating']].map(([n, t]) => [heading(n, 2, { align: 'center', size: 30, color: '#8a3b12' }, gapless(0, 2)), words(t, { align: 'center', size: 15 }, gapless(0))]), { gap: 16, box: box(20, 40, 20, { bg: '#f5efe2' }) }),
    heading('What we learned', 2, {}, box(28, 40, 4)),
    words('Customers do not want more options. They want the right one, explained in plain words. We rewrote the whole price page in an afternoon, and questions about it fell by half.\n\n> Fewer words, more meaning. That is the plan for the year.', {}, box(8, 40)),
    cta('Read the full issue', '', {}, 'left', box(14, 40, 34)),
    foot('#eceae4', '#5f594c'),
  ]) },
  { id: 'company-news', name: 'Company announcement', category: 'Company announcements', about: 'One clear message from the team', words: 'announcement leadership change news team', make: () => mail('We have news to share', 'A change in our team, and what it means for you.', { page: '#fdf3da', heading: '#3a2600', link: '#8a5200', button: '#8a5200' }, [
    mast('Harbour & Co', [], { color: '#8a5200' }),
    hero('announce', 'A golden bell with a calendar and speech bubbles'),
    heading('Meet our new director of design', 1, mid, box(30, 32, 6)),
    words('From February, Alex Rivera leads our design team. Alex has spent twelve years making complicated things simple, and starts by listening: to you, and to everyone who uses what we make.', mid, box(8, 48)),
    cta('Read the welcome note', '', {}, 'center', box(14, 32, 26)),
    section('What changes', [[heading('What changes for you', 3, {}, gapless(0, 6)), words('- Your contact person stays the same\n- Design reviews move to Wednesdays\n- There is one shared address for all design requests', {}, gapless(0))]], { box: box(24, 32, 24, { bg: '#fff8e8' }) }),
    foot('#ffffff', '#6a5a3c'),
  ], false) },
  { id: 'we-are-moving', name: 'We are moving', category: 'Company announcements', about: 'A new address with the details that matter', words: 'announcement office address move opening', make: () => mail('Our new address from 1 March', 'Same team, same phone number, more light.', { page: '#e4f4ff', heading: '#06324f', link: '#0b6aa3', button: '#0b6aa3', buttonRadius: 30, radius: 14, fontFamily: 'Verdana', headingFont: 'Verdana', size: 15 }, [
    hero('welcome', 'A paper plane with a sun and speech bubbles'),
    heading('We are moving', 1, mid, box(28, 32, 4)),
    words('On 1 March we open our doors in a new place, five minutes from the central station.', mid, box(6, 48)),
    section('Old and new', [[heading('Until 28 February', 3, { align: 'center', color: '#5a7486' }, gapless(0, 4)), words('12 Old Mill Lane\nThird floor', mid, gapless(0))], [heading('From 1 March', 3, { align: 'center', color: '#0b6aa3' }, gapless(0, 4)), words('**48 Station Square**\nGround floor', mid, gapless(0))]], { box: box(22, 24, 22, { bg: '#eff8ff', radius: 12, outer: { top: 10, side: 24, bottom: 10 } }) }),
    cta('Show the way', '', {}, 'center', box(14, 32, 30)),
    foot('#e4f4ff', '#4b6475'),
  ], false) },
  { id: 'product-launch', name: 'Product launch', category: 'Product launches', about: 'A dark, bold first look', words: 'launch new product release dark bold', make: () => mail('It is here: meet Orbit', 'The product we have been working on for two years.', { page: '#160a2b', body: '#22113f', text: '#ddd1f2', heading: '#ffffff', link: '#e0a8ff', button: '#ff7ad9', buttonText: '#22113f', buttonRadius: 30, headingWeight: 700 }, [
    mast('Orbit', ['Features', 'Prices'], { color: '#ffffff' }),
    hero('launch', 'A rocket taking off between a gift box and a chip'),
    heading('Everything you plan, in one place', 1, { align: 'center', size: 36 }, box(34, 32, 8)),
    words('Orbit brings your notes, dates and tasks together, so the next step is always clear. It is ready today.', { align: 'center', size: 17 }, box(4, 52)),
    cta('See how it works', '', { padX: 34, padY: 15 }, 'center', box(18, 32, 36)),
    section('Three reasons', [['chip', 'A chip', 'Quick', 'Opens in under a second.'], ['chat', 'Speech bubbles', 'Shared', 'Work on it together.'], ['health', 'A heart', 'Yours', 'Your data stays yours.']].map(([a, alt, t, s]) => [spot(a, alt, 70, 16), heading(t, 3, mid, gapless(6, 2)), words(s, { align: 'center', size: 15 }, gapless(0))]), { gap: 18, box: box(28, 32, 28, { bg: '#2d1852' }) }),
    heading('Early birds pay half', 2, mid, box(32, 32, 4)),
    words('Start before the end of the month and the first year costs half as much.', mid, box(4, 48)),
    cta('Get the early price', '', {}, 'center', box(14, 32, 36)),
    foot('#160a2b', '#b9a9d6'),
  ]) },
  { id: 'member-offer', name: 'Member offer', category: 'Promotional campaigns', about: 'A thank-you gift with one button', words: 'promotion offer gift loyalty member campaign', make: () => mail('{{first_name}}, this one is for you', 'A small gift, because you have been with us for a while.', { page: '#fbe6ff', heading: '#4a0661', link: '#96109a', button: '#96109a', buttonRadius: 10 }, [
    mast('Petal & Pine', [], { color: '#96109a' }),
    hero('promo', 'A wrapped gift with a shopping bag and a bell'),
    heading('A gift with your next order', 1, mid, box(30, 32, 6)),
    words('Hi {{first_name}}, thank you for being with us. Until Sunday we add a hand-poured candle to every order over $40. You do not need a code.', mid, box(6, 48)),
    cta('Choose something nice', '', {}, 'center', box(14, 32, 32)),
    section('Ideas', [[goods('plant', 'A green plant in a pot', 'Desk plant', 'Needs water once a week.', '$18', 'View', '', 'top', gapless(0), 'center')], [goods('lamp', 'A yellow table lamp', 'Reading lamp', 'Warm light, three steps.', '$42', 'View', '', 'top', gapless(0), 'center')]], { box: box(24, 32, 28, { bg: '#fdf3ff' }) }),
    foot('#ffffff', '#6d5a75'),
  ]) },
  { id: 'weekend-sale', name: 'Weekend sale', category: 'Sales and discounts', about: 'Big number, short text, four products', words: 'sale discount percent shop weekend deal', make: () => mail('30% off everything, this weekend only', 'Starts Friday at nine, ends Sunday at midnight.', { page: '#ffe3e0', heading: '#5c0712', link: '#b3132b', button: '#b3132b', buttonRadius: 4, fontFamily: 'Trebuchet MS', headingFont: 'Trebuchet MS' }, [
    words('Free delivery on all orders over $50', { align: 'center', size: 14, color: '#ffffff' }, box(10, 24, 10, { bg: '#8f0d20' })),
    mast('Corner Store', ['New', 'Home', 'Gifts'], { color: '#8f0d20' }),
    hero('sale', 'A red shopping bag with a percent sign'),
    heading('30% off', 1, { align: 'center', size: 64, color: '#b3132b', line: 1.05 }, box(28, 32, 0)),
    heading('Everything. This weekend only.', 2, mid, box(4, 32, 6)),
    cta('Shop the sale', '', { padX: 36, padY: 15 }, 'center', box(14, 32, 30)),
    section('Row one', [[goods('mug', 'A red mug with a heart', 'Morning mug', 'Holds a good half litre.', '$11', 'Add to bag', '$16')], [goods('camera', 'A pink camera', 'Instant camera', 'Prints in a minute.', '$63', 'Add to bag', '$90')]], { box: box(8, 32, 16) }),
    section('Row two', [[goods('lamp', 'A yellow table lamp', 'Evening lamp', 'Soft, warm light.', '$29', 'Add to bag', '$42')], [goods('bottle', 'A green bottle', 'Hand soap', 'With eucalyptus.', '$8', 'Add to bag', '$12')]], { box: box(8, 32, 30) }),
    foot('#fff3f1', '#75504f'),
  ]) },
  { id: 'discount-code', name: 'Discount code', category: 'Sales and discounts', about: 'A coupon people can copy', words: 'coupon code voucher discount sale', make: () => mail('Your code for 15% off', 'Use it before the end of the month.', { page: '#e9e9ff', heading: '#1d1a5c', link: '#3a33c4', button: '#3a33c4', radius: 16, buttonRadius: 30 }, [
    mast('Studio Lane', [], { color: '#3a33c4' }),
    block('image', { pic: pic('gift-square', 'A wrapped gift'), width: 42, align: 'center', href: '', radius: 20, box: box(10, 32, 6) }),
    heading('15% off your next order', 1, mid, box(14, 32, 4)),
    words('Hi {{first_name}}, here is your code. Enter it at checkout.', mid, box(4, 48)),
    section('Code', [[words('Your code', { align: 'center', size: 14 }, gapless(0, 2)), heading('LANE15', 1, { align: 'center', spacing: 6, color: '#3a33c4' }, gapless(0))]], { box: box(20, 24, 20, { bg: '#f4f4ff', radius: 12, border: { width: 2, color: '#8f8af0', style: 'dashed' }, outer: { top: 14, side: 70, bottom: 14 } }) }),
    cta('Use it now', '', {}, 'center', box(12, 32, 14)),
    words('Valid until 31 January, once per person, not together with other offers.', { align: 'center', size: 13, color: '#5f5c85' }, box(6, 48, 28)),
    foot('#e9e9ff', '#55527a'),
  ]) },
  { id: 'warm-welcome', name: 'Warm welcome', category: 'Welcome emails', about: 'The first hello, with one next step', words: 'welcome hello signup onboarding first', make: () => mail('Welcome, {{first_name}}', 'Good to have you here. This is where to start.', { page: '#dff2ff', heading: '#053a5e', link: '#0a6ba8', button: '#0a6ba8', buttonRadius: 30, radius: 18 }, [
    hero('welcome', 'A paper plane between speech bubbles and a sun'),
    heading('Good to have you here', 1, mid, box(30, 32, 6)),
    words('Hi {{first_name}},\n\nThank you for joining. We write twice a month, we keep it short, and you can stop at any time.', mid, box(6, 48)),
    cta('Set up your profile', '', {}, 'center', box(14, 32, 30)),
    line('#d5e6f2'),
    words('A question? Just reply to this email. A person reads every message.', { align: 'center', size: 15 }, box(6, 48, 24)),
    foot('#dff2ff', '#44626f'),
  ]) },
  { id: 'getting-started', name: 'Getting started', category: 'Welcome emails', about: 'Three numbered steps for new members', words: 'welcome steps onboarding guide start', make: () => mail('Three steps to get going', 'Ten minutes now will save you an hour later.', { page: '#e9f7ec', heading: '#0c3a1c', link: '#14713a', button: '#14713a', fontFamily: 'Verdana', headingFont: 'Verdana', size: 15 }, [
    mast('Greenhouse', ['Help'], { color: '#14713a' }),
    hero('shop', 'An open gift box next to a bottle and a plant'),
    heading('Let us get you started', 1, {}, box(28, 32, 6)),
    words('Hi {{first_name}}, your account is ready. These three steps are all you need today.'),
    step('1', 'Add your details', 'So that we can address you properly.', '#d3efda', '#0f5c2e'),
    step('2', 'Choose what you like', 'Pick at least three topics.', '#d3efda', '#0f5c2e'),
    step('3', 'Invite someone', 'Most things are better with two.', '#d3efda', '#0f5c2e'),
    cta('Start with step one', '', {}, 'left', box(18, 32, 32)),
    foot('#e9f7ec', '#486250'),
  ]) },
  { id: 'event-invitation', name: 'Event invitation', category: 'Event invitations', about: 'Date, place and a reply button', words: 'event invite party opening rsvp', make: () => mail('You are invited: an evening with us', 'Friday 20 February, 19:00. We saved you a seat.', { page: '#e4e3ff', heading: '#211b66', link: '#4338ca', button: '#4338ca', fontFamily: 'Georgia', headingFont: 'Georgia', size: 17 }, [
    hero('invite', 'A calendar with a marked day, a gift and a camera'),
    words('You are invited', { align: 'center', size: 16, color: '#5b55a0' }, box(30, 32, 2)),
    heading('An evening of small stories', 1, { align: 'center', size: 36 }, box(0, 32, 8)),
    words('Dear {{first_name}}, join us for three short talks, good food and time to meet.', mid, box(4, 52)),
    section('When and where', [[heading('When', 3, mid, gapless(0, 4)), words('Friday 20 February\n19:00 to 22:00', { align: 'center', size: 16 }, gapless(0))], [heading('Where', 3, mid, gapless(0, 4)), words('The Print House\n7 River Street', { align: 'center', size: 16 }, gapless(0))]], { box: box(24, 24, 24, { bg: '#f3f2ff', outer: { top: 16, side: 32, bottom: 12 }, radius: 10 }) }),
    cta('Yes, I will come', '', {}, 'center', box(14, 32, 8)),
    words('Please reply by 13 February.', { align: 'center', size: 15 }, box(4, 32, 30)),
    foot('#e4e3ff', '#55517c'),
  ]) },
  { id: 'online-session', name: 'Online session', category: 'Event invitations', about: 'A webinar with its programme and speaker', words: 'webinar online talk class session invite', make: () => mail('Live on Tuesday: design in plain words', 'A free online session of 45 minutes.', { page: '#e2ebff', heading: '#0b2559', link: '#1d4fc4', button: '#1d4fc4', buttonRadius: 6 }, [
    mast('Open Studio', ['All sessions'], { color: '#1d4fc4' }),
    hero('learn', 'A graduation cap next to a page and a lamp'),
    words('Free online session', { size: 14, weight: 600, color: '#1d4fc4' }, box(26, 32, 0)),
    heading('Design in plain words', 1, {}, box(2, 32, 6)),
    words('How do you explain a design to someone who does not work in design? In 45 minutes you will learn three ways that work, with examples you can use the same day.'),
    section('Programme', [[heading('Programme', 3, {}, gapless(0, 6)), words('**16:00** What people really hear\n\n**16:15** Three ways to explain\n\n**16:35** Your questions', { size: 15 }, gapless(0))], [heading('Your host', 3, {}, gapless(0, 6)), words('**Sam Okafor** has led design teams for ten years and still gets nervous before every talk.', { size: 15 }, gapless(0))]], { box: box(24, 32, 24, { bg: '#eff4ff' }) }),
    cta('Save my place', '', {}, 'left', box(24, 32, 32)),
    foot('#ffffff', '#566482'),
  ]) },
  { id: 'event-reminder', name: 'Event reminder', category: 'Event reminders', about: 'Tomorrow: the facts at a glance', words: 'reminder event tomorrow date calendar', make: () => mail('Tomorrow at 19:00: see you there', 'Everything you need to know for tomorrow evening.', { page: '#fff1cc', heading: '#3f2a00', link: '#855300', button: '#3f2a00', buttonText: '#ffffff' }, [
    hero('announce', 'A bell next to a calendar'),
    heading('See you tomorrow, {{first_name}}', 1, {}, box(28, 32, 6)),
    words('The doors open at 18:30. Here is everything in one place.'),
    section('Facts', [[words('**When**', { size: 15 }, gapless(5)), words('**Where**', { size: 15 }, gapless(5)), words('**Bring**', { size: 15 }, gapless(5))], [words('Friday 20 February, 19:00', { size: 15 }, gapless(5)), words('The Print House, 7 River Street', { size: 15 }, gapless(5)), words('This email, on paper or your phone', { size: 15 }, gapless(5))]], { widths: [24, 76], gap: 14, stack: false, box: box(16, 22, 16, { bg: '#fff8e3', radius: 10, outer: { top: 10, side: 32, bottom: 10 } }) }),
    cta('Show the way', '', {}, 'left', box(16, 32, 10)),
    words('Something came up? [Give your seat to someone else](https://example.com/seat).', { size: 15 }, box(6, 32, 28)),
    foot('#fff8e3', '#6b5a34', false),
  ], false) },
  { id: 'weekly-lesson', name: 'Weekly lesson', category: 'Educational newsletters', about: 'One idea explained, with a small exercise', words: 'education course lesson school learn', make: () => mail('Lesson 4: why contrast matters', 'A five-minute read and one exercise.', { page: '#e6eeff', heading: '#102a5c', link: '#1f55c2', button: '#1f55c2', fontFamily: 'Georgia', headingFont: 'Arial', size: 17, line: 1.65 }, [
    mast('The Five-Minute Course', [], { color: '#1f55c2' }),
    hero('learn', 'A graduation cap, a page and a lamp'),
    words('Lesson 4 of 12', { size: 15, color: '#48608f' }, box(28, 40, 0)),
    heading('Why contrast matters', 1, {}, box(2, 40, 8)),
    words('Hello {{first_name}},\n\nGrey text on a white page looks calm on a good screen. In the sun, on an old phone, or with tired eyes, it disappears. Contrast is how you make sure that everyone can read what you wrote.\n\n## The rule of thumb\n\n- Normal text needs a contrast of at least 4.5 to 1\n- Large headings need at least 3 to 1\n- When in doubt, go darker', {}, box(6, 40)),
    section('Exercise', [[heading('Your exercise', 3, {}, gapless(0, 4)), words('Open the last thing you made. Read the smallest text from two steps away. Can you still read it?', { size: 16 }, gapless(0))]], { box: box(22, 24, 22, { bg: '#eef3ff', radius: 10, outer: { top: 12, side: 40, bottom: 12 } }) }),
    cta('Mark as done', '', {}, 'left', box(14, 40, 32)),
    foot('#e6eeff', '#50607f'),
  ]) },
  { id: 'clinic-news', name: 'Clinic newsletter', category: 'Healthcare newsletters', about: 'Calm, clear health information', words: 'health clinic medical doctor hospital pharmacy', make: () => mail('Your clinic this month', 'New opening hours, and three tips for the cold season.', { page: '#dff5f1', heading: '#06403a', link: '#0b6e64', button: '#0b6e64', buttonRadius: 10 }, [
    mast('Riverside Clinic', ['Appointments', 'Contact'], { color: '#0b6e64' }),
    hero('health', 'A green heart with a cross, a bottle and leaves'),
    heading('Staying well this season', 1, {}, box(28, 32, 6)),
    words('Dear {{first_name}},\n\nColds are going around again. Three small habits make a real difference, and our nurses are happy to answer your questions.'),
    step('1', 'Wash your hands often', 'With soap, for as long as it takes to hum a short song.', '#c9ece6', '#07534b'),
    step('2', 'Let fresh air in', 'Ten minutes, a few times a day.', '#c9ece6', '#07534b'),
    step('3', 'Stay at home when you feel ill', 'Rest helps you, and it protects others.', '#c9ece6', '#07534b'),
    section('Opening hours', [[heading('New opening hours', 3, {}, gapless(0, 4)), words('Monday to Friday, 8:00 to 18:00\nSaturday, 9:00 to 12:00', { size: 15 }, gapless(0)), cta('Book an appointment', '', {}, 'left', gapless(12, 0))]], { box: box(24, 32, 24, { bg: '#edfaf7' }) }),
    words('This newsletter is general information and does not replace advice from your doctor. In an emergency, call your local emergency number.', { size: 13, color: '#4c6560' }, box(16, 32, 18)),
    foot('#dff5f1', '#48635e'),
  ]) },
  { id: 'check-up', name: 'Check-up reminder', category: 'Healthcare newsletters', about: 'A friendly nudge to book a visit', words: 'health reminder dentist appointment clinic', make: () => mail('Time for your yearly check-up', 'Booking takes two minutes.', { page: '#eaf6f4', heading: '#0a3f48', link: '#0d6a78', button: '#0d6a78', buttonRadius: 30, radius: 16 }, [
    block('image', { pic: pic('health-square', 'A heart with a cross'), width: 46, align: 'center', href: '', radius: 24, box: box(32, 32, 8) }),
    heading('Time for a check-up', 1, mid, box(12, 32, 6)),
    words('Dear {{first_name}}, it has been about a year since your last visit. A short check-up now is the easiest way to stay ahead.', mid, box(6, 52)),
    cta('Choose a time', '', {}, 'center', box(14, 32, 12)),
    words('Already booked? Then you can ignore this message.', { align: 'center', size: 14 }, box(4, 48, 30)),
    foot('#eaf6f4', '#4a6368', false),
  ], false) },
  { id: 'new-arrivals', name: 'New arrivals', category: 'E-commerce emails', about: 'A clean shop window with six pictures', words: 'shop ecommerce products new collection store', make: () => mail('New in: six things we love', 'Fresh from the workshop, in small numbers.', { page: '#f3f3f1', text: '#45443f', heading: '#191917', link: '#191917', button: '#191917', buttonRadius: 0, fontFamily: 'Helvetica', headingFont: 'Helvetica' }, [
    mast('Form & Field', ['New', 'Shop', 'Stories'], { color: '#191917' }),
    heading('New this week', 1, { size: 38 }, box(20, 32, 4)),
    words('Six small things, made well. Some of them in very small numbers.'),
    block('gallery', { pics: [pic('lamp-square', 'A yellow table lamp'), pic('mug-square', 'A red mug'), pic('plant-square', 'A plant in a pot'), pic('camera-square', 'A pink camera'), pic('bottle-square', 'A green bottle'), pic('bag-square', 'A red shopping bag')], columns: 3, gap: 10, radius: 4, box: box(14, 32) }),
    cta('See everything new', '', { full: true }, 'center', box(14, 32, 30)),
    line('#dcdcd6'),
    goods('plant', 'A plant in a pot', 'The pot that waters itself', 'Fill it once, forget it for three weeks. In clay, by hand.', '$34', 'View the pot', '', 'side', box(20, 32, 30)),
    foot('#e9e9e5', '#5b5a53'),
  ]) },
  { id: 'order-confirmed', name: 'Order confirmation', category: 'E-commerce emails', about: 'What was ordered and what happens next', words: 'order receipt confirmation delivery shop transactional', make: () => mail('Thank you, we have your order', 'We will write again when it leaves our warehouse.', { page: '#eaf5ec', heading: '#123a20', link: '#1b6e3a', button: '#1b6e3a' }, [
    mast('Form & Field', [], { color: '#1b6e3a' }),
    heading('Thank you, {{first_name}}', 1, {}, box(20, 32, 4)),
    words('Your order {{order_number|number}} is with us. We pack it today or tomorrow.'),
    section('Items', [[spot('mug', 'A red mug', 100, 8)], [heading('Morning mug', 3, {}, gapless(0, 2)), words('1 piece, red', { size: 15 }, gapless(0, 6)), words('**$16.00**', { size: 15 }, gapless(0))]], { widths: [24, 76], gap: 18, stack: false, valign: 'middle', box: box(18, 20, 10, { border: { width: 1, color: '#cfe3d4', style: 'solid' }, radius: 10, outer: { top: 10, side: 32, bottom: 10 } }) }),
    section('Totals', [[words('Goods', { size: 15 }, gapless(3)), words('Delivery', { size: 15 }, gapless(3)), words('**Total**', {}, gapless(3))], [words('$16.00', { size: 15, align: 'right' }, gapless(3)), words('$4.00', { size: 15, align: 'right' }, gapless(3)), words('**$20.00**', { align: 'right' }, gapless(3))]], { widths: [60, 40], stack: false, box: box(8, 32, 8) }),
    cta('Follow your order', '', {}, 'left', box(16, 32, 30)),
    foot('#eaf5ec', '#4c6353', false),
  ], false, [{ key: 'order_number', label: 'Order number', fallback: 'number', sample: '10482', custom: true }]) },
  { id: 'what-is-new', name: 'What is new', category: 'Product updates', about: 'Three improvements with pictures', words: 'update release features changelog product app', make: () => mail('Three things got better', 'Faster search, shared folders and a calmer inbox.', { page: '#dff1ff', heading: '#062f4f', link: '#0a66a3', button: '#0a66a3' }, [
    mast('Fieldnotes', ['Help', 'Ideas'], { color: '#0a66a3' }),
    hero('update', 'A chip, a small rocket and speech bubbles'),
    heading('What is new in January', 1, {}, box(28, 32, 6)),
    words('Hi {{first_name}}, you asked and we listened. These three are live for everyone today.'),
    section('Search', [[spot('rocket', 'A rocket', 100, 12)], [heading('Search that keeps up', 3, {}, gapless(0, 4)), words('Results appear while you type, even with ten thousand notes.', { size: 15 }, gapless(0))]], { widths: [30, 70], valign: 'middle', box: box(10, 32) }),
    section('Folders', [[spot('box', 'An open box', 100, 12)], [heading('Folders for teams', 3, {}, gapless(0, 4)), words('Share a folder once, and everything you add later is shared too.', { size: 15 }, gapless(0))]], { widths: [30, 70], valign: 'middle', box: box(10, 32) }),
    section('Inbox', [[spot('chat', 'Speech bubbles', 100, 12)], [heading('A calmer inbox', 3, {}, gapless(0, 4)), words('One message a day instead of one for every comment.', { size: 15 }, gapless(0))]], { widths: [30, 70], valign: 'middle', box: box(10, 32) }),
    cta('Try it now', '', {}, 'left', box(18, 32, 32)),
    foot('#dff1ff', '#48626f'),
  ]) },
  { id: 'autumn-collection', name: 'Autumn collection', category: 'Seasonal campaigns', about: 'Warm colours for the darker months', words: 'autumn fall season campaign collection', make: () => mail('Made for slower days', 'Our autumn collection: warm light, soft colours.', { page: '#fbe4cc', body: '#fffaf4', text: '#54392a', heading: '#4f1f08', link: '#9a3a0c', button: '#9a3a0c', buttonRadius: 30, fontFamily: 'Georgia', headingFont: 'Georgia', size: 17 }, [
    mast('Hearth', [], { color: '#9a3a0c' }),
    hero('season', 'Orange leaves with a red mug and a lamp'),
    heading('Made for slower days', 1, { align: 'center', size: 36 }, box(32, 32, 6)),
    words('The evenings are getting longer. Time for warm light, a good book and something hot to drink.', mid, box(6, 56)),
    cta('See the collection', '', {}, 'center', box(14, 32, 30)),
    section('Picks', [[goods('mug', 'A red mug', 'Stoneware mug', 'Keeps tea warm for longer.', '$19', 'View', '', 'top', gapless(0), 'center')], [goods('lamp', 'A yellow lamp', 'Window lamp', 'Like the last light of the day.', '$48', 'View', '', 'top', gapless(0), 'center')]], { box: box(22, 32, 28, { bg: '#fdf0e1' }) }),
    foot('#fbe4cc', '#6a4a36'),
  ]) },
  { id: 'summer-edit', name: 'Summer edit', category: 'Seasonal campaigns', about: 'Bright, short and sunny', words: 'summer season sun campaign holiday travel', make: () => mail('Summer starts here', 'Light things for long days.', { page: '#fff3bf', heading: '#473400', link: '#7a5600', button: '#ffd23e', buttonText: '#3b2b00', buttonRadius: 30, fontFamily: 'Trebuchet MS', headingFont: 'Trebuchet MS', radius: 18 }, [
    hero('summer', 'A sun behind a cloud, a shopping bag and a camera'),
    heading('Summer starts here', 1, { align: 'center', size: 38 }, box(30, 32, 4)),
    words('Pack less, see more. We put together the few things you really need.', mid, box(6, 56)),
    cta('See the summer edit', '', {}, 'center', box(14, 32, 26)),
    block('gallery', { pics: [pic('camera-square', 'A pink camera'), pic('bag-square', 'A red bag'), pic('bottle-square', 'A green bottle')], columns: 3, gap: 12, radius: 14, box: box(6, 32, 30) }),
    foot('#fff3bf', '#6a5826'),
  ]) },
  { id: 'season-greetings', name: 'Holiday greetings', category: 'Holiday greetings', about: 'A card with thanks, nothing to sell', words: 'holiday christmas new year greetings card thanks', make: () => mail('Happy holidays from all of us', 'Thank you for a good year.', { page: '#123524', body: '#fffdf9', text: '#3c4a41', heading: '#123524', link: '#1c6b40', button: '#1c6b40', fontFamily: 'Georgia', headingFont: 'Georgia', size: 17, line: 1.65 }, [
    hero('holiday', 'A decorated tree with a gift and a bell'),
    heading('Happy holidays', 1, { align: 'center', size: 42, weight: 400 }, box(34, 32, 8)),
    words('Dear {{first_name|friend}},\n\nThank you for working with us this year. We learned a lot, laughed more than we expected, and we are already looking forward to the next one.\n\nWe wish you quiet days and a good start to the new year.', mid, box(6, 60)),
    words('*Everyone at Harbour & Co*', mid, box(8, 40, 18)),
    words('Our office is closed from 24 December to 2 January.', { align: 'center', size: 15, color: '#5a665e' }, box(8, 40, 32)),
    foot('#f2f6f1', '#55625a', false),
  ], false) },
  { id: 'personal-letter', name: 'Personal letter', category: 'Personal newsletters', about: 'Reads like a note from a friend', words: 'personal letter writer blog notes newsletter', make: () => mail('A slow Sunday, and two links', 'On doing less, and what I am reading.', { page: '#fbf4ee', body: '#fbf4ee', text: '#42352c', heading: '#2b1e15', link: '#a13c22', fontFamily: 'Georgia', headingFont: 'Georgia', size: 18, line: 1.7, width: 560, button: '#a13c22' }, [
    words('*Letter no. 27*', { size: 16, color: '#7b6656' }, box(36, 28, 0)),
    heading('A slow Sunday', 1, { weight: 400, size: 36 }, box(2, 28, 10)),
    hero('personal', 'A red mug, a plant and a newspaper', { radius: 12, box: box(6, 28) }),
    words('Hello {{first_name}},\n\nThis morning I did one thing at a time. I made coffee and only made coffee. It felt strange for about five minutes, and then it felt like a holiday.\n\nI have been thinking about how much of my week is switching between things. So here is a small plan: one thing before lunch, one thing after.\n\n> What would your one thing be tomorrow? Reply and tell me. I read everything.', {}, box(14, 28)),
    heading('Two links', 2, {}, box(20, 28, 4)),
    words('- [An essay on finishing](https://example.com/essay), which I read twice\n- [A map of quiet places](https://example.com/map), made by people who walk a lot', {}, box(6, 28)),
    words('Until next Sunday,\n**Robin**', {}, box(14, 28, 30)),
    line('#dccbbd', box(0, 28)),
    unsubscribe(box(20, 28, 6), 'left', '#75614f'),
    contact(box(4, 28, 34), 'left', '#75614f'),
  ]) },
  { id: 'studio-update', name: 'Studio update', category: 'Portfolio updates', about: 'New work, shown large', words: 'portfolio design photographer studio work creative', make: () => mail('New work from the studio', 'Three projects, and room for one more in spring.', { page: '#ffe4f1', body: '#ffffff', heading: '#3d0726', link: '#a8125f', button: '#3d0726', buttonText: '#ffffff', buttonRadius: 0, fontFamily: 'Helvetica', headingFont: 'Helvetica' }, [
    mast('Mika Studio', ['Work', 'About'], { color: '#3d0726' }),
    hero('portfolio', 'A pink camera, a lamp and a plant'),
    heading('New work', 1, { size: 44 }, box(28, 32, 4)),
    words('Hi {{first_name}}, this winter was a full one. Here are three projects I am proud of.'),
    section('Projects', [['camera', 'A camera', 'Portraits for a magazine'], ['bottle', 'A bottle', 'Packaging for a soap maker'], ['news', 'A newsletter', 'A festival programme']].map(([a, alt, t]) => [spot(a, alt, 100, 0), words(`**${t}**`, { size: 15 }, gapless(2))]), { gap: 14, box: box(14, 32, 20) }),
    section('Free', [[heading('Free from April', 2, {}, gapless(0, 4)), words('I have room for one larger project this spring. Shall we talk?', {}, gapless(0, 8)), cta('Write to me', '', {}, 'left', gapless(4, 0))]], { box: box(28, 32, 28, { bg: '#fff0f7' }) }),
    foot('#ffffff', '#74596a'),
  ]) },
  { id: 'menu-of-the-week', name: 'Menu of the week', category: 'Restaurant promotions', about: 'Dishes, prices and a table to book', words: 'restaurant food menu cafe lunch dinner booking', make: () => mail('This week: noodles, slowly cooked', 'Three dishes and a free dessert on Wednesday.', { page: '#ffe7cf', body: '#fffaf3', text: '#573d2b', heading: '#5a1c05', link: '#a33a0a', button: '#a33a0a', fontFamily: 'Georgia', headingFont: 'Georgia', size: 17 }, [
    mast('The Copper Bowl', [], { color: '#a33a0a', size: 22 }),
    hero('food', 'A bowl of noodles with chopsticks, a plant and a mug'),
    heading('The menu this week', 1, mid, box(30, 32, 10)),
    ...[['Broth with hand-pulled noodles', 'Egg, greens, roasted chilli', '$13'], ['Rice with glazed aubergine', 'Sesame, spring onion', '$12'], ['Dumplings, eight pieces', 'Mushroom or chicken', '$10']].map(([name, what, price]) => section(name, [[words(`**${name}**\n${what}`, { size: 16 }, gapless(0))], [words(`**${price}**`, { size: 16, align: 'right' }, gapless(0))]], { widths: [80, 20], gap: 10, stack: false, box: box(8, 40) })),
    section('Dessert', [[heading('Dessert is on us on Wednesday', 3, mid, gapless(0, 4)), words('Show this email when you order a main dish.', { align: 'center', size: 16 }, gapless(0))]], { box: box(20, 24, 20, { bg: '#ffeeda', radius: 12, outer: { top: 10, side: 40, bottom: 10 } }) }),
    cta('Book a table', '', {}, 'center', box(18, 32, 8)),
    words('Open Tuesday to Sunday, 12:00 to 22:00', { align: 'center', size: 15 }, box(6, 32, 30)),
    foot('#ffe7cf', '#6d4b35'),
  ]) },
  { id: 'release-notes', name: 'Release notes', category: 'Technology updates', about: 'Short, technical and easy to scan', words: 'technology software release changelog developer it', make: () => mail('Version 4.2: what changed', 'New, improved and fixed, in one minute.', { page: '#10182b', body: '#ffffff', text: '#38435a', heading: '#10182b', link: '#2450c8', button: '#2450c8', buttonRadius: 6, size: 15 }, [
    mast('Stackline', ['Docs', 'Status'], { color: '#ffffff' }, { bg: '#1b2642' }),
    hero('tech', 'A computer chip with speech bubbles and a paper plane'),
    heading('Version 4.2', 1, {}, box(28, 32, 2)),
    words('Hi {{first_name}}, this release is about speed. You do not have to do anything: it is switched on for {{company|your team}} already.'),
    section('New', [[words('**New**', { align: 'center', size: 14, color: '#0d5b34' }, box(4, 6, 4, { bg: '#d7f3e3', radius: 6 }))], [words('- Keys with an expiry date\n- A log of every sign-in', {}, gapless(2))]], { widths: [24, 76], gap: 18, stack: false, box: box(10, 32) }),
    section('Better', [[words('**Better**', { align: 'center', size: 14, color: '#1b3f9e' }, box(4, 6, 4, { bg: '#dfe8ff', radius: 6 }))], [words('- Builds finish in about half the time\n- Error messages say what to do', {}, gapless(2))]], { widths: [24, 76], gap: 18, stack: false, box: box(10, 32) }),
    section('Fixed', [[words('**Fixed**', { align: 'center', size: 14, color: '#8a3b06' }, box(4, 6, 4, { bg: '#ffe6d1', radius: 6 }))], [words('- Large files no longer stop at 99 percent\n- Dates follow your own time zone', {}, gapless(2))]], { widths: [24, 76], gap: 18, stack: false, box: box(10, 32) }),
    cta('Read all notes', '', {}, 'left', box(18, 32, 32)),
    room(1),
    foot('#eef1f7', '#4f5a70'),
  ]) },
]
export const emailTemplate = (id: string): EmailTemplate | undefined => EMAIL_TEMPLATES.find((t) => t.id === id)

/** The quick starts on the email page. */
export const STARTS = [
  { id: 'blank', name: 'New email', about: 'Start with an empty page', art: 'plane', template: null },
  { id: 'newsletter', name: 'Newsletter', about: 'News for your readers', art: 'news', template: 'weekly-briefing' },
  { id: 'promotion', name: 'Promotional email', about: 'An offer with one button', art: 'bag', template: 'weekend-sale' },
  { id: 'announcement', name: 'Announcement', about: 'One message, said clearly', art: 'bell', template: 'company-news' },
] as const
