import Link from "next/link";
import {getCurrentProfile} from "@/lib/supabase/server";
import {Megaphone} from "lucide-react";
export async function AnnouncementAdminLink(){const p=await getCurrentProfile();if(p?.role!=="owner")return null;return <Link href="/admin/comunicados" className="card flex min-h-14 items-center justify-between gap-3 p-4"><span className="flex items-center gap-2 text-sm font-semibold"><Megaphone size={18} className="text-gold-600"/>Comunicados aos clientes</span><span className="text-gold-600" aria-hidden="true">→</span></Link>}
