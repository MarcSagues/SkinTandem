/** Community catalog cross-checks, not a phase guess from float or pattern.
 * https://cs2.sh/guides/doppler-phase-paint-index and
 * https://cs2police.com/cs2-doppler-phase-checker (checked 2026-12-20).
 * Unknown future paint kits or weapon combinations stay unknown.
 */
const dopplerKnives=new Set(['Bayonet','Bowie Knife','Butterfly Knife','Falchion Knife','Flip Knife','Gut Knife','Huntsman Knife','Karambit','M9 Bayonet','Navaja Knife','Nomad Knife','Paracord Knife','Shadow Daggers','Skeleton Knife','Stiletto Knife','Survival Knife','Talon Knife','Ursus Knife']);
const gammaKnives=new Set(['Bayonet','Bowie Knife','Butterfly Knife','Falchion Knife','Flip Knife','Gut Knife','Huntsman Knife','Karambit','M9 Bayonet','Shadow Daggers']);
const numberPhases=['Phase 1','Phase 2','Phase 3','Phase 4'] as const;
export type Phase=typeof numberPhases[number]|'Ruby'|'Sapphire'|'Black Pearl'|'Emerald';
export function phaseForFinish(marketHashName:string,paintIndex:number):Phase|null{
 const match=/^(?:★ )?(?:StatTrak™ )?([^|]+) \| (Gamma Doppler|Doppler) \((Factory New|Minimal Wear|Field-Tested|Well-Worn|Battle-Scarred)\)$/.exec(marketHashName);
 if(!match||!Number.isSafeInteger(paintIndex))return null;
 const weapon=match[1]!,finish=match[2];
 if(finish==='Gamma Doppler'){
  const base=weapon==='Glock-18'?1119:gammaKnives.has(weapon)?568:null;
  if(base===null||paintIndex<base||paintIndex>base+4)return null;
  return paintIndex===base?'Emerald':numberPhases[paintIndex-base-1]??null;
 }
 if(!dopplerKnives.has(weapon))return null;
 if(paintIndex===415)return 'Ruby';
 const butterfly=weapon==='Butterfly Knife'||weapon==='Shadow Daggers',talon=weapon==='Talon Knife';
 if(butterfly&&paintIndex>=617&&paintIndex<=619)return (['Black Pearl','Phase 2','Sapphire'] as const)[paintIndex-617]??null;
 if(talon&&paintIndex>=852&&paintIndex<=855)return numberPhases[paintIndex-852]??null;
 if(!butterfly&&paintIndex===416)return 'Sapphire';
 if(!butterfly&&paintIndex===417)return 'Black Pearl';
 if(!talon&&paintIndex>=418&&paintIndex<=421&&!(butterfly&&paintIndex===419))return numberPhases[paintIndex-418]??null;
 return null;
}
