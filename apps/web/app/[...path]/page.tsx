// S10-O: /market, /inventory, /trades/<id>, /profile/<id>… are all served by the same app; it reads the path itself.
import type {Metadata} from 'next';
import {notFound} from 'next/navigation';
import Page from '../page';
import {isKnownPath} from '../routes';
type Props={params:Promise<{path:string[]}>};
const known=async({params}:Props)=>isKnownPath('/'+(await params).path.join('/'));
export async function generateMetadata(props:Props):Promise<Metadata>{return await known(props)?{}:{title:'Page not found'}}
export default async function Screen(props:Props){
 if(!await known(props))notFound();
 return <Page/>;
}
