import {privateOrganizationEnabled} from "@/lib/private-organization";
import {notFound} from 'next/navigation';import {loadWorkspace} from '@/lib/workspace';import {lisbonToday,validDay,shiftDay} from '@/lib/my-day-model';import {Workspace} from '../workspace';
export const dynamic='force-dynamic';
export default async function WorkspacePage({params,searchParams}:{params:Promise<{section:string}>;searchParams:Promise<{d?:string}>}){if(!privateOrganizationEnabled())notFound();const {section}=await params;if(!['objetivos','habitos','planeamento'].includes(section))notFound();const {d}=await searchParams;const today=lisbonToday();const day=validDay(d)&&d<=shiftDay(today,330)?d:today;return <Workspace key={section+day} section={section} {...await loadWorkspace(day)}/>;}
