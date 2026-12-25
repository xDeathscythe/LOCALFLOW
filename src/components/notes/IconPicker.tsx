// STAND-IN for the icon picker of the editor area (same path, same props); take the owner's file when merging.
import { useState } from 'react';
export type IconValue = { icon?: string; iconText?: string };
export function IconPicker({ value, onChange, close }: { value: IconValue; onChange: (value: IconValue) => void; close: () => void }) {
  const [text, setText] = useState(value.iconText || '');
  return <div className="dbIconStandIn"><input data-autofocus aria-label="Emoji" placeholder="Paste an emoji" value={text} onChange={event => setText(event.target.value)} onKeyDown={event => { if (event.key === 'Enter') { onChange(text ? { iconText: text } : {}); close(); } }}/>
    <div>{['📄', '✅', '📌', '⭐', '🔥', '💡', '🎯', '📚', '🧪', '🛠️', '🗓️', '📈'].map(icon => <button key={icon} type="button" aria-label={`Icon ${icon}`} onClick={() => { onChange({ iconText: icon }); close(); }}>{icon}</button>)}</div>
    <button type="button" onClick={() => { onChange({}); close(); }}>Remove icon</button></div>;
}
