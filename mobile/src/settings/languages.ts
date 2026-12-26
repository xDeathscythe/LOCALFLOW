/** Languages Whisper writes, each under its own name so everyone finds theirs. */
export const languages: [code: string, name: string][] = [
  ['af', 'Afrikaans'], ['am', 'አማርኛ'], ['ar', 'العربية'], ['as', 'অসমীয়া'], ['az', 'Azərbaycanca'], ['ba', 'Башҡортса'], ['be', 'Беларуская'], ['bg', 'Български'], ['bn', 'বাংলা'], ['bo', 'བོད་ཡིག'], ['br', 'Brezhoneg'], ['bs', 'Bosanski'],
  ['ca', 'Català'], ['cs', 'Čeština'], ['cy', 'Cymraeg'], ['da', 'Dansk'], ['de', 'Deutsch'], ['el', 'Ελληνικά'], ['en', 'English'], ['es', 'Español'], ['et', 'Eesti'], ['eu', 'Euskara'], ['fa', 'فارسی'], ['fi', 'Suomi'], ['fo', 'Føroyskt'], ['fr', 'Français'],
  ['gl', 'Galego'], ['gu', 'ગુજરાતી'], ['ha', 'Hausa'], ['haw', 'ʻŌlelo Hawaiʻi'], ['he', 'עברית'], ['hi', 'हिन्दी'], ['hr', 'Hrvatski'], ['ht', 'Kreyòl ayisyen'], ['hu', 'Magyar'], ['hy', 'Հայերեն'], ['id', 'Bahasa Indonesia'], ['is', 'Íslenska'], ['it', 'Italiano'],
  ['ja', '日本語'], ['jw', 'Basa Jawa'], ['ka', 'ქართული'], ['kk', 'Қазақша'], ['km', 'ខ្មែរ'], ['kn', 'ಕನ್ನಡ'], ['ko', '한국어'], ['la', 'Latina'], ['lb', 'Lëtzebuergesch'], ['ln', 'Lingála'], ['lo', 'ລາວ'], ['lt', 'Lietuvių'], ['lv', 'Latviešu'],
  ['mg', 'Malagasy'], ['mi', 'Te reo Māori'], ['mk', 'Македонски'], ['ml', 'മലയാളം'], ['mn', 'Монгол'], ['mr', 'मराठी'], ['ms', 'Bahasa Melayu'], ['mt', 'Malti'], ['my', 'မြန်မာ'], ['ne', 'नेपाली'], ['nl', 'Nederlands'], ['nn', 'Nynorsk'], ['no', 'Norsk'],
  ['oc', 'Occitan'], ['pa', 'ਪੰਜਾਬੀ'], ['pl', 'Polski'], ['ps', 'پښتو'], ['pt', 'Português'], ['ro', 'Română'], ['ru', 'Русский'], ['sa', 'संस्कृतम्'], ['sd', 'سنڌي'], ['si', 'සිංහල'], ['sk', 'Slovenčina'], ['sl', 'Slovenščina'], ['sn', 'ChiShona'], ['so', 'Soomaali'],
  ['sq', 'Shqip'], ['sr', 'Srpski'], ['su', 'Basa Sunda'], ['sv', 'Svenska'], ['sw', 'Kiswahili'], ['ta', 'தமிழ்'], ['te', 'తెలుగు'], ['tg', 'Тоҷикӣ'], ['th', 'ไทย'], ['tk', 'Türkmençe'], ['tl', 'Tagalog'], ['tr', 'Türkçe'], ['tt', 'Татарча'], ['uk', 'Українська'],
  ['ur', 'اردو'], ['uz', 'Oʻzbekcha'], ['vi', 'Tiếng Việt'], ['yi', 'ייִדיש'], ['yo', 'Yorùbá'], ['yue', '粵語'], ['zh', '中文'],
];
const special: Record<string, string> = { '': 'As set on the computer', auto: 'Detect by itself', 'sr-en': 'Srpski + English' };
export const languageName = (code: string): string => special[code] ?? languages.find(([id]) => id === code)?.[1] ?? code;
export const languageChoices: string[] = [...Object.keys(special), ...languages.map(([code]) => code)];
