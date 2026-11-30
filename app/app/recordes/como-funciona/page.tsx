import Link from "next/link";
import {ArrowLeft,Medal} from "lucide-react";
import {RecordRules} from "@/components/record-rules";
export const metadata={title:"Regras e comprovativos · Recordes LEAP",robots:{index:false,follow:false}};
export default function RecordRulesPage(){return <div className="mx-auto max-w-xl space-y-5"><header><Link href="/app/recordes" className="inline-flex min-h-11 items-center gap-1.5 text-xs font-medium text-gold-600 dark:text-gold-400"><ArrowLeft size={14} aria-hidden="true"/>Voltar aos recordes</Link><h1 className="flex items-center gap-2 font-display text-2xl font-bold tracking-tight"><Medal size={22} aria-hidden="true" className="shrink-0 text-gold-500"/>Regras e comprovativos</h1></header><RecordRules/></div>;}
