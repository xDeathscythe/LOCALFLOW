import { useLocalSearchParams } from 'expo-router';
import GardenView from '@/garden/GardenView';

export default function GardenPage() { return <GardenView id={useLocalSearchParams<{ id: string }>().id} />; }
