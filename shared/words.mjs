/*
 * Words that belong together, used by the search in the browser and by the server. Every line is one
 * group: a search for one word also finds things that carry the others, only further down.
 */
const GROUPS = `
train railway rail station track locomotive tram metro subway
car vehicle automobile taxi drive traffic road garage
bus coach transport transportation transit
truck lorry delivery van freight cargo shipping logistics
plane airplane flight airport aviation travel
bicycle bike cycling cyclist
boat ship sailing harbor ferry yacht marine
travel trip journey vacation holiday tourism suitcase luggage passport
map location pin place navigation direction compass route
hotel bed room accommodation
beach sea ocean coast sand wave surf summer
mountain hill peak hiking climbing landscape
forest tree woods jungle nature
flower blossom bloom floral bouquet garden petal
plant leaf botanical greenery foliage herb houseplant
sun sunny sunrise sunset sunshine
moon night star sky space planet astronomy rocket galaxy
weather cloud rain storm snow umbrella thunder lightning
water drop liquid river lake fountain
fire flame hot burn campfire
animal pet wildlife zoo
dog puppy pet paw
cat kitten pet paw
bird feather wing owl parrot
fish aquarium underwater sea
insect butterfly bee bug ladybug
horse farm cow pig sheep chicken
food meal dish cooking kitchen restaurant recipe dinner lunch
fruit apple orange banana berry lemon strawberry
vegetable carrot tomato salad healthy vegan
bread bakery cake pastry dessert cupcake cookie sweet
coffee tea cafe cup mug espresso
drink beverage juice cocktail glass wine beer
pizza burger fries fast food sandwich
person people human man woman user portrait face
team group people crowd community colleagues teamwork
family parents children baby mother father kids
child children kid boy girl playground toy
friend friendship together hug
business office work company corporate meeting professional
meeting conference discussion presentation boardroom
handshake agreement deal partnership contract
presentation slide speaker lecture projector talk
money cash finance coin currency dollar euro bank payment wallet
bank finance savings piggy investment vault
chart graph statistics data analytics report diagram
growth increase progress profit arrow success
goal target aim success achievement strategy
success award trophy medal winner prize champion
idea lightbulb bulb creative inspiration innovation
job career hiring recruitment resume employee
time clock hour watch schedule deadline alarm timer
calendar date schedule event month planner
shopping shop store cart bag basket retail buy purchase
sale discount offer price deal tag promotion
gift present box surprise ribbon
marketing advertising campaign promotion megaphone announcement
megaphone announcement speaker loudspeaker news
education school learning study student teacher classroom training
training course workshop coaching lesson learning education
school classroom pupil backpack blackboard
university college graduation degree diploma campus
book reading library literature novel page
pencil pen write writing note notebook stationery
science laboratory experiment research chemistry microscope test
math mathematics calculator number geometry
medical medicine health healthcare hospital doctor clinic
doctor nurse physician surgeon stethoscope patient
hospital ambulance emergency clinic
medicine pill tablet capsule pharmacy drug vaccine syringe
heart love romance valentine cardiology
tooth dentist dental teeth smile
health wellness fitness healthy care
fitness gym workout exercise sport dumbbell training
yoga meditation relax calm wellness spa
sport sports game competition athlete
football soccer ball goal stadium
basketball tennis baseball volleyball golf ball
running runner marathon jogging
swimming pool swimmer
technology computer digital tech device electronics software
computer laptop desktop screen monitor keyboard
phone smartphone mobile telephone call device
internet web website online browser network
network connection wifi signal server cloud
security lock password key shield protection privacy safe
code programming developer software coding
robot artificial intelligence machine automation
camera photo photography picture image lens
video film movie cinema clapper recording
music song melody note guitar piano headphones sound
sound audio noise volume speaker
microphone podcast singing recording voice
email mail letter envelope message inbox
message chat conversation speech bubble comment talk
social media like share follow network post
search magnifier find explore
settings gear cog options tools
tool hammer wrench repair screwdriver construction
house home building property estate
building city architecture skyline urban tower skyscraper
furniture chair sofa table lamp interior
factory industry manufacturing production
construction builder helmet crane site
energy electricity power battery plug
recycle environment ecology green sustainable eco
globe world earth planet international global
flag country nation
law justice court legal scales judge
warning danger caution alert attention
check tick done complete approved yes
cross close no wrong delete cancel
arrow direction pointer next
star favorite rating review
party celebration birthday confetti balloon festive
birthday cake balloon candle party
christmas xmas santa winter snow reindeer holiday festive
halloween pumpkin ghost spooky witch bat
easter egg bunny spring
wedding bride groom ring marriage love
winter snow snowflake cold ice
spring flower blossom garden
autumn fall leaves pumpkin
summer sun beach vacation ice cream
fashion clothes clothing dress shirt style
shoe sneaker boot footwear
jewelry ring necklace diamond gem
beauty makeup cosmetics lipstick skincare
art painting paint brush palette artist drawing
abstract shape geometric modern pattern
background backdrop wallpaper texture
pattern seamless repeat print
texture paper grain fabric surface
gradient blend colorful color
frame border edge outline
border edge frame divider
divider separator line rule
circle round ring dot
square box rectangle
triangle pyramid delta
blob organic fluid splash
line stroke rule
cube box block solid
sphere ball globe round
speech bubble talk quote
quote quotation testimonial
badge label sticker emblem seal
ribbon banner label
emoji emoticon smiley smile face
happy smile joy laugh cheerful
sad cry tears unhappy
angry mad
cute kawaii adorable
cartoon comic character funny
click button mouse switch interface
swoosh whoosh transition swipe
bell ring chime notification alert
applause clapping crowd audience
rain thunder ambience nature
infographic timeline process steps diagram
timeline history milestones roadmap
process steps workflow flowchart procedure
flowchart diagram workflow decision
mockup device frame screen preview
phone mockup smartphone screen app
collage grid layout photos
`
const SPELLING = { colour: 'color', colours: 'color', centre: 'center', grey: 'gray', jewellery: 'jewelry', aeroplane: 'airplane', favourite: 'favorite', theatre: 'theater', photos: 'photo', images: 'image', pictures: 'picture', kids: 'child', people: 'people', leaves: 'leaf', children: 'child', teeth: 'tooth', stories: 'story' }

/** One plain form for a word, so "Trains", "train" and "TRAIN" are the same. */
export function stem(word) {
  const w = SPELLING[word] ?? word
  if (w.length > 4 && w.endsWith('ies')) return `${w.slice(0, -3)}y`
  if (w.length > 4 && /(ches|shes|sses|xes)$/.test(w)) return w.slice(0, -2)
  if (w.length > 3 && w.endsWith('s') && !/(ss|us|is)$/.test(w)) return w.slice(0, -1)
  return w
}
export const plain = (s) => String(s).normalize('NFKD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim()
export const tokens = (s) => { const p = plain(s); return p ? p.split(' ').map(stem) : [] }

const near = new Map()
for (const line of GROUPS.trim().split('\n')) {
  const list = [...new Set(line.split(' ').map(stem))]
  // The first word names the group. It is close to all the others; they are close to it and to their neighbours.
  list.forEach((w, i) => { const to = near.get(w) ?? new Map(); near.set(w, to); list.forEach((o, k) => { if (o !== w) to.set(o, Math.max(to.get(o) ?? 0, i === 0 || k === 0 ? 1 : 0.6)) }) })
}
/** Words close to this one, closest first. */
export const related = (word) => [...(near.get(stem(word)) ?? new Map())].sort((a, b) => b[1] - a[1]).map(([w]) => w)
export const nearness = (a, b) => near.get(a)?.get(b) ?? 0
export const VOCABULARY = [...near.keys()]
const known = new Set(VOCABULARY)
export const isWord = (w) => known.has(stem(w))
