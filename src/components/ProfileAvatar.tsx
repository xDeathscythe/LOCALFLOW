import { LogIn } from 'lucide-react';
import type { AccountState } from './AccountSettings.types';

export function ProfileAvatar({ user }: { user?: AccountState['user'] }) {
  const name = user?.name?.trim() || user?.email?.split('@')[0] || '';
  const parts = name.split(/\s+/u);
  const initials = (Array.from(parts[0])[0] || '') + (parts.length > 1 ? Array.from(parts[parts.length - 1])[0] : '');
  return <span className="profileAvatar" aria-hidden="true">{initials ? initials.toLocaleUpperCase() : <LogIn size={16}/>}</span>;
}
