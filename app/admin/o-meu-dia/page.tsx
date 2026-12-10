import {loadMyDay} from "@/lib/my-day";
import {lisbonToday,validDay,shiftDay} from "@/lib/my-day-model";
import {MyDay} from "./my-day";
export const dynamic="force-dynamic";
export default async function MyDayPage({searchParams}:{searchParams:Promise<{d?:string}>}){
 const {d}=await searchParams;const today=lisbonToday();const day=validDay(d)&&d<=shiftDay(today,360)?d:today;
 const data=await loadMyDay(day);return <MyDay key={day} {...data} initialNow={new Date().toISOString()}/>;
}
