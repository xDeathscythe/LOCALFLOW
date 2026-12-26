export type PairedPhone = { id: string; name: string; platform: '' | 'ios' | 'android'; pairedAt: number; lastSeen: number };
export type PhoneState = {
  enabled: boolean; status: 'off' | 'starting' | 'on' | 'error'; error: string; name: string; address: string;
  pairingUntil: number | null; devices: PairedPhone[];
  firewall: 'none' | 'unknown' | 'checking' | 'open' | 'closed' | 'blocked';
  away: { enabled: boolean; status: 'off' | 'connecting' | 'online' | 'error'; address: string; error: string; account: boolean };
};
export type PairingCode = { text: string; expiresAt: number };
export type PhoneAction = 'state' | 'enable' | 'disable' | 'code' | 'remove' | 'away' | 'firewall' | 'allowFirewall';
