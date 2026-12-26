import type { NodeKind, Presentation } from '../types';

export type Sample = { id: string; label: string; kind?: NodeKind; hours?: number; content?: string; presentation?: Presentation; children?: Sample[] };
const emoji = (iconText: string): Presentation => ({ iconText });

const LONG = `The spring trip runs from **12 to 19 April**. Four people, one car, no motorway after dark.

## Before we leave

- [x] Book the first two nights
- [x] Ask Mila to water the plants
- [ ] Check the tyre pressure
- [ ] Print the ferry tickets

## Route

1. Belgrade to Zlatibor, three hours with a stop for lunch
2. Zlatibor to Durmitor over Pljevlja
3. Two days at the Black Lake
4. The coast road to Kotor

> The road over Sedlo is closed until the snow is cleared. Call the park office on the Monday before.

| Night | Where | Price |
| --- | --- | --- |
| 1 | Zlatibor | 54 € |
| 2–4 | Žabljak | 61 € |
| 5–7 | Kotor | 78 € |

---

### Packing

Rain jackets for everyone, the small stove, two power banks. \`ferry.pdf\` is on the phone.

\`\`\`
Žabljak park office  +382 52 360 228
\`\`\`
`;

export const samples: Sample[] = [
  { id: 'home-0001', label: 'Home', hours: 3, presentation: emoji('🏡'), content: 'Everything about the house and the people in it.\n\n- [Spring trip](localflow-note://trip-0001)\n- [Recepti](localflow-note://recepti-0001)', children: [
    { id: 'trip-0001', label: 'Spring trip to Montenegro', hours: 1, presentation: emoji('⛰️'), content: LONG, children: [
      { id: 'trip-0002', label: 'Places to eat', hours: 30, content: 'Konoba in Žabljak, the one with the green door.\n\nIn Kotor eat before seven or after ten.' },
      { id: 'trip-0003', label: 'What went wrong last time', hours: 700, content: 'We drove eleven hours in one day. Never again.' },
    ] },
    { id: 'recepti-0001', label: 'Recepti', hours: 20, presentation: emoji('🍲'), content: 'Porodični recepti, prepisani iz bakine sveske.', children: [
      { id: 'recepti-0002', label: 'Sarma', hours: 90, content: '## Sastojci\n\n- 1 glavica kiselog kupusa\n- 700 g mešanog mlevenog mesa\n- 1 šolja pirinča\n- 2 glavice crnog luka\n- suva rebra\n\n## Priprema\n\nLuk propržiti na masti dok ne postane staklast. Dodati meso, pa pirinač, i skloniti sa šporeta.\n\nKuvati na tihoj vatri **najmanje četiri sata**. Ne mešati, samo protresti šerpu.' },
      { id: 'recepti-0003', label: 'Pita sa višnjama', hours: 210, content: 'Kore odmoriti pola sata na sobnoj temperaturi.\n\n1. Višnje ocediti\n2. Dodati griz i šećer\n3. Peći na 200 °C oko 35 minuta' },
      { id: 'recepti-0004', label: 'Ajvar', hours: 1900, content: 'Deset kilograma paprike daje oko šest tegli.' },
      { id: 'recepti-0005', label: 'Đuveč', hours: 2100, content: 'Đuveč je bolji sutradan.' },
    ] },
    { id: 'home-0002', label: 'Repairs', hours: 130, content: '- [ ] Boiler pressure drops overnight\n- [ ] Bedroom shutter\n- [x] Kitchen tap', children: [
      { id: 'home-0003', label: 'Boiler', hours: 131, content: 'Pressure was 1.4 on Monday and 0.9 on Thursday. The plumber comes on the 28th.' },
      { id: 'home-0004', label: 'Paint colours', hours: 3000, content: 'Hallway: RAL 9010.\n\nKitchen: the sample marked 3.' },
    ] },
    { id: 'home-0005', label: 'Car', hours: 800, content: 'Registration expires on 14 May.' },
  ] },
  { id: 'work-0001', label: 'Work', kind: 'folder', hours: 2, children: [
    { id: 'tasks-0001', label: 'Tasks', kind: 'database', hours: 2, presentation: emoji('✅') },
    { id: 'work-0002', label: 'Weekly notes', hours: 5, presentation: emoji('🗓️'), content: 'One page for each week, written on Friday.', children: [
      { id: 'work-0003', label: 'Week 51', hours: 5, content: '## Done\n\n- Phone link works over the home network\n- First recordings from the phone arrived on the computer\n\n## Next\n\n- Try it on the train\n- Ask three people to use it for a day' },
      { id: 'work-0004', label: 'Week 50', hours: 170, content: 'Mostly reading. Two calls, one useful.' },
      { id: 'work-0005', label: 'Week 49', hours: 340, content: 'Moved the notes to the new storage.' },
      { id: 'work-0006', label: 'Week 48', hours: 510, content: 'Planning, and the dentist.' },
    ] },
    { id: 'work-0007', label: 'Meeting with Ana', hours: 26, content: 'Ana wants the first version **before the end of January**, with fewer pages and larger type.\n\n- Send her the price for two languages\n- She prefers a call on Wednesdays\n- The logo files are on her side', presentation: { iconText: '💬', small: true } },
    { id: 'work-0008', label: 'Offer, second draft', hours: 28, content: 'The computer has a newer version of this page.\n\nWe charge for three weeks and include two rounds of changes.', presentation: { font: 'serif' } },
    { id: 'work-0009', label: 'Interview questions', hours: 1200, content: '1. What did you do yesterday that took longer than it should?\n2. Show me the last thing you wrote down.\n3. Where did it end up?' },
    { id: 'work-0010', label: 'Reading list', kind: 'database', hours: 60, presentation: emoji('📚') },
  ] },
  { id: 'dnevnik-0001', label: 'Дневник', hours: 7, presentation: emoji('📓'), content: 'Кратке белешке, једна дневно.', children: [
    { id: 'dnevnik-0002', label: 'Јутро поред реке', hours: 7, content: 'Устао сам пре шест. Магла је стајала изнад воде и ништа се није чуло осим весла.\n\nТреба чешће да долазим овде.' },
    { id: 'dnevnik-0003', label: 'Разговор са оцем', hours: 55, content: 'Причао је о кући у Ваљеву и о томе како су зими ишли пешке у школу.' },
    { id: 'dnevnik-0004', label: 'Списак за пијацу', hours: 77, content: '- [ ] Сир\n- [ ] Јаја\n- [x] Кајмак\n- [ ] Ораси' },
    { id: 'dnevnik-0005', label: 'Књиге које желим да прочитам', hours: 900, content: 'Проклета авлија, поново.' },
  ] },
  { id: 'japan-0001', label: '日本語ノート', hours: 12, presentation: emoji('🗻'), content: '毎日少しずつ書く。', children: [
    { id: 'japan-0002', label: '京都の庭', hours: 12, content: '龍安寺の石庭には十五個の石があります。どこから見ても、一つは必ず隠れています。\n\n- 朝八時に開門\n- 静かに座る場所は左側', children: [
      { id: 'japan-0003', label: '砂の模様', hours: 100, content: '波のような線は、毎朝引き直されるそうです。' },
    ] },
    { id: 'japan-0004', label: '単語帳', hours: 48, content: '| 日本語 | 意味 |\n| --- | --- |\n| 静けさ | quiet |\n| 苔 | moss |\n| 余白 | empty space |' },
    { id: 'japan-0005', label: '旅の計画', hours: 1500, content: '十一月、紅葉のころ。' },
  ] },
  { id: 'arabic-0001', label: 'ملاحظات بالعربية', hours: 16, presentation: emoji('🌙'), content: 'هذه الصفحة تجمع ما أتعلمه كل أسبوع.', children: [
    { id: 'arabic-0002', label: 'وصفة القهوة', hours: 16, content: '- ملعقتان من البن\n- رشة هيل\n- ماء بارد\n\nاتركها على نار هادئة ولا تدعها تغلي مرتين.' },
    { id: 'arabic-0003', label: 'رسالة إلى ليلى', hours: 64, content: 'عزيزتي ليلى، وصلت الصور اليوم. شكرا لك على كل شيء.' },
  ] },
  { id: 'ideas-0001', label: 'Ideas', hours: 9, presentation: emoji('🌱'), content: 'Anything that has no place yet.', children: [
    { id: 'ideas-0002', label: 'A lamp that follows the page', hours: 9, content: 'Clip it to the book. It dims when nobody turns a page for a while.' },
    { id: 'ideas-0003', label: 'Why people stop writing notes', hours: 33, content: 'They write to remember, then never look again. The note has to come back by itself.\n\nWhat would a page look like if it knew it was forgotten?' },
    { id: 'ideas-0004', label: 'Sounds of the house', hours: 400, content: 'Record one minute in every room, at the same hour, once a season.' },
    { id: 'ideas-0005', label: 'Une carte des bancs publics', hours: 420, content: 'Une carte de tous les bancs de la ville, avec l’heure où ils sont à l’ombre.' },
    { id: 'ideas-0006', label: 'Garten im Winter', hours: 610, content: 'Schnee zeigt die Wege, die wirklich benutzt werden. Danach die Beete planen.' },
    { id: 'ideas-0007', label: 'Quiet notifications', hours: 650, content: 'One sound a day, at a time you choose.' },
  ] },
  { id: 'health-0001', label: 'Health', kind: 'folder', hours: 40, children: [
    { id: 'health-0002', label: 'Running', hours: 40, content: '5 km in 27:40. Knee was fine.\n\nNext: two short runs before the long one.' },
    { id: 'health-0003', label: 'Zubar', hours: 260, content: 'Kontrola 16. januara u 9:30.' },
    { id: 'health-0004', label: 'Sleep', hours: 720, content: 'No screen after eleven worked for six days out of seven.' },
  ] },
  { id: 'wiki-0001', label: 'How this workspace works', hours: 2000, presentation: { iconText: '📌', wiki: true, locked: true }, content: 'This page is locked, so it opens for reading only.\n\n## Names\n\nStart a page with the thing itself, not with the date.', children: [
    { id: 'wiki-0002', label: 'Keyboard shortcuts', hours: 2010, content: '| Keys | What happens |\n| --- | --- |\n| Ctrl+Space | Start and stop dictation |\n| Ctrl+K | Search |' },
  ] },
  { id: 'loose-0001', label: 'Phone numbers', hours: 1100, content: 'Building manager, second floor.' },
  { id: 'loose-0002', label: 'Untitled', hours: 1300, content: '' },
];
