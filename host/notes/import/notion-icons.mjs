// Notion's own icons are pictures on its server (https://www.notion.so/icons/<name>_<color>.svg). They become app icons of
// LocalFlow ("i:<Name>:<color>", drawn from the icon set of the interface), so that they show without a network.
const names = {
  'info': 'Info', 'information': 'Info', 'light-bulb': 'Lightbulb', 'lightbulb': 'Lightbulb', 'warning': 'TriangleAlert', 'alert': 'CircleAlert',
  'exclamation-mark': 'CircleAlert', 'question-mark': 'CircleQuestionMark', 'help': 'CircleQuestionMark', 'checkmark': 'Check', 'checkmark-square': 'SquareCheck',
  'checkmark-circle': 'CircleCheck', 'check': 'Check', 'close': 'X', 'plus': 'Plus', 'minus': 'Minus', 'star': 'Star', 'heart': 'Heart',
  'bookmark': 'Bookmark', 'flag': 'Flag', 'pin': 'Pin', 'push-pin': 'Pin', 'map-pin': 'MapPin', 'home': 'House', 'house': 'House',
  'calendar': 'Calendar', 'calendar-day': 'Calendar', 'clock': 'Clock', 'alarm': 'AlarmClock', 'timer': 'Timer', 'hourglass': 'Hourglass',
  'document': 'FileText', 'documents': 'Files', 'description': 'TextAlignStart', 'drafts': 'FilePen', 'news': 'Newspaper', 'folder': 'Folder',
  'archive': 'Archive', 'inbox': 'Inbox', 'mail': 'Mail', 'send': 'Send', 'chat': 'MessageCircle', 'comment': 'MessageSquare', 'thought': 'MessageCircle',
  'user': 'User', 'user-circle': 'CircleUser', 'people': 'Users', 'group': 'Users', 'meeting': 'Users', 'gear': 'Settings', 'settings': 'Settings',
  'lock': 'Lock', 'key': 'Key', 'link': 'Link', 'attachment': 'Paperclip', 'paperclip': 'Paperclip', 'globe': 'Globe', 'camera': 'Camera',
  'image': 'Image', 'photo': 'Image', 'video': 'Video', 'video-camera': 'Video', 'music': 'Music', 'vinyl-record': 'Disc3', 'headphones': 'Headphones',
  'microphone': 'Mic', 'book': 'Book', 'book-closed': 'Book', 'book-open': 'BookOpen', 'library': 'Library', 'code': 'Code', 'command-line': 'Terminal',
  'terminal': 'Terminal', 'bug': 'Bug', 'rocket': 'Rocket', 'target': 'Target', 'trophy': 'Trophy', 'fire': 'Flame', 'flame': 'Flame',
  'lightning': 'Zap', 'bolt': 'Zap', 'sun': 'Sun', 'moon': 'Moon', 'cloud': 'Cloud', 'leaf': 'Leaf', 'tree': 'Trees', 'coffee': 'Coffee',
  'gift': 'Gift', 'confetti-party-popper': 'PartyPopper', 'party-popper': 'PartyPopper', 'shopping-cart': 'ShoppingCart', 'cart': 'ShoppingCart',
  'credit-card': 'CreditCard', 'card': 'CreditCard', 'money': 'Banknote', 'dollar': 'DollarSign', 'chart-line': 'ChartLine', 'chart-bar': 'ChartBar',
  'chart-pie': 'ChartPie', 'graph': 'ChartLine', 'list': 'List', 'checklist': 'ListChecks', 'todo': 'ListChecks', 'pencil': 'Pencil', 'edit': 'Pencil',
  'trash': 'Trash2', 'search': 'Search', 'arrow-right': 'ArrowRight', 'arrow-left': 'ArrowLeft', 'arrow-up': 'ArrowUp', 'arrow-down': 'ArrowDown',
  'arrow-northeast': 'ArrowUpRight', 'sparkles': 'Sparkles', 'asterisk': 'Asterisk', 'hashtag': 'Hash', 'tag': 'Tag', 'ticket': 'Ticket', 'token': 'Coins',
  'phone': 'Phone', 'laptop': 'Laptop', 'desktop': 'Monitor', 'server': 'Server', 'database': 'Database', 'table': 'Table', 'kanban': 'Kanban',
  'board': 'Kanban', 'timeline': 'ChartGantt', 'layers': 'Layers', 'grid': 'Grid3x3', 'megaphone': 'Megaphone', 'bell': 'Bell', 'compass': 'Compass',
  'map': 'Map', 'airplane': 'Plane', 'car': 'Car', 'bicycle': 'Bike', 'building': 'Building', 'school': 'School', 'graduate-cap': 'GraduationCap',
  'graduation-cap': 'GraduationCap', 'briefcase': 'Briefcase', 'wrench': 'Wrench', 'hammer': 'Hammer', 'tools': 'Wrench', 'puzzle': 'Puzzle',
  'palette': 'Palette', 'brush': 'Brush', 'pen': 'PenTool', 'notebook': 'Notebook', 'clipboard': 'Clipboard', 'receipt': 'Receipt', 'shield': 'Shield',
  'eye': 'Eye', 'thumbs-up': 'ThumbsUp', 'smile': 'Smile', 'skull': 'Skull', 'circle': 'Circle', 'square': 'Square', 'triangle': 'Triangle',
  'font': 'Type', 'formula': 'Sigma', 'science': 'FlaskConical', 'pitcher': 'Milk', 'pizza': 'Pizza', 'playback-play': 'Play', 'play': 'Play',
  'cursor-click': 'MousePointerClick', 'cursor-button': 'MousePointerClick', 'alien-pixel': 'Ghost', 'gamepad': 'Gamepad2', 'crown': 'Crown',
  'diamond': 'Diamond', 'water-drop': 'Droplet', 'feather': 'Feather', 'film': 'Film', 'hand': 'Hand', 'handshake': 'Handshake', 'keyboard': 'Keyboard',
  'mountain': 'Mountain', 'package': 'Package', 'box': 'Box', 'paw': 'PawPrint', 'plug': 'Plug', 'printer': 'Printer', 'radio': 'Radio',
  'scissors': 'Scissors', 'shirt': 'Shirt', 'sprout': 'Sprout', 'store': 'Store', 'tent': 'Tent', 'thermometer': 'Thermometer', 'umbrella': 'Umbrella',
  'wallet': 'Wallet', 'watch': 'Watch', 'wifi': 'Wifi', 'wind': 'Wind', 'wine': 'Wine', 'magic-wand': 'WandSparkles', 'award': 'Award', 'anchor': 'Anchor',
  'battery': 'Battery', 'calculator': 'Calculator', 'activity': 'Activity', 'percent': 'Percent', 'at-sign': 'AtSign', 'infinity': 'Infinity',
};
const colors = { gray: 'gray', lightgray: 'gray', brown: 'brown', orange: 'orange', yellow: 'yellow', green: 'green', blue: 'blue', purple: 'purple', pink: 'pink', red: 'red' };
export const notionIconNames = names;

/** "i:Info:green" for a picture of Notion's icon set, or null when it is something else or not known. */
export function notionIcon(src) {
  const match = /^https?:\/\/(?:www\.)?notion\.so\/icons\/([a-z0-9-]+?)(?:_([a-z]+))?\.svg(?:[?#].*)?$/i.exec(String(src || '').trim()); if (!match) return null;
  let slug = match[1].toLowerCase(); const color = colors[(match[2] || 'gray').toLowerCase()] || 'gray';
  for (let at = 0; at < 3 && !names[slug]; at++) slug = slug.replace(/-(alternate|filled|outline|outlined|square|circle|reversed|small|large|\d+)$/, '');
  return names[slug] ? `i:${names[slug]}:${color}` : null;
}
