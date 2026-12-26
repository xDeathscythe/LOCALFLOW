import { Image } from 'expo-image';
import { useEffect, useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { assetFile, type NodeKind, type NoteNode } from '@/core';
import { Icon } from '@/ui/Icon';

type Node = Pick<NoteNode, 'id' | 'kind' | 'presentation'>;
/** In lists a page is known by its kind, as in the sidebar on the computer: folder, page or database. */
export const KindIcon = ({ kind }: { kind: NodeKind }) => <View style={styles.sign}><Icon name={kind} size={17} tone="soft" width={1.6} /></View>;

/** Over a page and its actions: its own picture or emoji, or the sign for what it is. */
export function PageIcon({ node, size }: { node: Node; size: number }) {
  return <View style={{ width: size * 1.24, alignItems: 'center' }}><Sign node={node} size={size} /></View>;
}

function Sign({ node, size }: { node: Node; size: number }) {
  const { icon: picture, iconText: sign } = node.presentation ?? {};
  if (picture && !sign) return <Picture id={node.id} url={picture} size={size} fallback={node} />;
  if (sign) return <Text allowFontScaling={false} style={{ fontSize: size * .9, lineHeight: size * 1.2, width: size * 1.24, textAlign: 'center' }} numberOfLines={1}>{sign}</Text>;
  return <Icon name={node.kind} size={size} tone="soft" width={1.5} />;
}

function Picture({ id, url, size, fallback }: { id: string; url: string; size: number; fallback: Node }) {
  const [file, setFile] = useState<{ url: string; uri?: string }>();
  useEffect(() => { let current = true; assetFile(id, url).then(uri => { if (current) setFile({ url, uri }); }, () => { if (current) setFile({ url }); }); return () => { current = false; }; }, [id, url]);
  if (file?.url === url && !file.uri) return <Icon name={fallback.kind} size={size} tone="soft" width={1.5} />;
  return <Image source={file?.url === url ? file.uri : undefined} style={{ width: size, height: size, borderRadius: size * .22 }} contentFit="cover" recyclingKey={url} />;
}
const styles = StyleSheet.create({ sign: { width: 19, alignItems: 'center' } });
