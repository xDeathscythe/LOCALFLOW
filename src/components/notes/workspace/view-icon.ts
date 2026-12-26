import { CalendarDays, ChartColumn, ClipboardList, Columns3, GalleryHorizontalEnd, LayoutDashboard, List, MapPinned, Newspaper, SquareChartGantt, Table2, type LucideIcon } from 'lucide-react';
const icons: Record<string, LucideIcon> = { table: Table2, board: Columns3, list: List, gallery: GalleryHorizontalEnd, calendar: CalendarDays, timeline: SquareChartGantt, form: ClipboardList, chart: ChartColumn, feed: Newspaper, map: MapPinned, dashboard: LayoutDashboard };
export const viewIcon = (type: string) => icons[type] || Table2;
