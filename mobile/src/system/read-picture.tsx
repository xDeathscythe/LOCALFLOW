import { Linking, ScrollView } from 'react-native';
import { Button } from '@/ui/Button';
import { openSheet } from '@/ui/sheets';
import { T } from '@/ui/Text';
import { showError, showToast } from '@/ui/toast';
import { system } from '../../modules/localflow-system';

export async function readPicture(url: string, assetFile: (url: string) => Promise<string>) {
  if (!system || !url.startsWith('localflow-asset:')) return;
  try {
    const results = await system.readImage(await assetFile(url));
    // VisionKit presents a native selectable overlay. Android returns the
    // recognized text and QR values. Untrusted codes never open automatically.
    if (!results) return;
    if (!results.length) return showToast('No text or QR code found in this picture.');
    const links = new Set(results.flatMap(text => text.match(/https?:\/\/[^\s<>"']+/gi) ?? []));
    openSheet(<ScrollView contentContainerStyle={{ padding: 20, gap: 16 }}>
      <T variant="heading" accessibilityRole="header">Text in picture</T>
      {results.map(text => <T key={text} selectable>{text}</T>)}
      {[...links].map(link => <Button quiet key={link} label={link} onPress={() => void Linking.openURL(link).catch(showError)} />)}
    </ScrollView>);
  } catch (error) { showError(error); }
}
