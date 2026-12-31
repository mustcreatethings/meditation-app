// The sky, the grain and the three pebbles, drawn on the graphics chip behind the first, setup and sit screens.
// A pebble is a radius that changes with the angle. Its numbers drift at slow speeds that never line up, so the group doesn't visibly repeat.
// The words are ordinary page text on top. A phone that can't do this gets still pebbles from style.css.
const GRAIN = 0.24, SKY_GRAIN = 22;  // Step 3 of five that Mike saw, picked on the iPhone. On a computer it looks coarser. Step 2 is 0.2 and 19; step 1 is 0.16 and 16.
// The iPhone paints the strip behind its clock in one flat color, so in the shader the grain grows in from the top and leaves no edge.
const N = 512, S = Math.sin;

const VERT = 'attribute vec2 p;void main(){gl_Position=vec4(p,0.,1.);}';
const FRAG = `precision highp float;
uniform sampler2D noise;uniform vec3 sky[5];uniform vec4 at[3];uniform vec4 form[3];uniform vec4 wave[3];uniform vec3 dense[3];uniform vec3 light[3];uniform vec4 fade[3];uniform vec2 dir[3];
uniform vec3 view;uniform float unit,amount,skyGrain,night;
float rnd(vec2 q,float o){return texture2D(noise,(floor(q)+vec2(.5+o*37.,.5+o*91.))/${N}.).r;}
float mask(vec2 q,vec4 a,vec4 f,vec4 w){vec2 d=q-a.xy;float c=cos(f.z),s=sin(f.z);d=vec2(c*d.x+s*d.y,-s*d.x+c*d.y)/f.xy;float h=d.x==0.&&d.y==0.?0.:atan(d.y,d.x);
 float e=a.z*(1.+w.x*sin(2.*h+w.w)+w.y*sin(3.*h+w.w*1.7+1.)+w.z*sin(4.*h-w.w*1.3+2.)),g=unit*.8;return 1.-smoothstep(-g,g,length(d)-e);}
void main(){vec2 px=vec2(gl_FragCoord.x,view.y-gl_FragCoord.y),q=px*unit+vec2(view.x,0.);float y=q.y/844.;
 vec3 c=mix(sky[0],sky[1],clamp(y/.22,0.,1.));c=mix(c,sky[2],clamp((y-.22)/.2,0.,1.));c=mix(c,sky[3],clamp((y-.42)/.26,0.,1.));c=mix(c,sky[4],clamp((y-.68)/.32,0.,1.));
 c+=(rnd(px,0.)-.5)*skyGrain*smoothstep(0.,110.,q.y);
 float m[3];vec4 t[3];
 for(int i=0;i<3;i++){m[i]=mask(q,at[i],form[i],wave[i]);
  float k=smoothstep(0.,1.,(dot((q-at[i].xy)/(at[i].z*1.32),dir[i])+fade[i].x)/fade[i].y),n=rnd(px,float(i)+1.),on=smoothstep(-.03,.03,k-n);
  t[i]=vec4(mix(dense[i],light[i],mix(1.-k,mix(1.,(1.-k)*.25,on),amount)),mix(fade[i].w,fade[i].z,mix(k,on,amount))*m[i]);}
 if(night>.5){for(int i=0;i<3;i++)c+=t[i].rgb*t[i].a*(1.-c);}
 else{for(int i=0;i<2;i++)c=mix(c,vec3(1.,.988,.965),.55*m[i]);for(int i=0;i<2;i++)c=mix(c,c*t[i].rgb,t[i].a);c=mix(c,t[2].rgb,t[2].a);}
 gl_FragColor=vec4(c,1.);}`;
// one sheet of random numbers. The grain stays still, like paper, and the color moves through it.
function sheet() { const a = new Uint8Array(N * N); let s = 7; for (let i = 0; i < a.length; i++) { s = (Math.imul(s, 1664525) + 1013904223) >>> 0; a[i] = s >>> 24; } return a; }

function start(canvas) {
  const g = canvas.getContext('webgl', { alpha: false, antialias: false, powerPreference: 'low-power' });
  if (!g || g.isContextLost()) return null;
  const P = g.createProgram();
  for (const [k, text] of [[g.VERTEX_SHADER, VERT], [g.FRAGMENT_SHADER, FRAG]]) { const o = g.createShader(k); g.shaderSource(o, text); g.compileShader(o); g.attachShader(P, o); }
  g.linkProgram(P); if (!g.getProgramParameter(P, g.LINK_STATUS)) return null;
  g.useProgram(P);
  g.bindBuffer(g.ARRAY_BUFFER, g.createBuffer()); g.bufferData(g.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), g.STATIC_DRAW);
  const l = g.getAttribLocation(P, 'p'); g.enableVertexAttribArray(l); g.vertexAttribPointer(l, 2, g.FLOAT, false, 0, 0);
  g.bindTexture(g.TEXTURE_2D, g.createTexture()); g.pixelStorei(g.UNPACK_ALIGNMENT, 1);
  g.texImage2D(g.TEXTURE_2D, 0, g.LUMINANCE, N, N, 0, g.LUMINANCE, g.UNSIGNED_BYTE, sheet());
  for (const k of [g.TEXTURE_MIN_FILTER, g.TEXTURE_MAG_FILTER]) g.texParameteri(g.TEXTURE_2D, k, g.NEAREST);
  const at = {};
  return { g, set: (name, kind, v) => { at[name] = at[name] || g.getUniformLocation(P, name); g['uniform' + kind](at[name], v); } };
}

// Every color a scene needs, from themes.css, as one row of numbers so that changing the theme can fade from one row to the next.
const colors = (night) => getComputedStyle(document.documentElement).getPropertyValue(night ? '--night' : '--day').match(/[0-9a-f]{6}/gi).flatMap((h) => [0, 2, 4].map((i) => parseInt(h.slice(i, i + 2), 16) / 255));

export function scene(canvas, night) {
  let gl = start(canvas), now = null, from = null, to = null, since = 0, fresh = true, view = [0, 0, 0], unit = 1;
  const plain = () => canvas.parentNode.classList.toggle('plain', !gl);
  plain();
  canvas.addEventListener('webglcontextlost', (e) => { e.preventDefault(); gl = null; });  // iOS can take it back while the app is away
  canvas.addEventListener('webglcontextrestored', () => { gl = start(canvas); fresh = true; plain(); });
  return {
    // w and h are the page's size, s how much the 390 by 844 design is scaled to fit it.
    fit(w, h, s) {
      const d = Math.min(2, devicePixelRatio || 1), W = Math.round(w * d), H = Math.round(h * d);
      canvas.style.cssText = `left:${(390 - w / s) / 2}px;width:${w / s}px;height:${h / s}px`;
      if (canvas.width !== W || canvas.height !== H) { canvas.width = W; canvas.height = H; }
      view = [(390 - w / s) / 2, H, 0]; unit = 1 / (d * s); fresh = true;
    },
    paint(fade) { const next = colors(night); from = now && fade ? now : next; to = next; since = performance.now(); fresh = true; },
    // t in seconds. open goes from 0 to 1 as the app opens: the colored pebbles start tucked behind the light one.
    // into goes from 0 to 1 as a sit starts: its pebbles begin where the setup screen left them, then grow and spread.
    // near goes from 0 to 1 over a sit: its pebbles slowly gather until, when the time is up, they lie on each other as nearly one shape.
    draw(t, open = 1, into = 1, near = 0) {
      if (!gl || !to) return;
      const { g, set } = gl, k = Math.min(1, (performance.now() - since) / 700);
      if (fresh || from !== to) {
        now = from === to ? to : from.map((v, i) => v + (to[i] - v) * k * k * (3 - 2 * k)); if (k === 1) from = to;
        const c = new Float32Array(now); set('sky', '3fv', c.subarray(0, 15)); set('dense', '3fv', c.subarray(15, 24)); set('light', '3fv', c.subarray(24, 33));
      }
      if (fresh) {
        g.viewport(0, 0, canvas.width, canvas.height); set('view', '3fv', view); set('unit', '1f', unit); set('night', '1f', night ? 1 : 0); set('amount', '1f', GRAIN); set('skyGrain', '1f', SKY_GRAIN / 255 * (night ? 0.5 : 1));
        set('fade', '4fv', night ? [0.02, 0.85, 0.8, 0.26, 0.02, 0.85, 0.8, 0.26, -0.5, 1.1, 0.3, 0.2] : [0.02, 0.85, 0.92, 0.62, 0.02, 0.85, 0.92, 0.62, -0.5, 1.1, 0.74, 0.66]);
        fresh = false;
      }
      // A tall leaning pebble, a wide one, and an upright one on top that holds the words, so it barely moves. In a sit they are larger, spread apart up and down, and change more.
      // The sizes and distances keep them inside 390 wide and above Pause and End through the whole drift.
      const e = night ? into : 0, mix = (day, sit) => day + (sit - day) * e;
      const cy = mix(288, 385) + 56 * (1 - open), up = S(t * Math.PI / 5), far = e * 0.85 * (1 + 0.2 * S(t * 0.16 - 0.5)), m = mix(1, 1.5), o = 0.2 + 0.8 * open;
      const at = [
        195 - o * (mix(44, 18) + 12 * far + 5 * S(t * 0.2)), cy - o * (14 + 86 * far + 14 * S(t * 0.12)), mix(112, 135) * (1 + 0.03 * up), 0,
        195 + o * (mix(42, 12) + 8 * far + 5 * S(t * 0.17 + 1)), cy + o * (18 + 90 * far + 14 * S(t * 0.12)), mix(106, 127) * (1 - 0.03 * up), 0,
        195 + mix(3, 16) * S(t * 0.14), cy + mix(3, 18) * S(t * 0.11 + 1), mix(116, 151) * (1 + 0.015 * S(t * 0.63 + 1)), 0];
      const f = mix(0.01, 0.07);
      const form = [
        0.86 + 0.05 * m * S(t * 0.19), 1.16 - 0.05 * m * S(t * 0.19), 0.42 + 0.2 * m * S(t * 0.13), 0,
        1.1 + 0.06 * m * S(t * 0.16 + 2), 0.92 - 0.05 * m * S(t * 0.16 + 2), -0.2 + 0.24 * m * S(t * 0.11 + 1), 0,
        0.9 + f * S(t * 0.15 + 4), 1.12 - f * S(t * 0.15 + 4), mix(0.05, 0.3) * S(t * 0.12 + 3), 0];
      const wave = [
        0.05 + 0.035 * m * S(t * 0.23), 0.055 + 0.035 * m * S(t * 0.17 + 1), 0.018 * m * S(t * 0.29), 0.5 + 0.5 * S(t * 0.1),
        0.035 + 0.035 * m * S(t * 0.21 + 3), 0.05 + 0.025 * m * S(t * 0.15 + 2), 0.02 * m * S(t * 0.27 + 1), 3.6 + 0.6 * S(t * 0.09 + 2),
        0.02 + mix(0.018, 0.048) * S(t * 0.18 + 2), 0.035 + mix(0.015, 0.048) * S(t * 0.14), 0.014 * S(t * 0.25 + 2), 2 + 0.4 * S(t * 0.08)];
      // Where the pebbles are when the time is up. They keep a little of their drift, so they still look alive.
      const x = 195 + 3 * S(t * 0.14), y = 385 + 5 * S(t * 0.11 + 1), tilt = 0.16 + 0.05 * S(t * 0.12), turn = 1.4 + 0.3 * S(t * 0.08);
      const goal = {
        at: [x - 6 + 2 * S(t * 0.2), y - 9 + 3 * S(t * 0.12), 137 * (1 + 0.02 * up), 0, x + 6 + 2 * S(t * 0.17 + 1), y + 9 + 3 * S(t * 0.13 + 2), 137 * (1 - 0.02 * up), 0, x, y, 141, 0],
        form: [0.9, 1.11, tilt + 0.05, 0, 0.92, 1.09, tilt - 0.05, 0, 0.91, 1.1, tilt, 0],
        wave: [0.035, 0.045, 0.012, turn + 0.12, 0.035, 0.045, 0.012, turn - 0.12, 0.03, 0.042, 0.012, turn],
      };
      const gather = (a, b) => a.map((v, n) => v + (b[n] - v) * near * e);
      set('at', '4fv', gather(at, goal.at)); set('form', '4fv', gather(form, goal.form)); set('wave', '4fv', gather(wave, goal.wave));
      set('dir', '2fv', [-0.77 + 0.12 * S(t * 0.13), -0.64, 0.77, 0.64 + 0.12 * S(t * 0.11), 0.31, 0.95]);
      g.drawArrays(g.TRIANGLES, 0, 3);
    },
  };
}
