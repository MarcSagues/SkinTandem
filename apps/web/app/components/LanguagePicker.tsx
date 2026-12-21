import {LOCALES,locale,setLocale,tr,type Locale} from '../i18n';
export default function LanguagePicker(){return <label className="field language-picker">{tr('Language')}<select className="select" value={locale} onChange={e=>setLocale(e.target.value as Locale)}>{LOCALES.map(l=><option key={l.id} value={l.id} lang={l.id}>{l.label}</option>)}</select></label>}
