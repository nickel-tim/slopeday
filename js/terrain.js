/* ============================================================
 * terrain.js -- the mountain in 3D (WebGL 2, no library)
 * ============================================================
 * Draws the ground of a resort from its height grid, the slopes lying on it and the lifts hanging
 * in the air between their stations. Names, numbers and people are drawn on top by skimap.js, which
 * uses the same camera (Terrain.camera) to find out where on the screen a place is.
 *
 * Camera: looks at the ground point cx, cy; pitch 0 = straight down, bearing = direction of view
 * (0 = north); k = pixels per metre at that point, exactly as on the flat map. At pitch 0 both
 * pictures are the same, so the change from flat to tilted has no jump.
 * Heights are raised by a third: true to scale, mountains look flatter than one remembers them.
 * ============================================================ */

var Terrain = (function () {
    'use strict';

    var RAISE = 1.33, LIFT_M = 9;

    /* c: { cx, cy, k, pitch, bearing, W, H, h0 } -> functions between ground and screen */
    function camera(R, c) {
        var f = 1.25 * Math.max(c.W, c.H), D = f / c.k, sp = Math.sin(c.pitch), cp = Math.cos(c.pitch), sb = Math.sin(c.bearing), cb = Math.cos(c.bearing);
        var ex = RAISE * Math.min(1, c.pitch / 0.35), z0 = c.h0 * ex;
        var eye = { x: c.cx - sb * sp * D, y: c.cy - cb * sp * D, z: z0 + cp * D };
        function to(x, y, h) {                                           // -> { x, y, d: distance in the direction of view }
            var dx = x - c.cx, dy = y - c.cy, z = h * ex - z0, u = dx * cb - dy * sb, v = dx * sb + dy * cb, d = D + v * sp - z * cp;
            if (d < D * .04) return null;
            return { x: c.W / 2 + f * u / d, y: c.H / 2 - f * (v * cp + z * sp) / d, d: d, s: D / d };
        }
        function ray(X, Y) { var a = (X - c.W / 2) / f, b = (c.H / 2 - Y) / f, v = sp + b * cp, z = -cp + b * sp; return { x: a * cb + v * sb, y: -a * sb + v * cb, z: z }; }
        /* Ground point of the level plane under a pixel; near the horizon it is held back */
        function plane(X, Y) { var r = ray(X, Y), t = r.z < -.06 ? -cp * D / r.z : 5 * D; t = Math.min(t, 5 * D); return { x: eye.x + r.x * t, y: eye.y + r.y * t }; }
        /* What is really hit under a pixel */
        function hit(X, Y) {
            var r = ray(X, Y), t = D * .1, st = D * .012, last = t;
            for (var i = 0; i < 420; i++) { var z = eye.z + r.z * t; if (z < R.ground(eye.x + r.x * t, eye.y + r.y * t) * ex) { for (var j = 0; j < 8; j++) { var m = (last + t) / 2; if (eye.z + r.z * m < R.ground(eye.x + r.x * m, eye.y + r.y * m) * ex) t = m; else last = m; } return { x: eye.x + r.x * t, y: eye.y + r.y * t, d: t }; } last = t; t += st * (1 + i * .01); }
            return null;
        }
        /* Is a mountain in between? */
        function hidden(x, y, h) {
            var z = h * ex + 22, dx = eye.x - x, dy = eye.y - y, dz = eye.z - z, L = Math.hypot(dx, dy) || 1, n = 44, far = Math.min(1, 9000 / L);
            for (var i = 2; i <= n; i++) { var t = i / n * far; t = t * t / far * .7 + t * .3; if (R.ground(x + dx * t, y + dy * t) * ex > z + dz * t) return true; }
            return false;
        }
        return { f: f, D: D, ex: ex, z0: z0, eye: eye, to: to, plane: plane, hit: hit, hidden: hidden, sp: sp, cp: cp, sb: sb, cb: cb };
    }
    /* Steepest view that does not put the eye inside a mountain */
    function safePitch(R, c, want) {
        for (var p = want; p > .05; p -= .04) { var q = Object.assign({}, c, { pitch: p }), m = camera(R, q); if (m.eye.z > R.ground(m.eye.x, m.eye.y) * m.ex + 120) return p; }
        return .05;
    }

    var HEAD = '#version 300 es\nprecision highp float;\nuniform vec4 A;uniform vec4 B;uniform vec4 C;uniform vec2 P;' +          // A: cx cy z0 ex, B: sp cp sb cb, C: f D near far, P: half screen
        'vec3 eye(vec3 p){vec2 d=p.xy-A.xy;float z=p.z*A.w-A.z,u=d.x*B.w-d.y*B.z,v=d.x*B.z+d.y*B.w;return vec3(u,v*B.y+z*B.x,C.y+v*B.x-z*B.y);}' +
        'vec4 clip(vec3 e,float b){float d=e.z*b;return vec4(C.x*e.x/P.x,C.x*e.y/P.y,((C.w+C.z)*d-2.*C.w*C.z)/(C.w-C.z)*(e.z/max(d,1.)),e.z);}';
    var GROUND_V = HEAD + 'in vec3 p;in vec2 t;in vec3 n;out vec2 uv;out float h;out float dist;out vec3 nn;void main(){vec3 e=eye(p);uv=t;h=p.z;dist=e.z;nn=n;gl_Position=clip(e,1.);}';
    var GROUND_F = '#version 300 es\nprecision highp float;in vec2 uv;in float h;in float dist;in vec3 nn;uniform sampler2D T;uniform vec3 land;uniform vec3 sky;uniform vec4 S;uniform vec2 M;out vec4 o;' +       // S: relief, contour minor, major, side light; M: size in metres
        'void main(){float a=texture(T,uv).a;vec3 c=land*(1.-S.x*a);float q=dot(normalize(nn),normalize(vec3(-.55,.55,.62)));c*=1.-max(S.w,0.)*(1.-smoothstep(-.1,.85,q));c+=vec3(.8,.93,1.)*max(-S.w,0.)*smoothstep(.35,1.,q);' +
        'float w=fwidth(h/100.),l=abs(fract(h/100.-.5)-.5)/max(w,1e-5);float m=abs(fract(h/500.-.5)-.5)/max(w/5.,1e-5);float k=1.-smoothstep(.2,.5,w);vec3 cl=S.y>0.?vec3(.16,.24,.28):vec3(1.);' +
        'c=mix(c,cl,(1.-smoothstep(.4,1.2,l))*abs(S.y)*k);c=mix(c,cl,(1.-smoothstep(.6,1.6,m))*abs(S.z));' +
        'vec2 g=min(uv,1.-uv)*M;float e=smoothstep(0.,1700.,min(g.x,g.y));o=vec4(c,1.)*e;}';
    var LINE_V = HEAD + 'in vec3 a;in vec3 b;in vec3 c;uniform float w;uniform float bias;out float s;out float fe;uniform vec4 X;void main(){vec3 ea=eye(a),eb=eye(b);float nr=C.z*1.05;' +      // c: side, end, metres from the start; X: extent
        'if(ea.z<nr&&eb.z<nr){gl_Position=vec4(2.,2.,2.,1.);return;}if(ea.z<nr)ea=mix(eb,ea,(eb.z-nr)/(eb.z-ea.z));if(eb.z<nr)eb=mix(ea,eb,(ea.z-nr)/(ea.z-eb.z));' +
        'vec4 pa=clip(ea,bias),pb=clip(eb,bias);vec2 qa=pa.xy/pa.w*P,qb=pb.xy/pb.w*P,d=qb-qa;float L=length(d);d=L>.001?d/L:vec2(1.,0.);vec4 r=c.y<.5?pa:pb;float ww=w*clamp(C.y/r.w,.42,1.9)*.5;' +
        'vec2 of=vec2(-d.y,d.x)*c.x*ww+d*(c.y*2.-1.)*ww*.55;r.xy+=of/P*r.w;s=c.z;vec3 q=c.y<.5?a:b;vec2 g=min(q.xy-X.xy,X.zw-q.xy);fe=smoothstep(0.,1700.,min(g.x,g.y));gl_Position=r;}';
    var LINE_F = '#version 300 es\nprecision highp float;in float s;in float fe;uniform vec4 col;uniform vec2 dash;out vec4 o;void main(){if(dash.x>0.&&mod(s,dash.y)>dash.x)discard;o=vec4(col.rgb*col.a,col.a)*fe;}';

    function rgb(c) { return [parseInt(c.slice(1, 3), 16) / 255, parseInt(c.slice(3, 5), 16) / 255, parseInt(c.slice(5, 7), 16) / 255]; }
    function blend(a, b, f) { return a.map(function (x, i) { return x + (b[i] - x) * f; }); }

    /* -> { draw(cam state, look), ok() } or null without WebGL 2 */
    function create(canvas) {
        var gl = canvas.getContext('webgl2', { antialias: true, alpha: true, premultipliedAlpha: true, powerPreference: 'low-power' }); if (!gl) return null;
        var lost = false, sets = {}, G, L;
        canvas.addEventListener('webglcontextlost', function (e) { e.preventDefault(); lost = true; }); canvas.addEventListener('webglcontextrestored', function () { lost = false; sets = {}; setup(); });
        function program(v, f) {
            var p = gl.createProgram(); [[gl.VERTEX_SHADER, v], [gl.FRAGMENT_SHADER, f]].forEach(function (q) { var s = gl.createShader(q[0]); gl.shaderSource(s, q[1]); gl.compileShader(s); if (!gl.getShaderParameter(s, gl.COMPILE_STATUS) && !gl.isContextLost()) throw new Error(gl.getShaderInfoLog(s)); gl.attachShader(p, s); });
            gl.linkProgram(p); if (!gl.getProgramParameter(p, gl.LINK_STATUS) && !gl.isContextLost()) throw new Error(gl.getProgramInfoLog(p));
            var u = {}; return { p: p, u: function (n) { return u[n] === undefined ? (u[n] = gl.getUniformLocation(p, n)) : u[n]; }, a: function (n) { return gl.getAttribLocation(p, n); } };
        }
        function setup() { G = program(GROUND_V, GROUND_F); L = program(LINE_V, LINE_F); }
        function buffer(t, d) { var b = gl.createBuffer(); gl.bindBuffer(t, b); gl.bufferData(t, d, gl.STATIC_DRAW); return b; }

        /* lines: [{ pts: [{ x, y, h? }] }], air: hang between the points instead of lying on the ground */
        function strokes(R, lines, air) {
            var v = [], ix = [], n = 0;
            lines.forEach(function (l) {
                var p = l.pts, q = [], s = 0; if (p.length < 2) return;
                for (var i = 0; i < p.length; i++) {
                    if (i) { var a = p[i - 1], b = p[i], len = Math.hypot(b.x - a.x, b.y - a.y), m = Math.max(1, Math.ceil(len / (air ? 90 : 30))); for (var j = 1; j < m; j++) { var f = j / m; put(a.x + f * (b.x - a.x), a.y + f * (b.y - a.y), air ? a.h + f * (b.h - a.h) : 0); } }
                    put(p[i].x, p[i].y, p[i].h);
                }
                function put(x, y, h) { var g = R.ground(x, y), z = air ? Math.max(h + LIFT_M, g + LIFT_M) : g + 2, o = q[q.length - 1]; if (o) { var d = Math.hypot(x - o[0], y - o[1]); if (d < .5) return; s += d; } q.push([x, y, z, s]); }
                for (var k = 1; k < q.length; k++) { var A = q[k - 1], B = q[k]; [[-1, 0], [1, 0], [-1, 1], [1, 1]].forEach(function (c) { v.push(A[0], A[1], A[2], B[0], B[1], B[2], c[0], c[1], c[1] ? B[3] : A[3]); }); ix.push(n, n + 1, n + 2, n + 1, n + 3, n + 2); n += 4; }
            });
            if (!n) return null;
            var vao = gl.createVertexArray(); gl.bindVertexArray(vao); var vb = buffer(gl.ARRAY_BUFFER, new Float32Array(v)); [['a', 0], ['b', 12], ['c', 24]].forEach(function (q) { var i = L.a(q[0]); gl.enableVertexAttribArray(i); gl.vertexAttribPointer(i, 3, gl.FLOAT, false, 36, q[1]); });
            var ib = buffer(gl.ELEMENT_ARRAY_BUFFER, new Uint32Array(ix)); gl.bindVertexArray(null);
            return { vao: vao, n: ix.length, free: function () { gl.deleteVertexArray(vao); gl.deleteBuffer(vb); gl.deleteBuffer(ib); } };
        }
        function resort(R) {
            if (sets[R.key]) return sets[R.key];
            var g = R.grid, w = g.w, h = g.h, v = new Float32Array(w * h * 8), ix = new Uint32Array((w - 1) * (h - 1) * 6), a = R.relief.a, b = R.relief.b, i = 0;
            for (var y = 0; y < h; y++) for (var x = 0; x < w; x++) {
                var k = y * w + x, X = g.x0 + x * g.dx, Y = g.y0 + y * g.dy, zx = (g.z[y * w + Math.min(w - 1, x + 1)] - g.z[y * w + Math.max(0, x - 1)]) / (2 * g.dx), zy = (g.z[Math.min(h - 1, y + 1) * w + x] - g.z[Math.max(0, y - 1) * w + x]) / (2 * g.dy), n = Math.hypot(zx, zy, 1);
                v.set([X, Y, g.z[k], (X - a.x) / (b.x - a.x), (Y - a.y) / (b.y - a.y), -zx / n, -zy / n, 1 / n], k * 8);
                if (x < w - 1 && y < h - 1) { ix.set([k, k + w, k + 1, k + 1, k + w, k + w + 1], i); i += 6; }
            }
            var vao = gl.createVertexArray(); gl.bindVertexArray(vao); buffer(gl.ARRAY_BUFFER, v); [['p', 3, 0], ['t', 2, 12], ['n', 3, 20]].forEach(function (q) { var at = G.a(q[0]); if (at < 0) return; gl.enableVertexAttribArray(at); gl.vertexAttribPointer(at, q[1], gl.FLOAT, false, 32, q[2]); }); buffer(gl.ELEMENT_ARRAY_BUFFER, ix); gl.bindVertexArray(null);
            var s = { vao: vao, n: ix.length, ext: [Math.min(g.x0, g.x0 + g.dx * (w - 1)), g.y0 + g.dy * (h - 1), g.x0 + g.dx * (w - 1), g.y0], size: [g.dx * (w - 1), -g.dy * (h - 1)], run: {}, tex: null };
            s.all = strokes(R, R.runs); ['b', 'r', 's', 'f', 'c'].forEach(function (d) { s.run[d] = strokes(R, R.runs.filter(function (r) { return r.d === d; })); });
            s.lift = strokes(R, R.lifts.filter(function (l) { return l.kind !== 'carpet'; }), true); s.base = {}; ['w', 's', 'x'].forEach(function (q) { s.base[q] = strokes(R, R.base.filter(function (l) { return l.k === q; })); });
            return (sets[R.key] = s);
        }
        function texture(s, img) { if (s.tex || !img || !img.complete || !img.naturalWidth) return; s.tex = gl.createTexture(); gl.bindTexture(gl.TEXTURE_2D, s.tex); gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, false); gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, img); gl.generateMipmap(gl.TEXTURE_2D); [[gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR], [gl.TEXTURE_MAG_FILTER, gl.LINEAR], [gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE], [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE]].forEach(function (q) { gl.texParameteri(gl.TEXTURE_2D, q[0], q[1]); }); }

        function heatStrokes(R, h) { var q = { rest: h.rest.length ? strokes(R, h.rest) : null, b: h.b.map(function (l) { return l.length ? strokes(R, l) : null; }) }; q.free = function () { [q.rest].concat(q.b).forEach(function (x) { if (x) x.free(); }); }; return q; }
        var extra = {};                                                  // way, own line, marked slope: rebuilt when they change
        /* c: camera state, look: { R, img, land, ink, me, dark, colors, faint, way, track, pick, D (pixel ratio) } */
        function draw(c, o) {
            if (lost) return false;
            var R = o.R, s = resort(R), m = camera(R, c), w = Math.round(c.W * o.D), h = Math.round(c.H * o.D);
            if (canvas.width !== w || canvas.height !== h) { canvas.width = w; canvas.height = h; }
            texture(s, o.img);
            gl.viewport(0, 0, w, h); gl.clearColor(0, 0, 0, 0); gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT); gl.enable(gl.DEPTH_TEST); gl.depthFunc(gl.LEQUAL); gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
            var near = Math.max(30, m.D * .05), far = m.D * 3 + 45000;
            function common(p) { gl.useProgram(p.p); gl.uniform4f(p.u('A'), c.cx, c.cy, m.z0, m.ex); gl.uniform4f(p.u('B'), m.sp, m.cp, m.sb, m.cb); gl.uniform4f(p.u('C'), m.f, m.D, near, far); gl.uniform2f(p.u('P'), c.W / 2, c.H / 2); }
            var land = rgb(o.land), ink = rgb(o.ink), me = rgb(o.me), side = Math.min(1, c.pitch / .6);
            common(G); gl.uniform3fv(G.u('land'), land); gl.uniform3fv(G.u('sky'), land); gl.uniform2fv(G.u('M'), s.size); gl.uniform4f(G.u('S'), s.tex ? (o.dark ? .7 : .8) : 0, o.dark ? -.08 : .14, o.dark ? -.16 : .3, (o.dark ? -.17 : .2) * side);
            gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, s.tex); gl.uniform1i(G.u('T'), 0); gl.bindVertexArray(s.vao); gl.depthMask(true); gl.drawElements(gl.TRIANGLES, s.n, gl.UNSIGNED_INT, 0);

            common(L); gl.uniform4fv(L.u('X'), s.ext); gl.depthMask(false);
            function line(q, col, width, dash, bias) { if (!q) return; gl.uniform4f(L.u('col'), col[0], col[1], col[2], 1); gl.uniform1f(L.u('w'), width); gl.uniform1f(L.u('bias'), bias || .994); gl.uniform2f(L.u('dash'), dash ? dash[0] : 0, dash ? dash[1] : 1); gl.bindVertexArray(q.vao); gl.drawElements(gl.TRIANGLES, q.n, gl.UNSIGNED_INT, 0); }
            var k = c.k, wd = Math.max(1.8, Math.min(9, 1.2 + k * 26)) * (o.heat ? 1.35 : 1), ft = o.faint ? .5 : 0;
            line(s.base.w, rgb(o.dark ? '#34556a' : '#a9c6d8'), 2.5); line(s.base.s, rgb(o.dark ? '#3a4247' : '#ffffff'), 3); line(s.base.x, rgb(o.dark ? '#4a5257' : '#aeb7bb'), 1.5);
            line(s.all, blend(rgb(o.dark ? '#7d878c' : '#ffffff'), land, o.dark ? .3 : 0), wd + Math.min(4, 1.2 + k * 10));
            if (o.heat) { var hs = own('heat', o.heat, function () { return heatStrokes(R, o.heat); }); line(hs.rest, rgb(o.cold), wd * .7, null, .9935); hs.b.forEach(function (q, i) { line(q, rgb(o.warm[i]), wd * (1 + i * .22), null, .9933 - i * .0001); }); }
            else ['f', 'c', 'b', 'r', 's'].forEach(function (d) { line(s.run[d], blend(rgb(o.colors[d]), land, ft), d === 'c' ? wd * .6 : wd, d === 'f' || d === 'c' ? [45, 95] : null, .9935); });
            function own(key, data, make) { var e = extra[key]; if (!e || e.data !== data || e.R !== R) { if (e && e.q) e.q.free(); e = extra[key] = { data: data, R: R, q: data ? make() : null }; } return e.q; }
            var pk = o.pick, qp = own('pick', pk, function () { return strokes(R, pk.runs || [pk], !!pk.lift); }); if (qp) { line(qp, ink, wd + 8, null, .992); line(qp, me, wd + 5, null, .9915); line(qp, pk.lift ? ink : rgb(o.colors[pk.d]), pk.lift ? 2.5 : wd, null, .991); }
            line(s.lift, blend(ink, land, o.faint ? .4 : k < .03 ? .35 : 0), k > .05 ? 2.2 : 1.6, null, .993);
            var qw = own('way', o.way, function () { return strokes(R, [{ pts: o.way.map(function (i) { return R.N[i]; }) }]); }); if (qw) { line(qw, ink, wd + 6, null, .991); line(qw, me, wd + 2.5, null, .9905); }
            var qt = own('track', o.track, function () { return strokes(R, [{ pts: o.track }]); }); if (qt) { line(qt, ink, 5.5, null, .991); line(qt, me, 3.2, null, .9905); }
            gl.bindVertexArray(null); gl.depthMask(true);
            return true;
        }
        setup();
        return { draw: draw, lost: function () { return lost; } };
    }

    /* From where do the slopes look at you? Direction of view up the mountain, for a part of the map */
    function face(R, box) {
        var x = 0, y = 0; R.runs.forEach(function (r) { var a = r.pts[0], b = r.pts[r.pts.length - 1], m = r.pts[r.pts.length >> 1]; if (box && (m.x < box.x0 || m.x > box.x1 || m.y < box.y0 || m.y > box.y1)) return; var w = (a.h - b.h) / (Math.hypot(a.x - b.x, a.y - b.y) || 1); x += (a.x - b.x) * w; y += (a.y - b.y) * w; });
        return x || y ? Math.atan2(x, y) : 0;
    }
    return { create: create, camera: camera, safePitch: safePitch, face: face };
})();
