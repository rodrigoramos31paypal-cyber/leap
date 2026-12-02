import {redirect} from "next/navigation";
export default async function ActivitiesPage({searchParams}:{searchParams:Promise<{f?:string}>}){const {f}=await searchParams;redirect(`/app/historico?tab=registos${f==="pendentes"?"&status=pending":""}`);}
