import { useLocalSearchParams } from 'expo-router';
import { Workspace } from '@/tablet/Workspace';

export default function PageRoute() {
  const { id, new: fresh } = useLocalSearchParams<{ id: string; new?: string }>();
  return <Workspace id={id} fresh={fresh === '1'} />;
}
