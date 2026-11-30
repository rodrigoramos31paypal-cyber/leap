import Link from "next/link";
import {RecordQueue} from "@/components/record-queue";
export const dynamic="force-dynamic";

export default function AdminRecords(){return <div className="space-y-4"><Link className="text-sm text-gold-600" href="/admin/leaderboard?tab=atividades&kind=recordes">← Atividades por validar</Link><h1 className="text-2xl font-bold">Recordes por validar</h1><RecordQueue/></div>}
