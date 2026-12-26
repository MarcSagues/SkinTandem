import {LOCALES,locale,setLocale,tr,type Locale} from '../i18n';
/** With `onPick` it only says what was chosen (Settings, until Save). */
export default function LanguagePicker({bare=false,value=locale,onPick=setLocale}:{bare?:boolean;value?:string;onPick?:(l:Locale)=>void}){return <label className="field language-picker">{!bare&&tr('Language')}<select aria-label={bare?tr('Language'):undefined} className="select" value={value} onChange={e=>onPick(e.target.value as Locale)}>{LOCALES.map(l=><option key={l.id} value={l.id} lang={l.id}>{l.label}</option>)}</select></label>}
