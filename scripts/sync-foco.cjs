// Run only after reviewing the upstream version. No account data or network access.
const fs=require("node:fs"),path=require("node:path"),hash=require("node:crypto");
const base=process.argv[2];if(!base)throw Error("Indica o diretório day-dashboard");
const manifest={},dir="lib/nutrition/foco/";
function read(file){const src=fs.readFileSync(path.join(base,file),"utf8");manifest[file]=hash.createHash("sha256").update(src).digest("hex");return src}
function json(file){return JSON.parse(read(file).replace(/^window\.\w+\s*=\s*/,"").trim().replace(/;$/,""))}
const content=json("conteudos.js"),program=json("training-program.json");
const engine=read("training-program.js");
const food=read("alimentacao.js");
const recipes=json("receitas.js");
const data={program,titles:content.workoutTitles,alternatives:content.exerciseAlternatives};
if(!data.alternatives||!data.titles||!program["inicio:A"])throw Error("Catálogo incompatível");
const names=["movimentos","tronco","pernas","solo","mobilidade"];
const animation=names.map(n=>read("assets/treino/"+n+".js")).join("\n;\n");
const nutrition=read("nutrition-targets.js");
const write=(k,v)=>fs.writeFileSync(dir+k,v);

write("nutrition.cjs",nutrition);
write("catalog.json",JSON.stringify(data,null,2)+"\n");
// Compile the dose adapter from the same pure rules without persisting biometric inputs.
const start=engine.indexOf("function prescription("),end=engine.indexOf("function messages(");
if(start<0||end<=start||!engine.includes("if(p.age>=50&&role"))throw Error("Rever assinatura");
const adapter=engine.slice(0,start)+engine.slice(start,end).replaceAll("recommendation(p)","(p.derived??recommendation(p))").replace("p.age>=50","(p.derived?p.older:p.age>=50)")+engine.slice(end);
write("engine.cjs",adapter);
write("recipes.json",JSON.stringify(Object.fromEntries(recipes.filter(r=>r.id!=="v2-p78").map(r=>[r.id,{diet:r.diet,allergens:r.allergens,kcal:r.nutrition.kcal,protein:r.nutrition.protein,carbs:r.nutrition.carbs,fat:r.nutrition.fat}]))));
fs.writeFileSync("public/leap-plus-motion.js",animation);
const a=food.indexOf("function compatible("),b=food.indexOf("function candidates(",a);
if(a<0||b<=a)throw Error("Rever filtros de alimentação");
write("compatible.cjs","const "+food.match(/mealCategory=.*?;/)[0]+"\n"+food.slice(a,b)+"module.exports={compatible};\n");
write("sources.json",JSON.stringify(manifest,null,2)+"\n");

const movements=new Map();
for(const ex of Object.values(program).flat()){
 for(const name of [ex.name,ex.hard].filter(Boolean))movements.set(name,{name,motion:name,reps:ex.reps});
 for(const alt of data.alternatives[ex.name]||[])movements.set(alt.name,{name:alt.name,motion:alt.name,reps:alt.reps||ex.reps});
}
write("movements.json",JSON.stringify([...movements.values()],null,2)+"\n");
