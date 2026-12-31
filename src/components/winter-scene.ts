import * as T from "three";
export function winter(canvas: HTMLCanvasElement, globe: boolean) {
  const renderer = new T.WebGLRenderer({
    canvas,
    alpha: true,
    antialias: true,
  });
  renderer.setPixelRatio(Math.min(devicePixelRatio, 1.5));
  const scene = new T.Scene(),
    cam = new T.PerspectiveCamera(38, 1, 0.1, 30),
    model = new T.Group();
  cam.position.set(0, 0.24, 6.8);
  cam.lookAt(0, 0, 0);
  scene.add(model, new T.HemisphereLight(0xfff8eb, 0x739bc4, 2));
  const moon = new T.DirectionalLight(0xffedbc, 3);
  moon.position.set(3, 5, 4);
  scene.add(moon);
  function mesh(
    geometry: T.BufferGeometry,
    color: number,
    x: number,
    y: number,
    z: number,
  ) {
    const m = new T.Mesh(
      geometry,
      new T.MeshStandardMaterial({ color, roughness: 0.48 }),
    );
    m.position.set(x, y, z);
    model.add(m);
    return m;
  }
  mesh(new T.CylinderGeometry(1.46, 1.6, 0.32, 48), 0x8d4936, 0, -1.73, 0);
  mesh(new T.CylinderGeometry(1.48, 1.49, 0.07, 48), 0xe8b958, 0, -1.56, 0);
  const ground = mesh(
    new T.SphereGeometry(1.48, 40, 24),
    0xf3f8ff,
    0,
    -1.49,
    0,
  );
  ground.scale.y = 0.15;
  for (let i = 0; i < 4; i++)
    mesh(
      new T.ConeGeometry(1.1 - i * 0.2, 1.19, 20),
      [0x07504a, 0x116355, 0x137664, 0x228670][i],
      0,
      -0.71 + i * 0.52,
      0,
    );
  const lights = Array.from({ length: 48 }, (_, i) => {
    const a = i * 2.3999,
      h = i / 48,
      r = 1.06 - 0.79 * h;
    const m = mesh(
      new T.SphereGeometry(0.065, 10, 8),
      i % 3 === 0 ? 0xd03338 : 0xffca54,
      r * Math.cos(a),
      -1.25 + h * 2.42,
      r * Math.sin(a),
    );
    return m;
  });
  const shape = new T.Shape();
  for (let i = 0; i < 10; i++) {
    const r = i % 2 ? 0.12 : 0.27,
      a = (i * Math.PI) / 5;
    const x = Math.sin(a) * r,
      y = Math.cos(a) * r;
    if (i) shape.lineTo(x, y);
    else shape.moveTo(x, y);
  }
  shape.closePath();
  const star = mesh(
    new T.ExtrudeGeometry(shape, {
      depth: 0.05,
      bevelThickness: 0.02,
      bevelSize: 0.02,
      bevelSegments: 1,
    }),
    0xffc342,
    0,
    1.58,
    0,
  );
  if (globe) {
    const shell = new T.Mesh(
      new T.SphereGeometry(2.04, 48, 32),
      new T.ShaderMaterial({
        transparent: true,
        depthWrite: false,
        vertexShader:
          "varying vec3 n;void main(){n=normalMatrix*normal;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}",
        fragmentShader:
          "varying vec3 n; void main(){vec3 v=normalize(n);float rim=pow(1.-abs(v.z),2.);float glint=pow(max(dot(v,normalize(vec3(-.52,.62,.52))),0.),85.);gl_FragColor=vec4(.78,.94,1.,.04+.87*rim+.62*glint);}",
      }),
    );
    model.add(shell);
  }
  const geo = new T.BufferGeometry(),
    snow = new Float32Array(420 * 3);
  for (let i = 0; i < snow.length; i += 3) {
    const r = Math.sqrt(Math.random()) * (globe ? 1.8 : 2.1),
      a = Math.random() * 6.283;
    snow[i] = Math.cos(a) * r;
    snow[i + 2] = Math.sin(a) * r;
    snow[i + 1] = (Math.random() * 2 - 1) * Math.sqrt(Math.max(0, 4 - r * r));
  }
  geo.setAttribute("position", new T.BufferAttribute(snow, 3));
  const flakes = new T.Points(
    geo,
    new T.PointsMaterial({
      color: 0xffffff,
      size: 0.027,
      transparent: true,
      opacity: 0.85,
    }),
  );
  model.add(flakes);
  let target = 0,
    last = 0,
    frame = 0,
    active = false;
  function draw(time: number) {
    frame = requestAnimationFrame(draw);
    if (time - last < 32) return;
    const dt = Math.min(0.06, (time - last) / 1000);
    last = time;
    model.rotation.y +=
      (target + Math.sin(time * 0.0006) * 0.27 - model.rotation.y) * 0.09;
    const step = globe ? 3 : Number(canvas.dataset.step);
    lights.forEach((m, i) => {
      m.material.emissive.setHex(i < step * 16 ? 0xff8917 : 0);
      m.material.emissiveIntensity = 1.3 + Math.sin(i + time * 0.003);
    });
    star.material.emissive.setHex(step === 3 ? 0xffb938 : 0x492800);
    star.rotation.y = Math.sin(time * 0.001) * 0.45;
    for (let i = 0; i < snow.length; i += 3) {
      snow[i + 1] -= dt * (0.26 + (i % 5) * 0.08);
      const ceiling = globe
        ? Math.sqrt(Math.max(0, 4 - snow[i] ** 2 - snow[i + 2] ** 2))
        : 1.96;
      if (snow[i + 1] < Math.max(-1.5, -ceiling)) snow[i + 1] = ceiling;
    }
    geo.attributes.position.needsUpdate = true;
    renderer.render(scene, cam);
    canvas.style.opacity = "1";
  }
  const size = new ResizeObserver(() => {
    const w = canvas.clientWidth,
      h = canvas.clientHeight;
    if (!w || !h) return;
    cam.aspect = w / h;
    cam.position.z = 6.8 / Math.min(1, cam.aspect);
    cam.updateProjectionMatrix();
    renderer.setSize(w, h, false);
  });
  size.observe(canvas);
  const visible = new IntersectionObserver(([e]) => {
    if (e.isIntersecting === active) return;
    active = e.isIntersecting;
    if (active) frame = requestAnimationFrame(draw);
    else cancelAnimationFrame(frame);
  });
  visible.observe(canvas);
  canvas.onpointermove = (e) => {
    target = (e.offsetX / canvas.clientWidth - 0.5) * 2.6;
  };
  canvas.onpointerleave = () => {
    target = 0;
  };
  const lost = () => {
    canvas.style.opacity = "0";
    cancelAnimationFrame(frame);
  };
  canvas.addEventListener("webglcontextlost", lost);
  return () => {
    canvas.removeEventListener("webglcontextlost", lost);
    visible.disconnect();
    size.disconnect();
    cancelAnimationFrame(frame);
    canvas.onpointermove = canvas.onpointerleave = null;
    model.children.forEach((m) => {
      if (m instanceof T.Mesh || m instanceof T.Points) {
        m.geometry.dispose();
        m.material.dispose();
      }
    });
    renderer.dispose();
  };
}
