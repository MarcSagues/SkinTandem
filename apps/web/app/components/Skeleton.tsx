// S06-F: the shape of what is loading, so the page does not jump when it arrives. Screen readers get one sentence.
export function CardSkeleton({count=10,label}:{count?:number;label:string}){
 return <div role="status" aria-busy="true"><span className="sr-only">{label}</span><div className="marketgrid" aria-hidden="true">{Array.from({length:count},(_,i)=><div className="item sk-card" key={i}><i className="sk sk-line"/><i className="sk sk-line short"/><i className="sk sk-image"/><i className="sk sk-line price"/><i className="sk sk-line"/></div>)}</div></div>;
}
export function RowSkeleton({count=4,label}:{count?:number;label:string}){
 return <div role="status" aria-busy="true"><span className="sr-only">{label}</span><div className="panel sk-rows" aria-hidden="true">{Array.from({length:count},(_,i)=><div key={i}><i className="sk sk-thumb"/><span><i className="sk sk-line"/><i className="sk sk-line short"/></span></div>)}</div></div>;
}
