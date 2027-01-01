import type { WorkbookDoc } from '@/types'
import { DAY, DEEP, MONEY, Page, SHARE, SOFT, TINT, WHOLE, day, workbook, type In } from './build'

/* The spreadsheet templates. The names and figures in them are made up. */

export interface SheetTemplate { id: string; name: string; group: string; line: string; make: () => WorkbookDoc }

const GOOD = ['#0b6b2c', '#e2f5e8'] as const, BAD = ['#b3261e', '#fde8e6'] as const, WAIT = ['#8a5300', '#fff2d9'] as const, CALM = ['#4b00a8', '#efe6fb'] as const
const total = { bold: true, fill: TINT, top: { kind: 'medium' as const, color: DEEP } }

function budget(): WorkbookDoc {
  const p = new Page('Budget', [190, 110, 110, 110, 24])
  p.title('Monthly budget', 'Fill in what you planned and what really happened.')
  p.facts(4, [['A', 'Left at the end of the month', '=C12-C24', MONEY], ['B', 'Income', '=C12', MONEY], ['C', 'Spent', '=C24', MONEY], ['D', 'Saved', '=IF(C12=0,0,A5/C12)', SHARE]])
  p.head('A7', ['Income', 'Planned', 'Actual', 'Difference']).put('A8', [['Salary', 3200, 3200], ['Side work', 400, 520], ['Interest', 15, 14.6], ['Other', 0, 60]]).put('A12', [['Total income', '=SUM(B8:B11)', '=SUM(C8:C11)', '=C12-B12']])
  p.head('A14', ['Expenses', 'Planned', 'Actual', 'Difference']).put('A15', [['Rent', 1150, 1150], ['Groceries', 420, 463.8], ['Electricity and water', 140, 128.45], ['Transport', 160, 171], ['Phone and internet', 55, 55], ['Health', 80, 35.5], ['Eating out', 150, 212.3], ['Clothes', 90, 64.95], ['Savings', 500, 500]])
  p.put('A24', [['Total expenses', '=SUM(B15:B23)', '=SUM(C15:C23)', '=B24-C24']])
  p.each('D', 8, 11, '=C#-B#').each('D', 15, 23, '=B#-C#').style('B8:D12', { nf: MONEY }).style('B15:D24', { nf: MONEY }).lines('A8:D11').lines('A15:D23').style('A12:D12', total).style('A24:D24', total)
  p.rule('D8:D12', { kind: 'test', test: 'lt', a: '0', style: { color: BAD[0] } }).rule('D15:D24', { kind: 'test', test: 'lt', a: '0', style: { color: BAD[0] } })
  p.chart('donut', 'A14:C23', 'Where the money goes', [560, 90, 430, 290], { range: p.range('A14:A23').split(':')[0] + ':' + p.range('B14:B23').split(':')[1] })
  p.chart('column', 'A14:C23', 'Planned and actual', [560, 400, 620, 300])
  return workbook([p])
}

const KINDS = ['Travel', 'Office', 'Software', 'Meals', 'Marketing', 'Equipment']
function expenses(): WorkbookDoc {
  const p = new Page('Expenses', [110, 170, 110, 120, 100, 100, 110, 80], DEEP), q = new Page('By category', [150, 120, 90])
  const rows: In[][] = [[day(1), 'Northline Rail', 'Travel', 'Maya Ortiz', 86.4, 0.1], [day(2), 'Paper & Pine', 'Office', 'Sam Reyes', 42.15, 0.12], [day(3), 'Cloudwork Suite', 'Software', 'Company card', 129, 0.12], [day(5), 'Corner Kitchen', 'Meals', 'Maya Ortiz', 58.9, 0.1], [day(8), 'Bright Ads', 'Marketing', 'Company card', 350, 0.12], [day(9), 'Desk Depot', 'Equipment', 'Company card', 415.5, 0.12], [day(12), 'Harbor Taxi', 'Travel', 'Sam Reyes', 24.6, 0.1], [day(15), 'Printworks', 'Marketing', 'Sam Reyes', 118, 0.12], [day(17), 'Mailflow', 'Software', 'Company card', 39, 0.12], [day(20), 'Noon Bistro', 'Meals', 'Lee Tan', 73.25, 0.1]]
  p.title('Business expenses', 'One line for every receipt. The second sheet adds them up by category.')
  p.facts(4, [['A', 'Receipts', '=COUNT(E8:E200)', WHOLE], ['B', 'Total with tax', '=SUM(G8:G200)', MONEY], ['C', 'Tax', '=B5-SUM(E8:E200)', MONEY], ['D', 'No receipt yet', '=COUNTIFS(E8:E200,">0",H8:H200,FALSE)', WHOLE]])
  p.head('A7', ['Date', 'Paid to', 'Category', 'Paid by', 'Net', 'Tax rate', 'Total', 'Receipt']).put('A8', rows).put('H8', rows.map((_, i) => [i !== 6 && i !== 9]))
  p.each('G', 8, 60, '=IF(E#="","",ROUND(E#*(1+F#),2))').style('A8:A60', { nf: DAY, align: 'left' }).style('E8:E60', { nf: MONEY }).style('F8:F60', { nf: '0%' }).style('G8:G60', { nf: MONEY, bold: true }).lines('A8:H60')
  p.list('C8:C200', KINDS).check('H8:H60', { kind: 'checkbox', action: 'warn' }).check('E8:E200', { kind: 'number', test: 'gte', a: '0', action: 'stop', help: 'The amount before tax' }); p.freezeRows = 7
  q.title('By category', 'Works itself out from the Expenses sheet.').head('A4', ['Category', 'Total', 'Share']).put('A5', KINDS.map((k) => [k])).each('B', 5, 10, '=SUMIF(Expenses!$C$8:$C$200,A#,Expenses!$G$8:$G$200)', { nf: MONEY }).each('C', 5, 10, '=IF($B$11=0,0,B#/$B$11)', { nf: SHARE }).put('A11', [['Total', '=SUM(B5:B10)', '=SUM(C5:C10)']]).style('B11', { nf: MONEY }).style('C11', { nf: SHARE }).lines('A5:C10').style('A11:C11', total)
  q.chart('bar', 'A4:B10', 'Spending by category', [400, 80, 520, 300], { legend: 'none' })
  return workbook([p, q])
}

function sales(): WorkbookDoc {
  const goods = ['Desk lamp', 'Office chair', 'Monitor arm', 'Notebook set'], parts = ['North', 'South', 'East', 'West'], price = [38.5, 189, 74.9, 16.2]
  const p = new Page('Sales', [110, 140, 100, 80, 100, 120, 130], DEEP), q = new Page('Summary', [150, 90, 130, 24, 120, 130])
  const rows: In[][] = Array.from({ length: 18 }, (_, i) => { const g = (i * 7 + 2) % 4; return [day(i + 1), goods[g], parts[(i * i + i * 3 + (i >> 2)) % 4], ((i * 11) % 9) + 2 + (g === 3 ? 10 : 0), price[g]] }), who = ['Maya Ortiz', 'Sam Reyes', 'Lee Tan']
  p.title('Sales tracking', 'Add a line for every sale. The Summary sheet and its charts follow.')
  p.facts(4, [['A', 'Sales', '=COUNT(D8:D500)', WHOLE], ['B', 'Revenue', '=SUM(F8:F500)', MONEY], ['C', 'Average', '=IFERROR(AVERAGE(F8:F500),0)', MONEY]])
  p.head('A7', ['Date', 'Product', 'Region', 'Units', 'Price', 'Revenue', 'Sold by']).put('A8', rows).put('G8', rows.map((_, i) => [who[i % 3]])).each('F', 8, 80, '=IF(D#="","",D#*E#)', { nf: MONEY, bold: true }).style('A8:A80', { nf: DAY, align: 'left' }).style('D8:D80', { nf: WHOLE }).style('E8:E80', { nf: MONEY }).lines('A8:G80')
  p.list('B8:B500', goods).list('C8:C500', parts).check('D8:D500', { kind: 'whole', test: 'gt', a: '0', action: 'stop', help: 'A whole number above 0' }).rule('F8:F500', { kind: 'bar', colors: ['#d9b8f5'] }); p.freezeRows = 7
  q.title('Sales summary', 'Works itself out from the Sales sheet.')
  q.head('A4', ['Product', 'Units', 'Revenue']).put('A5', goods.map((g) => [g])).each('B', 5, 8, '=SUMIF(Sales!$B$8:$B$500,A#,Sales!$D$8:$D$500)', { nf: WHOLE }).each('C', 5, 8, '=SUMIF(Sales!$B$8:$B$500,A#,Sales!$F$8:$F$500)', { nf: MONEY }).put('A9', [['Total', '=SUM(B5:B8)', '=SUM(C5:C8)']]).style('C9', { nf: MONEY }).lines('A5:C8').style('A9:C9', total)
  q.head('E4', ['Region', 'Revenue']).put('E5', parts.map((g) => [g])).each('F', 5, 8, '=SUMIF(Sales!$C$8:$C$500,E#,Sales!$F$8:$F$500)', { nf: MONEY }).put('E9', [['Total', '=SUM(F5:F8)']]).style('F9', { nf: MONEY }).lines('E5:F8').style('E9:F9', total)
  q.chart('column', 'E4:F8', 'Revenue by region', [20, 290, 400, 280], { legend: 'none' }).chart('donut', 'E4:F8', 'Share of each region', [440, 290, 380, 280])
  return workbook([p, q])
}

function inventory(): WorkbookDoc {
  const p = new Page('Inventory', [90, 190, 110, 90, 90, 100, 120, 110])
  const rows: In[][] = [['A-1001', 'Paper cups, 250 ml', 'Shelf A', 1200, 500, 0.06], ['A-1002', 'Paper lids', 'Shelf A', 380, 500, 0.03], ['B-2040', 'Coffee beans, 1 kg', 'Store room', 46, 20, 14.8], ['B-2041', 'Decaf beans, 1 kg', 'Store room', 9, 10, 15.9], ['C-3105', 'Oat milk, 1 l', 'Fridge', 72, 40, 1.95], ['C-3106', 'Whole milk, 1 l', 'Fridge', 0, 40, 1.1], ['D-4001', 'Napkins, 500', 'Shelf B', 18, 12, 4.25], ['D-4002', 'Wooden stirrers', 'Shelf B', 2600, 800, 0.01], ['E-5010', 'Cleaning tablets', 'Cupboard', 14, 15, 0.7], ['E-5011', 'Milk jug, 600 ml', 'Cupboard', 6, 2, 12.4]]
  p.title('Inventory', 'Status turns to "Order" when the stock falls to the level you set.')
  p.facts(4, [['B', 'Items', '=COUNTA(B8:B300)', WHOLE], ['C', 'To order', '=COUNTIF(H8:H300,"Order")', WHOLE], ['D', 'Sold out', '=COUNTIF(H8:H300,"Sold out")', WHOLE], ['G', 'Stock value', '=SUM(G8:G300)', MONEY]])
  p.head('A7', ['Code', 'Item', 'Place', 'In stock', 'Order at', 'Unit cost', 'Value', 'Status']).put('A8', rows).each('G', 8, 60, '=IF(B#="","",D#*F#)', { nf: MONEY }).each('H', 8, 60, '=IF(B#="","",IFS(D#=0,"Sold out",D#<=E#,"Order",TRUE,"Fine"))', { align: 'center' }).style('D8:E60', { nf: WHOLE }).style('F8:F60', { nf: MONEY }).lines('A8:H60')
  p.word('H8:H300', 'Order', ...WAIT).word('H8:H300', 'Sold out', ...BAD).word('H8:H300', 'Fine', ...GOOD).rule('A8:A300', { kind: 'test', test: 'duplicate', style: { color: BAD[0], bold: true } }).check('D8:E300', { kind: 'whole', test: 'gte', a: '0', action: 'stop' }); p.freezeRows = 7; p.freezeCols = 2
  return workbook([p])
}

function attendance(): WorkbookDoc {
  const p = new Page('Attendance', [150, ...Array.from({ length: 31 }, () => 32), 70, 70, 70, 70]), people = ['Maya Ortiz', 'Sam Reyes', 'Lee Tan', 'Noor Haddad', 'Ivo Marek', 'Ana Silva', 'Tom Becker', 'Yuki Mori']
  p.title('Employee attendance', 'P present, A absent, L late, S sick, H holiday. Pick a letter for each day.').put('A4', [['Month', null]], { color: SOFT }).put('B4', [[day(0)]], { nf: 'mmmm yyyy', bold: true, align: 'left' })
  p.head('A6', ['Name', ...Array.from({ length: 31 }, () => ''), 'Present', 'Absent', 'Late', 'Rate']).each('B', 6, 6, '=B4')
  const col = (i: number) => { let s = ''; for (let n = i + 1; n > 0; n = Math.floor((n - 1) / 26)) s = String.fromCharCode(65 + ((n - 1) % 26)) + s; return s }
  for (let d = 0; d < 31; d++) p.each(col(d + 1), 6, 6, d ? `=IF(${col(d)}6="","",IF(MONTH(${col(d)}6+1)=MONTH($B$4),${col(d)}6+1,""))` : '=B4', { nf: 'd', align: 'center' })
  p.put('A7', people.map((n) => [n]))
  people.forEach((_n, r) => p.put(`B${r + 7}`, [Array.from({ length: 20 }, (_x, d) => { const w = (new Date((day(d) - 25_569) * 86_400_000)).getUTCDay(), k = (r * 13 + d * 7) % 29; return w === 0 || w === 6 ? '' : k === 3 ? 'A' : k === 11 ? 'L' : k === 17 ? 'S' : 'P' })]))
  p.style('B7:AF26', { align: 'center' }).each('AG', 7, 26, '=IF($A#="","",COUNTIF($B#:$AF#,"P")+COUNTIF($B#:$AF#,"L"))').each('AH', 7, 26, '=IF($A#="","",COUNTIF($B#:$AF#,"A"))').each('AI', 7, 26, '=IF($A#="","",COUNTIF($B#:$AF#,"L"))').each('AJ', 7, 26, '=IF(OR($A#="",COUNTA($B#:$AF#)=0),"",AG#/COUNTA($B#:$AF#))', { nf: '0%', bold: true }).lines('A7:AJ26')
  p.list('B7:AF26', ['P', 'A', 'L', 'S', 'H']).word('B7:AF26', 'P', ...GOOD).word('B7:AF26', 'A', ...BAD).word('B7:AF26', 'L', ...WAIT).word('B7:AF26', 'S', ...CALM).word('B7:AF26', 'H', '#5a5266', '#ece9f0'); p.freezeRows = 6; p.freezeCols = 1
  return workbook([p])
}

function grades(): WorkbookDoc {
  const p = new Page('Grades', [170, 90, 90, 90, 90, 90, 100, 70, 70])
  const names = ['Amelia Cruz', 'Ben Okafor', 'Chloe Lin', 'Daniel Weiss', 'Elena Rossi', 'Farid Nasser', 'Grace Kim', 'Hugo Lopez', 'Isla Murray', 'Jonas Berg']
  p.title('Student grades', 'The weights say how much each part counts. Marks go from 0 to 100.')
  p.head('A4', ['Student', 'Homework', 'Quiz 1', 'Quiz 2', 'Project', 'Exam', 'Final mark', 'Grade', 'Rank']).put('A5', [['Weight', 0.15, 0.15, 0.15, 0.2, 0.35, '=SUM(B5:F5)']], { color: SOFT, fill: TINT }).style('B5:G5', { nf: '0%' }).style('H5:I5', { fill: TINT })
  p.put('A6', names.map((n, i) => [n, 62 + ((i * 17) % 37), 55 + ((i * 23) % 44), 58 + ((i * 29) % 41), 65 + ((i * 11) % 34), 50 + ((i * 31) % 48)]))
  p.each('G', 6, 45, '=IF(COUNT(B#:F#)=0,"",SUMPRODUCT($B$5:$F$5,B#:F#)/SUM($B$5:$F$5))', { nf: '0.0', bold: true }).each('H', 6, 45, '=IF(G#="","",IFS(G#>=90,"A",G#>=80,"B",G#>=70,"C",G#>=60,"D",TRUE,"F"))', { align: 'center' }).each('I', 6, 45, '=IF(G#="","",RANK(G#,$G$6:$G$45))', { align: 'center' }).lines('A6:I45')
  p.head('K4', ['Result', 'Value']).put('K5', [['Average', '=AVERAGE(G6:G45)'], ['Median', '=MEDIAN(G6:G45)'], ['Highest', '=MAX(G6:G45)'], ['Lowest', '=MIN(G6:G45)'], ['Spread', '=STDEV(G6:G45)']]).style('L5:L9', { nf: '0.0' }).lines('K5:L9')
  p.head('K11', ['Grade', 'Students']).put('K12', ['A', 'B', 'C', 'D', 'F'].map((g) => [g])).each('L', 12, 16, '=COUNTIF($H$6:$H$45,K#)').lines('K12:L16').chart('column', 'K11:L16', 'Students per grade', [990, 410, 380, 260], { legend: 'none' })
  p.check('B6:F45', { kind: 'number', test: 'between', a: '0', b: '100', action: 'stop', help: 'A mark from 0 to 100' }).rule('G6:G45', { kind: 'scale', colors: ['#f7c9c4', '#fff3cf', '#bfe7cb'] }); p.freezeRows = 5; p.freezeCols = 1
  return workbook([p])
}

function project(): WorkbookDoc {
  const p = new Page('Tasks', [220, 120, 110, 130, 70, 100, 120, 200]), states = ['Not started', 'In progress', 'Waiting', 'Done']
  const rows: In[][] = [['Agree on goals', 'Maya Ortiz', 0, 2, 1, 'Done', 'Signed off by the client'], ['Research', 'Lee Tan', 2, 7, 1, 'Done', ''], ['First drafts', 'Sam Reyes', 6, 13, 0.8, 'In progress', 'Two of three are ready'], ['Review round', 'Maya Ortiz', 13, 15, 0.2, 'Waiting', 'Needs feedback'], ['Final design', 'Sam Reyes', 15, 22, 0, 'Not started', ''], ['Build', 'Ivo Marek', 20, 34, 0, 'Not started', ''], ['Testing', 'Ana Silva', 32, 38, 0, 'Not started', ''], ['Launch', 'Maya Ortiz', 40, 41, 0, 'Not started', 'Pick a quiet day']]
  p.title('Project tracking', 'Set the progress of each task. Late ones turn red by themselves.')
  p.facts(4, [['A', 'Progress, by days of work', '=IFERROR(SUMPRODUCT(E8:E15,F8:F15)/SUM(E8:E15),0)', '0%'], ['B', 'Tasks', '=COUNTA(A8:A200)', WHOLE], ['C', 'Done', '=COUNTIF(G8:G200,"Done")', WHOLE], ['D', 'Last day', '=MAX(D8:D200)', DAY]])
  p.head('A7', ['Task', 'Who', 'Start', 'End', 'Days', 'Progress', 'Status', 'Note']).put('A8', rows.map(([t, w, a, b, , , n]) => [t, w, day(Number(a)), day(Number(b)), null, null, null, n])).put('F8', rows.map((r) => [r[4], r[5]])).each('E', 8, 60, '=IF(OR(C#="",D#=""),"",D#-C#+1)', { nf: '0', align: 'center' }).style('C8:D60', { nf: DAY, align: 'left' }).style('F8:F60', { nf: '0%' }).lines('A8:H60')
  p.list('G8:G200', states).check('F8:F200', { kind: 'number', test: 'between', a: '0', b: '1', action: 'stop', help: 'From 0% to 100%' }).check('D8:D200', { kind: 'formula', a: '=OR(D8="",D8>=C8)', action: 'warn', help: 'The end comes after the start' })
  p.rule('F8:F200', { kind: 'bar', colors: ['#cfa5f2'] }).rule('D8:D200', { kind: 'test', test: 'formula', a: '=AND($D8<>"",$D8<TODAY(),$G8<>"Done")', style: { color: BAD[0], bold: true } }).word('G8:G200', 'Done', ...GOOD).word('G8:G200', 'In progress', ...CALM).word('G8:G200', 'Waiting', ...WAIT); p.freezeRows = 7; p.freezeCols = 1
  return workbook([p])
}

function finance(): WorkbookDoc {
  const p = new Page('Income statement', [210, 110, 110, 110, 110, 120]), nf = '#,##0;[Red]-#,##0'
  p.title('Financial report', 'Income statement by quarter. Change the white cells. The shaded ones work themselves out.')
  p.head('A4', ['', 'Quarter 1', 'Quarter 2', 'Quarter 3', 'Quarter 4', 'Year'], { align: 'right' })
  p.put('A5', [['Product sales', 48200, 51750, 49900, 63400], ['Services', 17400, 18950, 21200, 22600], ['Revenue'], ['Cost of goods', 19300, 20600, 20050, 25900], ['Gross profit'], ['Salaries', 21500, 21500, 22800, 22800], ['Rent and utilities', 5400, 5400, 5400, 5650], ['Marketing', 3200, 4100, 3600, 6200], ['Other costs', 1850, 2240, 1980, 2410], ['Operating costs'], ['Profit before tax'], ['Tax, 25%'], ['Net profit'], [], ['Gross margin'], ['Net margin']])
  for (const c of ['B', 'C', 'D', 'E', 'F']) {
    if (c === 'F') for (const r of [5, 6, 8, 10, 11, 12, 13]) p.put(`F${r}`, [[`=SUM(B${r}:E${r})`]])
    for (const [r, f] of [[7, '=C5+C6'], [9, '=C7-C8'], [14, '=SUM(C10:C13)'], [15, '=C9-C14'], [16, '=ROUND(MAX(0,C15)*0.25,0)'], [17, '=C15-C16'], [19, '=IF(C7=0,0,C9/C7)'], [20, '=IF(C7=0,0,C17/C7)']] as [number, string][]) p.put(`${c}${r}`, [[c === 'F' && r === 16 ? '=SUM(B16:E16)' : f.replace(/C(\d)/g, `${c}$1`)]])
  }
  p.style('B5:F17', { nf }).style('B19:F20', { nf: SHARE }).lines('A5:F16').style('F5:F20', { bold: true }); for (const r of [7, 9, 14, 15]) p.style(`A${r}:F${r}`, { bold: true, fill: TINT }); p.style('A17:F17', total)
  p.chart('combo', 'A4:E4', 'Revenue, costs and net profit', [820, 80, 520, 320], { range: p.range('H26:L29'), as: { 0: 'column', 1: 'column', 2: 'line' }, byRow: true })
  p.put('H25', [['Figures for the chart']], { color: SOFT }).put('H26', [['', '=B4', '=C4', '=D4', '=E4'], ['Revenue', '=B7', '=C7', '=D7', '=E7'], ['Operating costs', '=B14', '=C14', '=D14', '=E14'], ['Net profit', '=B17', '=C17', '=D17', '=E17']]).style('I27:L29', { nf }); p.colInfo.s8 = 130; p.freezeRows = 4; p.freezeCols = 1
  return workbook([p])
}

function invoices(): WorkbookDoc {
  const p = new Page('Invoices', [90, 170, 110, 110, 110, 110, 110, 110])
  const rows: In[][] = [['INV-041', 'Harbor Studio', -52, -22, 1840, 1840], ['INV-042', 'Bluebird Cafe', -45, -15, 620, 300], ['INV-043', 'Oak & Co', -38, -8, 2310, 0], ['INV-044', 'Mira Clinic', -20, 10, 980, 980], ['INV-045', 'Harbor Studio', -12, 18, 1450, 0], ['INV-046', 'Nova Fitness', -6, 24, 760, 0], ['INV-047', 'Oak & Co', -2, 28, 1290, 0]]
  p.title('Invoice tracking', 'The status follows from the due date and what has been paid.')
  p.facts(4, [['B', 'Still to come in', '=SUM(G8:G300)', MONEY], ['C', 'Overdue', '=SUMIF(H8:H300,"Overdue",G8:G300)', MONEY], ['E', 'Invoiced', '=SUM(E8:E300)', MONEY], ['F', 'Paid', '=SUM(F8:F300)', MONEY]])
  p.head('A7', ['Number', 'Client', 'Issued', 'Due', 'Amount', 'Paid', 'Open', 'Status']).put('A8', rows.map((r) => [r[0], r[1], day(Number(r[2]) + 15), day(Number(r[3]) + 15), r[4], r[5]])).each('G', 8, 60, '=IF(E#="","",E#-F#)', { nf: MONEY, bold: true }).each('H', 8, 60, '=IF(E#="","",IFS(G#<=0,"Paid",D#<TODAY(),"Overdue",F#>0,"Partly paid",TRUE,"Open"))', { align: 'center' }).style('C8:D60', { nf: DAY, align: 'left' }).style('E8:F60', { nf: MONEY }).lines('A8:H60')
  p.word('H8:H300', 'Paid', ...GOOD).word('H8:H300', 'Overdue', ...BAD).word('H8:H300', 'Partly paid', ...WAIT).word('H8:H300', 'Open', ...CALM).rule('A8:A300', { kind: 'test', test: 'duplicate', style: { color: BAD[0], bold: true } }).check('E8:F300', { kind: 'number', test: 'gte', a: '0', action: 'stop' }).check('C8:D300', { kind: 'date', action: 'stop' }); p.freezeRows = 7
  return workbook([p])
}

function marketing(): WorkbookDoc {
  const p = new Page('Channels', [150, 100, 120, 100, 90, 100, 90, 90, 100])
  p.title('Marketing analytics', 'What each channel costs and brings in. Type in the figures from your own accounts.')
  p.facts(4, [['A', 'Spend', '=SUM(B8:B40)', MONEY], ['C', 'Leads', '=SUM(E8:E40)', WHOLE], ['D', 'Cost per lead', '=IFERROR(A5/C5,0)', MONEY], ['F', 'Return', '=IFERROR(SUM(F8:F40)/A5,0)', '0.0"x"']])
  p.head('A7', ['Channel', 'Spend', 'Impressions', 'Clicks', 'Leads', 'Revenue', 'Click rate', 'Per click', 'Per lead']).put('A8', [['Search ads', 1450, 86400, 3120, 148, 6900], ['Social ads', 980, 214000, 2870, 96, 3850], ['Newsletter', 120, 18600, 1410, 83, 4120], ['Video', 640, 97800, 890, 21, 1040], ['Partners', 400, 12200, 610, 44, 2360], ['Events', 1200, 3100, 260, 38, 2900]])
  p.each('G', 8, 30, '=IF(N(C#)=0,"",D#/C#)', { nf: '0.00%' }).each('H', 8, 30, '=IF(N(D#)=0,"",B#/D#)', { nf: MONEY }).each('I', 8, 30, '=IF(N(E#)=0,"",B#/E#)', { nf: MONEY, bold: true }).style('B8:B30', { nf: MONEY }).style('F8:F30', { nf: MONEY }).style('C8:E30', { nf: WHOLE }).lines('A8:I30').rule('I8:I30', { kind: 'scale', colors: ['#bfe7cb', '#fff3cf', '#f7c9c4'] })
  p.chart('column', 'A7:B13', 'Spend by channel', [980, 80, 460, 280], { legend: 'none' }).chart('scatter', 'D7:E13', 'Clicks and leads', [980, 380, 460, 280], { headCol: true, legend: 'none', xTitle: 'Clicks', yTitle: 'Leads' }); p.freezeRows = 7; p.freezeCols = 1
  return workbook([p])
}

function customers(): WorkbookDoc {
  const p = new Page('Customers', [150, 160, 210, 130, 110, 110, 110, 100, 200]), stages = ['New', 'Talking', 'Customer', 'Lost']
  const rows: In[][] = [['Amelia Cruz', 'Harbor Studio', 'amelia@example.com', '555 0101', 'Lisbon', 'Customer', -3, 'Prefers email'], ['Ben Okafor', 'Bluebird Cafe', 'ben@example.com', '555 0102', 'Lagos', 'Customer', -34, 'Renewal in spring'], ['Chloe Lin', 'Oak & Co', 'chloe@example.com', '555 0103', 'Taipei', 'Talking', -9, 'Sent an offer'], ['Daniel Weiss', 'Mira Clinic', 'daniel@example.com', '555 0104', 'Vienna', 'New', -1, 'Met at a fair'], ['Elena Rossi', 'Nova Fitness', 'elena@example.com', '555 0105', 'Milan', 'Talking', -41, 'Asked to call again'], ['Farid Nasser', 'Cedar Books', 'farid@example.com', '555 0106', 'Amman', 'Lost', -80, 'Chose another supplier']]
  p.title('Customer database', 'People you have not spoken to for 30 days are marked.')
  p.facts(4, [['A', 'Contacts', '=COUNTA(A8:A1000)', WHOLE], ['B', 'Customers', '=COUNTIF(F8:F1000,"Customer")', WHOLE], ['C', 'Not spoken to for 30 days', '=COUNTIF(H8:H1000,">30")', WHOLE]])
  p.head('A7', ['Name', 'Company', 'Email', 'Phone', 'City', 'Stage', 'Last contact', 'Days ago', 'Note']).put('A8', rows.map((r) => [...r.slice(0, 6), day(Number(r[6])), null, r[7]])).each('H', 8, 100, '=IF(G#="","",MAX(0,TODAY()-G#))', { nf: '0', align: 'center' }).style('G8:G100', { nf: DAY, align: 'left' }).lines('A8:I100')
  p.list('F8:F1000', stages).word('F8:F1000', 'Customer', ...GOOD).word('F8:F1000', 'Talking', ...CALM).word('F8:F1000', 'New', ...WAIT).word('F8:F1000', 'Lost', '#5a5266', '#ece9f0').rule('H8:H1000', { kind: 'test', test: 'formula', a: '=AND(ISNUMBER($H8),$H8>30,$F8<>"Lost")', style: { color: BAD[0], bold: true } }).rule('C8:C1000', { kind: 'test', test: 'duplicate', style: { color: BAD[0] } }).check('C8:C1000', { kind: 'formula', a: '=ISNUMBER(FIND("@",C8))', action: 'warn', help: 'An email address' }).check('G8:G1000', { kind: 'date', action: 'stop' }); p.freezeRows = 7; p.freezeCols = 1
  return workbook([p])
}

function event(): WorkbookDoc {
  const p = new Page('To do', [60, 260, 130, 120, 120], DEEP), q = new Page('Budget', [190, 110, 110, 110]), g = new Page('Guests', [180, 210, 110, 90, 160])
  p.title('Event planning', 'Tick off what is done. The other sheets hold the budget and the guests.').facts(4, [['B', 'Done', '=IFERROR(COUNTIF(A8:A60,TRUE)/COUNTA(B8:B60),0)', '0%'], ['C', 'Guests coming', '=SUMIF(Guests!C5:C300,"Yes",Guests!D5:D300)', WHOLE], ['D', 'Left to spend', '=Budget!B12-Budget!C12', MONEY]])
  p.head('A7', ['Done', 'Task', 'Who', 'By', 'Area']).put('A8', [[true, 'Pick a date', 'Maya', day(0), 'Basics'], [true, 'Book the venue', 'Maya', day(4), 'Venue'], [true, 'Send invitations', 'Lee', day(9), 'Guests'], [false, 'Order food and drinks', 'Sam', day(16), 'Food'], [false, 'Rent sound and lights', 'Ivo', day(18), 'Venue'], [false, 'Print name tags', 'Lee', day(22), 'Guests'], [false, 'Plan the seating', 'Lee', day(24), 'Guests'], [false, 'Thank-you notes', 'Maya', day(33), 'Basics']]).style('D8:D60', { nf: DAY, align: 'left' }).lines('A8:E40').check('A8:A40', { kind: 'checkbox', action: 'warn' }).rule('B8:B60', { kind: 'test', test: 'formula', a: '=$A8=TRUE', style: { color: SOFT, strike: true } }); p.freezeRows = 7
  q.title('Budget', 'What it should cost, and what it did.').head('A4', ['Item', 'Planned', 'Paid', 'Left']).put('A5', [['Venue', 1800, 900], ['Food and drinks', 2400, 0], ['Sound and lights', 650, 0], ['Decoration', 300, 120.5], ['Printing', 180, 96], ['Music', 500, 0], ['Spare', 400, 0]]).put('A12', [['Total', '=SUM(B5:B11)', '=SUM(C5:C11)', '=B12-C12']]).each('D', 5, 11, '=B#-C#').style('B5:D12', { nf: MONEY }).lines('A5:D11').style('A12:D12', total).chart('bar', 'A4:C11', 'Planned and paid', [560, 80, 500, 320])
  g.title('Guests', 'Count every person, also the ones they bring.').head('A4', ['Name', 'Email', 'Coming', 'People', 'Food']).put('A5', [['Amelia Cruz', 'amelia@example.com', 'Yes', 2, ''], ['Ben Okafor', 'ben@example.com', 'Yes', 1, 'Vegetarian'], ['Chloe Lin', 'chloe@example.com', 'Maybe', 2, ''], ['Daniel Weiss', 'daniel@example.com', 'No', 1, ''], ['Elena Rossi', 'elena@example.com', 'Yes', 3, 'No nuts']]).lines('A5:E60').list('C5:C300', ['Yes', 'Maybe', 'No']).word('C5:C300', 'Yes', ...GOOD).word('C5:C300', 'Maybe', ...WAIT).word('C5:C300', 'No', ...BAD); g.freezeRows = 4
  return workbook([p, q, g])
}

function schedule(): WorkbookDoc {
  const p = new Page('Week', [80, 130, 130, 130, 130, 130, 130, 130]), first = day(0) - ((day(0) + 5) % 7), kinds: [string, readonly [string, string]][] = [['Meeting', CALM], ['Focus', GOOD], ['Class', WAIT], ['Break', ['#5a5266', '#ece9f0']], ['Sport', BAD]]
  p.title('Weekly schedule', 'Change the first Monday, and pick what each hour is for.').put('A4', [['Week of', first]]).style('A4', { color: SOFT }).style('B4', { nf: DAY, bold: true, align: 'left' }).head('A6', ['Time'], { align: 'center' })
  'BCDEFGH'.split('').forEach((c, i) => p.head(`${c}6`, [i ? `=B4+${i}`.replace('B4', '$B$4') : '=$B$4'], { nf: 'ddd d mmm', align: 'center' }))
  p.put('A7', Array.from({ length: 13 }, (_, i) => [(7 + i) / 24])).style('A7:A19', { nf: 'hh:mm', align: 'center', color: SOFT }).style('B7:H19', { align: 'center', valign: 'middle' }).lines('A7:H19')
  for (let r = 7; r < 20; r++) p.rowInfo[`s${r}`] = 32
  p.put('B9', [['Meeting', 'Focus', 'Meeting', 'Focus', 'Focus'], ['Focus', 'Focus', 'Meeting', 'Focus', 'Meeting'], ['Focus', 'Class', 'Focus', 'Class', 'Focus']]).put('B12', [['Break', 'Break', 'Break', 'Break', 'Break']]).put('B14', [['Class', 'Meeting', 'Class', 'Meeting', 'Focus']]).put('B17', [['Sport', '', 'Sport', '', '', 'Sport']])
  p.list('B7:H19', kinds.map((k) => k[0])); for (const [w, c] of kinds) p.word('B7:H19', w, ...(c as [string, string]))
  p.head('J6', ['Kind', 'Hours']).put('J7', kinds.map((k) => [k[0]])).each('K', 7, 11, '=COUNTIF($B$7:$H$19,J#)').lines('J7:K11').chart('donut', 'J6:K11', 'Hours this week', [1110, 330, 340, 250]); p.freezeRows = 6; p.freezeCols = 1
  return workbook([p])
}

function collection(): WorkbookDoc {
  const p = new Page('Answers', [110, 150, 110, 90, 110, 330], DEEP), q = new Page('Results', [170, 110, 90]), ages = ['Under 18', '18 to 29', '30 to 44', '45 to 59', '60 and over']
  const said = ['Very easy to use', 'Took a while to load', '', 'I like the colors', 'Please add a dark mode', '', 'Helpful staff', 'Could be cheaper', '', 'Works well on my phone', 'Great', 'I got lost in the menu']
  p.title('Data collection', 'One line for every answer. The Results sheet counts them.').head('A4', ['Date', 'Name', 'Age', 'Rating', 'Would come back', 'Comment']).put('A5', said.map((t, i) => [day(i), `Person ${i + 1}`, ages[(i * 3 + 1) % 5], [5, 3, 4, 4, 5, 2, 5, 3, 4, 5, 5, 2][i], i % 6 !== 5, t])).style('A5:A200', { nf: DAY, align: 'left' }).style('D5:D200', { align: 'center' }).style('F5:F200', { wrap: true }).lines('A5:F60')
  p.list('C5:C1000', ages).check('D5:D1000', { kind: 'whole', test: 'between', a: '1', b: '5', action: 'stop', help: 'From 1 to 5' }).check('E5:E60', { kind: 'checkbox', action: 'warn' }).check('A5:A1000', { kind: 'date', action: 'stop' }); p.freezeRows = 4
  q.title('Results', 'Works itself out from the Answers sheet.').facts(4, [['A', 'Answers', '=COUNT(Answers!D5:D1000)', WHOLE], ['B', 'Average rating', '=IFERROR(AVERAGE(Answers!D5:D1000),0)', '0.0'], ['C', 'Come back', '=IFERROR(COUNTIF(Answers!E5:E1000,TRUE)/A5,0)', '0%']])
  q.head('A7', ['Rating', 'Answers', 'Share']).put('A8', [5, 4, 3, 2, 1].map((n) => [n])).style('A8:A12', { align: 'left', nf: '0" of 5"' }).each('B', 8, 12, '=COUNTIF(Answers!$D$5:$D$1000,A#)').each('C', 8, 12, '=IF($A$5=0,0,B#/$A$5)', { nf: '0%' }).lines('A8:C12').head('A14', ['Age', 'Answers', 'Rating']).put('A15', ages.map((a) => [a])).each('B', 15, 19, '=COUNTIF(Answers!$C$5:$C$1000,A#)').each('C', 15, 19, '=IFERROR(AVERAGEIF(Answers!$C$5:$C$1000,A#,Answers!$D$5:$D$1000),"")', { nf: '0.0' }).lines('A15:C19')
  q.chart('bar', 'A7:B12', 'How people rated it', [420, 80, 440, 260], { legend: 'none' }).chart('column', 'A14:B19', 'Answers by age', [420, 360, 440, 260], { legend: 'none' })
  return workbook([p, q])
}

export const TEMPLATES: SheetTemplate[] = [
  { id: 'budget', name: 'Personal budget', group: 'Money', line: 'Plan income and spending', make: budget },
  { id: 'expenses', name: 'Business expenses', group: 'Money', line: 'Receipts, tax and categories', make: expenses },
  { id: 'finance', name: 'Financial report', group: 'Money', line: 'Income statement by quarter', make: finance },
  { id: 'invoices', name: 'Invoice tracking', group: 'Money', line: 'Who has paid and who is late', make: invoices },
  { id: 'sales', name: 'Sales tracking', group: 'Business', line: 'Sales by product and region', make: sales },
  { id: 'inventory', name: 'Inventory', group: 'Business', line: 'Stock levels and what to order', make: inventory },
  { id: 'marketing', name: 'Marketing analytics', group: 'Business', line: 'Cost and return of each channel', make: marketing },
  { id: 'customers', name: 'Customer database', group: 'Business', line: 'Contacts, stages and notes', make: customers },
  { id: 'project', name: 'Project tracking', group: 'Planning', line: 'Tasks, dates and progress', make: project },
  { id: 'event', name: 'Event planning', group: 'Planning', line: 'To do, budget and guests', make: event },
  { id: 'schedule', name: 'Weekly schedule', group: 'Planning', line: 'Hours of the week by kind', make: schedule },
  { id: 'attendance', name: 'Employee attendance', group: 'People', line: 'Who was there, day by day', make: attendance },
  { id: 'grades', name: 'Student grades', group: 'People', line: 'Weighted marks, grades and ranks', make: grades },
  { id: 'collection', name: 'Data collection', group: 'People', line: 'Answers and their results', make: collection },
]
