// S26-AN (Marc): the 3D quality picks itself. Names of graphics cards are hidden by some browsers and say little, so we
// draw a few squares of our own and time them. Nothing is kept or sent.
const SIZE=1024,LAYERS=3,TRIES=4,TOO_SLOW=60;
const VERTEX='attribute vec2 p;void main(){gl_Position=vec4(p,0.,1.);}';
const FRAGMENT='precision highp float;uniform float s;void main(){vec3 c=vec3(gl_FragCoord.xy*.001,s);for(int i=0;i<48;i++){c=fract(sin(c.yzx*12.9898+float(i))*43.5453+c*.5);}gl_FragColor=vec4(c,.5);}';
let known:number|null|undefined;
/** Milliseconds this device takes to draw a million pixels of our test; null without WebGL. Measured once per visit, in 10 to 200 ms. */
export function gpuSpeed():number|null{return known===undefined?known=measure():known}
function measure():number|null{
 try{
  const canvas=document.createElement('canvas');canvas.width=canvas.height=SIZE;
  const gl=canvas.getContext('webgl',{antialias:false,depth:false,powerPreference:'high-performance'});if(!gl)return null;
  const program=gl.createProgram()!;
  for(const [type,text] of [[gl.VERTEX_SHADER,VERTEX],[gl.FRAGMENT_SHADER,FRAGMENT]] as const){const s=gl.createShader(type)!;gl.shaderSource(s,text);gl.compileShader(s);gl.attachShader(program,s)}
  gl.linkProgram(program);if(!gl.getProgramParameter(program,gl.LINK_STATUS))return null;
  gl.useProgram(program);gl.bindBuffer(gl.ARRAY_BUFFER,gl.createBuffer());gl.bufferData(gl.ARRAY_BUFFER,new Float32Array([-1,-1,3,-1,-1,3]),gl.STATIC_DRAW);
  const at=gl.getAttribLocation(program,'p'),seed=gl.getUniformLocation(program,'s'),pixel=new Uint8Array(4);
  gl.enableVertexAttribArray(at);gl.vertexAttribPointer(at,2,gl.FLOAT,false,0,0);gl.enable(gl.BLEND);gl.blendFunc(gl.SRC_ALPHA,gl.ONE_MINUS_SRC_ALPHA);
  // Reading one pixel back waits until the card has finished.
  const run=(layers:number)=>{const from=performance.now();for(let i=0;i<layers;i++){gl.uniform1f(seed,Math.random());gl.drawArrays(gl.TRIANGLES,0,3)}gl.readPixels(0,0,1,1,gl.RGBA,gl.UNSIGNED_BYTE,pixel);return performance.now()-from};
  let best=run(1); // compiles too
  if(best<TOO_SLOW*4){best=Infinity;for(let i=0;i<TRIES;i++){const ms=run(LAYERS)/LAYERS;best=Math.min(best,ms);if(ms>TOO_SLOW)break}}
  gl.getExtension('WEBGL_lose_context')?.loseContext();
  return best/(SIZE*SIZE/1e6);
 }catch{return null}
}
