import { View } from 'react-native';
import { operatorsFor } from '~/host/notes/database-engine.mjs';
import type { Condition, Property } from '~/src/lib/database';
import { useColors } from '@/ui/theme';
import { choose, Field, Line, Remove, style, words } from './SettingsControls';

type Props = { properties: Property[]; item: Condition; change(item?: Condition): void; depth?: number };
const rule = (property: Property): Condition => ({ property: property.id, operator: operatorsFor(property)[0] });
export function Filters({ properties, item, change, depth = 0 }: Props) {
  const colors = useColors(), { filters, property, operator, value } = item;
  const prop = properties.find(p => p.id === property) ?? properties[0];
  const select = (done: (rule: Condition) => void) => choose('Filter by', properties.filter(p => operatorsFor(p).length).map(p => p.id),
    id => done(rule(properties.find(p => p.id === id)!)), property, id => properties.find(p => p.id === id)!.name);
  const set = (value: unknown) => change({ ...item, value });
  const choices = prop.type === 'checkbox' ? ['Checked', 'Unchecked'] : prop.type === 'verification' ? ['verified', 'expired', 'none'] : prop.options?.map(o => o.name);
  const interval = (value ?? {}) as Record<string, string>;
  return <View style={{ gap: 4, ...(depth ? { borderLeftWidth: 2, borderColor: colors.hairline, paddingLeft: depth < 4 ? 10 : 2 } : {}) }}>
    <View style={style.row}>
      {filters ? <Line label="Match" value={operator === 'or' ? 'Any rule' : 'All rules'} run={() => change({ ...item, operator: operator === 'or' ? 'and' : 'or' })} />
        : <Line label={prop.name} value={words(operator)} run={() => choose('Condition', operatorsFor(prop), operator => change({ property, operator }), operator)} />}
      {depth > 0 && <Remove label={filters ? 'Remove group' : 'Remove rule'} run={() => change()} />}
    </View>
    {filters ? <>
      {filters.map((child, at) => <Filters key={at} properties={properties} item={child} depth={depth + 1}
        change={next => change({ ...item, filters: filters.flatMap((v, i) => i !== at ? [v] : next ? [next] : []) })} />)}
      <View style={style.row}>
        <Line label="＋ Rule" run={() => select(next => change({ ...item, filters: [...filters, next] }))} />
        {depth < 11 && <Line label="＋ Group" run={() => change({ ...item, filters: [...filters, { operator: 'or', filters: [] }] })} />}
      </View>
    </> : <>
      <Line label="Property" value={prop.name} run={() => select(change)} />
      {!['empty', 'not_empty'].includes(operator) && (operator === 'between' ?
        (['number', 'unique_id'].includes(prop.type) ? ['from', 'to'] : ['start', 'end']).map(key =>
          <Field key={key} label={words(key)} value={String(interval[key] ?? '')} change={text => set({ ...interval, [key]: text })} />)
        : operator === 'relative_date' ? <>
          <Line label="Period" value={interval.direction || 'Choose'} run={() => choose('Period', ['past', 'this', 'next'], direction => set({ unit: 'day', ...interval, direction }))} />
          <Line label="Unit" value={interval.unit || 'Day'} run={() => choose('Unit', ['day', 'week', 'month', 'year'], unit => set({ direction: 'this', ...interval, unit }))} />
        </> : choices?.length ?
          <Line label="Value" value={value == null ? 'Choose' : typeof value === 'boolean' ? choices[+!value] : String(value)}
            run={() => choose('Value', choices, v => set(prop.type === 'checkbox' ? v === 'Checked' : v), String(value), v => v)} />
          : typeof value === 'object' && value !== null ? <Line label="Reset value" value={JSON.stringify(value)} run={() => set(undefined)} /> :
            <Field label="Filter value" placeholder={prop.type === 'date' ? 'YYYY-MM-DD' : undefined} value={String(value ?? '')} change={set} />)}
    </>}
  </View>;
}
