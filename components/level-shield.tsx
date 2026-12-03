import {Shield} from "lucide-react";
import type {LeapLevel} from "@/lib/streak";

const colors:Record<LeapLevel,{fill:string;stroke:string}>={
 bronze:{fill:"#CD8B50",stroke:"#80502C"},
 silver:{fill:"#D7DEE7",stroke:"#718096"},
 gold:{fill:"#E8BE38",stroke:"#8A6814"},
 elite:{fill:"#B1A2ED",stroke:"#67529F"},
};

export function LevelShield({level,size=16}:{level:LeapLevel;size?:number}){
 return <Shield size={size} fill={colors[level].fill} stroke={colors[level].stroke} strokeWidth={1.6} className="shrink-0" aria-hidden="true"/>;
}
