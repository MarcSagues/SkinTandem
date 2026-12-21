function normalized(s:string){return s.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g,'').replace(/[^a-z0-9]+/g,' ').replace(/\bak47\b/g,'ak 47').trim()}
function editDistance(a:string,b:string):number{
 let prev=Array.from({length:b.length+1},(_,i)=>i);
 for(let i=0;i<a.length;i++){const next=[i+1];for(let j=0;j<b.length;j++)next.push(Math.min((next[j]??0)+1,(prev[j+1]??0)+1,(prev[j]??0)+(a[i]===b[j]?0:1)));prev=next;}
 return prev[b.length]??0;
}
/** Short queries stay exact; longer words tolerate common one-/two-character typos. */
export function fuzzyMatches(value:string,query:string){
 const source=normalized(value), q=normalized(query);
 if(!q||source.includes(q))return true;
 const words=source.split(' ');
 return q.split(' ').every(term=>words.some(word=>word.includes(term)||
  (term.length>=4&&Math.abs(term.length-word.length)<=2&&editDistance(term,word)<=(term.length>=8?2:1))));
}
