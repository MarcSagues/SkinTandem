export type LookupResult={match:'CURRENT'|'PREVIOUS'|'NONE';sync:'OK'|'CHECK_SYNC'|'NO_SYNC'};
export function lookupMessage({match,sync}:LookupResult){
 if(sync==='NO_SYNC')return 'No successful inventory sync yet. Select Sync with Steam to import tradable items.';
 const hint=sync==='CHECK_SYNC'?' The latest sync did not finish successfully. Try Sync with Steam again.':'';
 if(match==='CURRENT')return 'A matching title is saved in your inventory. Clear filters or refresh the page.'+hint;
 if(match==='PREVIOUS')return 'A matching title was imported earlier but was absent from the last successful import of tradable items.'+hint;
 return 'No import record matches this title. Try one word from the skin name. Only tradable items in the public Steam response are imported, and Steam can leave some items out of that response.'+hint;
}
