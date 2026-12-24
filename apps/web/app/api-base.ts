export const apiBase=()=>process.env.NEXT_PUBLIC_API_BASE_URL||(typeof window!=='undefined'&&window.location.hostname==='localhost'?'http://localhost:4000/api/v1':'http://127.0.0.1:4000/api/v1');
