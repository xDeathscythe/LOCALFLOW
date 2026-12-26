// Methods of the tabs-and-previews part: own emoji, page analytics and people in the search.
// Store side: host/notes/{emoji-library,page-analytics,search-people}.mjs.
export type CustomEmoji = { name: string; icon: string; added: string };
export type PageAnalytics = { total: number; last?: string; since?: string; days: { day: string; count: number }[]; inRange: number; activeDays: number; viewers: { name: string; count: number; last: string }[] };
export interface TabsFeatures {
  emojiList(): CustomEmoji[];
  emojiSave(value: { name: string; icon: string; previous?: string }): CustomEmoji[];
  emojiRemove(value: { name: string }): CustomEmoji[];
  pageAnalytics(value: { id: string; days?: number }): PageAnalytics;
  searchPeople(): string[];
}
