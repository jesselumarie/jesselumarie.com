// The transparent pass sits above the astronomical sky and below the rain,
// reflected room and ink. CSS paints the photographs until the first draw.
(() => {
  'use strict';
  const scene = document.querySelector('.scenery');
  const canvas = scene.querySelector('.landscape');
  const gl = canvas.getContext('webgl2', { antialias: false, depth: false, powerPreference: 'low-power' });
  if (!gl) return;

  const vertex = `#version 300 es
    out vec2 uv;
    void main() {
      vec2 p = vec2(gl_VertexID == 1 ? 2. : 0., gl_VertexID == 2 ? 2. : 0.);
      uv = vec2(p.x, 1. - p.y);
      gl_Position = vec4(p * 2. - 1., 0., 1.);
    }`;

  const fragment = `#version 300 es
    precision highp float;
    in vec2 uv;
    out vec4 result;
    uniform sampler2D ridge, snow, cumulus, middle, cirrus;
    uniform vec2 size;
    uniform vec4 photo;
    uniform vec3 cover, drift, sun, lens;
    uniform float beam, lowSun, face, west, night, dusk, exposure, direct, glare;
    uniform int snowpack;

    // Texture samples and output are premultiplied, including the fine foliage.
    vec4 over(vec4 front, vec4 back) {
      return front + back * (1. - front.a);
    }

    // A cloud's coverage controls optical thickness. Keep dense cores opaque
    // while revealing the light transmitted through the thinner edges.
    vec4 vapor(vec4 texel, float amount, float scatter, float altitude) {
      float density = texel.a * amount;
      float alpha = 1. - exp(-5.4 * density);
      float light = smoothstep(.56, 1., texel.r / max(.001, texel.a));
      float silver = light + (1. - light) * scatter * (1. - texel.a);
      vec3 shade = mix(vec3(.42,.53,.69), vec3(1.,.986,.97), silver);
      float warm = lowSun * (.56 + .44 * max(beam, face));
      vec3 base = mix(vec3(.32,.29,.44), vec3(.84,.43,.24), scatter);
      vec3 rim = mix(vec3(1.10,.55,.29), vec3(1.36,1.06,.59), scatter);
      shade = mix(shade, mix(base, rim, silver), warm);
      // High ice remains illuminated after the lower cloud base falls into shade.
      shade *= 1. - dusk * (.34 - .30 * altitude) * (1. - silver);
      shade = mix(shade, vec3(.12,.17,.27) + .11 * light, night);
      return vec4(shade * exposure * alpha, alpha);
    }

    // Each layer has its own altitude/scale, but uses equal pixel magnification
    // on both axes. A narrow window crops the cloud bank instead of squeezing it.
    vec2 cloudUVAt(vec2 p, sampler2D tex, float scale, vec2 offset) {
      vec2 dimensions = vec2(textureSize(tex, 0));
      float aspect = dimensions.x / dimensions.y;
      return vec2((p.x - size.x * .5) / (size.y * aspect), uv.y) * scale + offset;
    }

    vec4 clouds(vec2 p, float scatter) {
      vec2 iceUV = cloudUVAt(p, cirrus, 1.1, vec2(.46 + drift.z, 0.));
      vec4 ice = texture(cirrus, iceUV);
      // Shear the edges gently as the air at different altitudes slides past.
      vec2 eddy = vec2(ice.a, texture(cirrus, iceUV * 2. + drift.yz).a);
      vec2 cloudUV = cloudUVAt(p, cumulus, 1.85, vec2(.495 + drift.x, -.45)) + .022 * eddy;
      vec4 low = texture(cumulus, cloudUV);
      // Sample the thickness toward the source to find the sunward rim.
      vec2 toward = sun.xy * lens.z - (p - lens.xy) * sun.z;
      vec2 offset = toward / max(1., length(toward)) * vec2(.014,.035);
      float rim = max(0., low.a - textureLod(cumulus, cloudUV + offset, 3.).a);
      low.rgb += .33 * beam * rim * low.a;
      // Foreshortening at the horizon compresses the distant bank vertically.
      vec4 bank = texture(middle, cloudUVAt(p, middle, 3.9, vec2(.975 + drift.y, -2.35)));
      vec4 sky = vapor(ice, cover.z * .92, scatter, 1.);
      sky = over(vapor(bank, cover.y * .62, scatter, .52), sky);
      return over(vapor(low, cover.x * 1.28, scatter, 0.), sky) * (1. - smoothstep(.75, .95, uv.y));
    }

    vec4 terrain(vec2 st, float scatter) {
      // Sample before the alpha branch. Implicit mip selection needs all
      // four neighboring fragments, including the sky above a peak.
      // The two seasonal photographs have different viewpoints. Only one
      // exposure can supply the skyline, trees and fine rock detail.
      bool winter = snowpack == 2;
      vec2 dy = vec2(0., 2./367.);
      vec4 land = winter ? texture(snow, st) : texture(ridge, st);
      vec4 above = winter ? texture(snow, st - dy) : texture(ridge, st - dy);
      vec4 below = winter ? texture(snow, st + dy) : texture(ridge, st + dy);
      if (land.a < .001) return vec4(0.);
      vec3 color = land.rgb / land.a;
      // At the skyline, suppress the bright fringe of the original exposure.
      color = mix(color, below.rgb, .78 * (1. - above.a));
      // The green mesa and pines stand in front of the blue forest. The
      // brighter, less saturated sandstone in that forest faces east.
      float far = smoothstep(-.031,.018,color.b - color.g) * (1. - smoothstep(.59,.77,st.y));
      float slab = far * smoothstep(.29,.445,color.r);
      float grass = (1. - far) * smoothstep(.30,.51,color.g);
      // Let the broad penumbra of the low bank pass over the slopes.
      vec2 ground = vec2(st.x * .93 + drift.x, .54 + .23 * st.y - .12 * far);
      float shadow = textureLod(cumulus, ground, 5.).a * cover.x;
      float light = direct * (1. - .85 * shadow);
      float morning = face * light;
      vec3 rock = (color - vec3(.24,.32,.37)) * 1.28 + vec3(.215,.30,.34);
      rock += slab * vec3(.10,.042,.014);
      rock += morning * (slab * vec3(.32,.18,.08) + grass * vec3(.15,.12,.02));
      rock += lowSun * morning * slab * vec3(.26,.015,-.10);
      rock += grass * vec3(.07,.09,-.03) * light;
      rock *= (1. - .38 * shadow) * (1. - .50 * west) * (1. - .36 * dusk);
      rock *= .77 + .23 * smoothstep(.08, .45, direct);
      if (snowpack != 0) {
        vec3 snowLight = mix(vec3(.82,.85,.91), vec3(1.1,1.,.92), morning);
        snowLight *= (1. - .34 * west - .35 * dusk) * (1. - .30 * shadow);
        if (winter) {
          rock = snowLight * color;
        } else {
          // For patchy cover, take only a broad accumulation map from winter.
          // Preserve the local contrast of the exposed slabs and pines.
          vec4 field = textureLod(snow, st, 4.);
          float depth = smoothstep(.35, .83, field.g / max(field.a, .001));
          float ledge = smoothstep(.18, .55, color.g);
          float deposit = depth * (.16 + .68 * ledge) * (1. - .62 * slab);
          rock = mix(rock, snowLight * (.40 + .86 * color.g), deposit);
        }
      }
      // Aerial perspective separates the slabs from the much nearer trees.
      rock += far * vec3(.045,.059,.097) * (1. - morning);
      rock += scatter * lowSun * (.14 + .86 * far) * vec3(.41,.17,.064);
      vec3 moonlit = rock * vec3(.29,.42,.67);
      rock = mix(rock, moonlit, night);
      return vec4(max(rock, 0.) * exposure * land.a, land.a);
    }

    // Rayleigh scattering varies with the squared cosine of the sun angle.
    // The optical path grows longer toward the horizon, even in a clear sky.
    vec4 air(vec3 ray, float cosine) {
      float horizon = exp(-4.8 * max(0., .134 - ray.y));
      float phase = cosine * cosine;
      float clear = direct * (1. - dusk) * (1. - lowSun * west);
      vec3 tint = mix(vec3(.08,.36,.73), vec3(.79,.92,1.), phase);
      float depth = clear * (.25 - .2 * horizon);
      vec4 sky = vec4(tint * depth, depth);
      // Boulder skyglow under the dark western sky.
      float glow = night * horizon * exposure * .44;
      return over(vec4(vec3(1.,.63,.34) * glow, glow), sky);
    }

    void main() {
      vec2 p = uv * size;
      vec3 ray = normalize(vec3(p - lens.xy, lens.z));
      float cosine = dot(ray, sun);
      float scatter = beam * exp(-2.3 * length(ray - sun));
      vec4 field = air(ray, cosine);
      if (any(greaterThan(cover, vec3(0.)))) field = over(clouds(p, scatter), field);
      vec2 st = (p - photo.xy) / photo.zw;
      result = over(terrain(st, scatter), field);
      // Only a direct beam reveals fine dust on the near pane. Its pattern
      // stays in glass coordinates as the emitter moves across the sky.
      if (glare > 0. && cosine > .94) {
        float grain = fract(52.982 * fract(dot(floor(p), vec2(.06711,.00584))));
        float glint = smoothstep(.996, 1., grain) * glare * exp(-72. * (1. - cosine));
        result = over(vec4(1.,.92,.74,1.) * glint * .48, result);
      }
      // Keep bright rims premultiplied. WebKit can wrap overbright red into green.
      result.rgb = min(result.rgb, vec3(result.a));
    }`;

  const program = gl.createProgram();
  for (const [type, source] of [[gl.VERTEX_SHADER, vertex], [gl.FRAGMENT_SHADER, fragment]]) {
    const shader = gl.createShader(type);
    gl.shaderSource(shader, source);
    gl.compileShader(shader);
    gl.attachShader(program, shader);
    gl.deleteShader(shader);
  }
  gl.linkProgram(program);
  if (!gl.getProgramParameter(program, gl.LINK_STATUS)) {
    console.warn('Glass landscape:', gl.getProgramInfoLog(program));
    return;
  }
  gl.useProgram(program);
  const uniforms = {};
  for (let i = 0; i < gl.getProgramParameter(program, gl.ACTIVE_UNIFORMS); i++) {
    const { name } = gl.getActiveUniform(program, i);
    uniforms[name] = gl.getUniformLocation(program, name);
  }

  const still = matchMedia('(prefers-reduced-motion: reduce)');
  const root = document.documentElement;
  let ready = false, moving = false, frame, last = 0, snowReady = false, snowpack = 0;
  let cloudAnimations = [], lowDrift = 0, lowCover = 0;
  function render() {
    if (!ready || document.hidden || !canvas.width || gl.isContextLost()) return;
    if (snowpack && !snowReady) {
      scene.classList.remove('landscape-ready', 'lit-clouds');
      return;
    }
    const drift = cloudAnimations.map(a => a?.effect.getComputedTiming().progress || 0);
    lowDrift = drift[0];
    gl.uniform3f(uniforms.drift, ...drift);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
  }

  function tick(now) {
    frame = 0;
    if (!moving || still.matches || document.hidden || gl.isContextLost()) return;
    if (now - last >= 1000 / 24 - 1) {
      last = now;
      render();
    }
    frame = requestAnimationFrame(tick);
  }

  function refresh() {
    // Share the CSS clocks with the fallback, including wind rate changes,
    // the preview film and visitors who ask for a stationary sky.
    const banks = scene.querySelector('.scenery-clouds');
    const animations = banks.getAnimations({subtree: true}).filter(a => a.animationName === 'sky-drift');
    cloudAnimations = ['::after', null, '::before'].map(pseudo =>
      animations.find(a => a.effect.pseudoElement === pseudo));
    render();
    if (ready && canvas.width && !gl.isContextLost() && (!snowpack || snowReady)) {
      scene.classList.add('landscape-ready');
      scene.classList.toggle('lit-clouds', moving);
    }
    if (ready && moving && !frame && !still.matches && !document.hidden) frame = requestAnimationFrame(tick);
  }

  canvas.addEventListener('webglcontextlost', () => {
    cancelAnimationFrame(frame);
    scene.classList.remove('landscape-ready', 'lit-clouds');
  });
  still.addEventListener('change', refresh);
  document.addEventListener('visibilitychange', refresh);

  gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, true);
  async function upload(unit, name, image) {
    if (typeof image === 'string') {
      const url = image;
      image = new Image();
      image.src = '/glass/' + url;
    }
    await image.decode();
    gl.activeTexture(gl.TEXTURE0 + unit);
    gl.bindTexture(gl.TEXTURE_2D, gl.createTexture());
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, image);
    gl.generateMipmap(gl.TEXTURE_2D);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
    gl.uniform1i(uniforms[name], unit);
  }

  const cumulus = new Image();
  cumulus.src = '/glass/clouds-cumulus.webp?v=volume';
  Promise.all([
    upload(0, 'ridge', scene.querySelector('.ridge-photo')),
    upload(1, 'cirrus', 'clouds-cirrus.webp'),
    upload(2, 'middle', 'clouds-middle.webp?v=volume'),
    upload(3, 'cumulus', cumulus),
  ]).then(() => {
    ready = true;
    refresh();
  }).catch(() => { /* Keep the individual CSS photographs if a texture is missing. */ });

  let snowLoad;
  window.GlassLandscape = {
    // Redraw immediately before a photograph. The compositor is free to
    // discard the WebGL drawing buffer between animation frames.
    render,
    // Project the near wisps of the moving cumulus bank across a distant
    // subject. Match cloudUV above without reading the WebGL buffer back.
    veil(ctx, x, y, w, h, density) {
      if (!lowCover || !scene.classList.contains('lit-clouds')) return;
      const span = h * (cumulus.naturalWidth / cumulus.naturalHeight) / 1.85;
      const u = (x - w * .5) / span + .495 + lowDrift;
      const v = y / h * 1.85 - .45;
      ctx.save();
      ctx.translate(ctx.canvas.width / 2, ctx.canvas.height / 2);
      ctx.scale(density, density);
      ctx.globalCompositeOperation = 'destination-out';
      ctx.globalAlpha = Math.min(.48, .85 * lowCover);
      const left = Math.floor(u + .5) - u;
      for (const tile of [left - 1, left]) {
        ctx.drawImage(cumulus, tile * span, -v * h / 1.85, span, h / 1.85);
      }
      ctx.restore();
    },
    resize(pane, photo, lens) {
      const scale = Math.min(devicePixelRatio, 2, Math.sqrt(2400000 / (pane.width * pane.height)));
      const w = Math.round(pane.width * scale), h = Math.round(pane.height * scale);
      if (canvas.width !== w || canvas.height !== h) {
        canvas.width = w;
        canvas.height = h;
        gl.viewport(0, 0, w, h);
      }
      gl.uniform2f(uniforms.size, pane.width, pane.height);
      gl.uniform3fv(uniforms.lens, lens);
      gl.uniform4f(uniforms.photo, photo.left - pane.left, photo.top - pane.top, photo.width, photo.height);
      render();
    },
    light(sun, direction, beam, clouds, cloudSun, code, glare) {
      const deck = root.dataset.lowCloud === 'deck' || code >= 3;
      moving = !deck && clouds.some(c => c > 0);
      lowCover = moving ? clouds[0] : 0;
      const direct = deck ? Math.min(.08, cloudSun) : cloudSun;
      gl.uniform3fv(uniforms.cover, moving ? clouds : [0, 0, 0]);
      gl.uniform3fv(uniforms.sun, direction);
      gl.uniform1f(uniforms.beam, beam);
      gl.uniform1f(uniforms.glare, glare);
      gl.uniform1f(uniforms.direct, direct);
      gl.uniform1f(uniforms.lowSun, sun.lowSun);
      gl.uniform1f(uniforms.face, sun.faceSun);
      gl.uniform1f(uniforms.west, sun.westGlow * (deck ? .15 : 1));
      gl.uniform1f(uniforms.night, sun.night);
      gl.uniform1f(uniforms.dusk, sun.twilight);
      gl.uniform1f(uniforms.exposure, 1 - sun.deepNight * (.77 - .23 * sun.moonlight * direct));
      const cover = root.dataset.ridgeSnow;
      snowpack = cover === 'patchy' ? 1 : cover === 'covered' ? 2 : 0;
      if (snowpack && !snowLoad) {
        snowLoad = upload(4, 'snow', 'edinboro-snow.webp').then(() => {
          snowReady = true;
          refresh();
        }).catch(() => {});
      }
      gl.uniform1i(uniforms.snowpack, snowpack);
      refresh();
    },
  };
})();
