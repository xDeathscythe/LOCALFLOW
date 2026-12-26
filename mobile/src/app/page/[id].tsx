import { useLocalSearchParams } from 'expo-router';
import { useNode } from '@/core';
import { DatabaseScreen } from '@/database/DatabaseScreen';
import { FolderScreen } from '@/pages/FolderScreen';
import { NoteScreen } from '@/pages/NoteScreen';

export default function PageRoute() {
  const { id, new: fresh } = useLocalSearchParams<{ id: string; new?: string }>(), node = useNode(id);
  if (node?.kind === 'database') return <DatabaseScreen id={id} />;
  if (node?.kind === 'folder') return <FolderScreen node={node} />;
  return <NoteScreen key={id} id={id} fresh={fresh === '1'} />;
}
