const mealCategory=meal=>['meio_manha','ceia'].includes(meal)?'lanche':meal;
function compatible(recipe,profile,meal){
 if(meal&&!recipe.meals.includes(meal)&&!recipe.meals.includes(mealCategory(meal)))return false;
 if(profile.otherRestrictions?.trim())return false;
 if(profile.diet==='vegan'&&recipe.diet!=='vegan')return false;
 if(profile.diet==='vegetariano'&&!['vegan','vegetariano'].includes(recipe.diet))return false;
 return !(profile.allergies||[]).some(a=>recipe.allergens.includes(a==='lactose'?'leite':a));
}
module.exports={compatible};
