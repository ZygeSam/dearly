"use client";
import { useEffect, useRef } from "react";
export function AdminAurora() {
  const canvas = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    const el = canvas.current;
    if (!el) return;
    const pref = matchMedia("(prefers-reduced-motion: reduce)");
    if (pref.matches || !window.WebGL2RenderingContext) return;
    let ended = false,
      dispose = () => {};
    void import("three")
      .then((T) => {
        if (ended || !el.isConnected) return;
        const renderer = new T.WebGLRenderer({
          canvas: el,
          alpha: true,
          antialias: true,
          powerPreference: "low-power",
        });
        renderer.setPixelRatio(Math.min(devicePixelRatio, 1.5));
        const scene = new T.Scene(),
          cam = new T.OrthographicCamera(-2, 2, 1, -1, 0.1, 20);
        cam.position.z = 6;
        const line = new T.BufferGeometry();
        const pos = new Float32Array(38 * 100 * 3);
        for (let row = 0; row < 38; row++)
          for (let i = 0; i < 100; i++) {
            const idx = (row * 100 + i) * 3,
              x = (i / 99) * 5 - 2.5,
              t = row / 37;
            pos[idx] = x;
            pos[idx + 1] =
              0.46 * Math.sin(x * 2.6 + t * 2) +
              0.28 * Math.cos(x * 1.6 - t * 5);
            pos[idx + 2] = t - 0.5;
          }
        line.setAttribute("position", new T.BufferAttribute(pos, 3));
        const mat = new T.PointsMaterial({
          color: 0x9bf6df,
          size: 1.6,
          transparent: true,
          opacity: 0.65,
        });
        const ribbons = new T.Points(line, mat);
        scene.add(ribbons);
        let frame = 0,
          last = 0,
          visible = false;
        function draw(time: number) {
          if (ended || !visible || pref.matches) return;
          if (time - last > 40) {
            last = time;
            ribbons.rotation.x = 0.44 * Math.sin(time * 0.0005);
            ribbons.rotation.z = 0.12 * Math.cos(time * 0.0004);
            renderer.render(scene, cam);
          }
          frame = requestAnimationFrame(draw);
        }
        const resize = new ResizeObserver(() =>
          renderer.setSize(el.clientWidth, el.clientHeight, false),
        );
        resize.observe(el);
        const update = () => {
          cancelAnimationFrame(frame);
          draw(performance.now());
        };
        const observer = new IntersectionObserver(([entry]) => {
          visible = entry.isIntersecting;
          update();
        });
        observer.observe(el);
        pref.addEventListener("change", update);
        dispose = () => {
          pref.removeEventListener("change", update);
          observer.disconnect();
          resize.disconnect();
          cancelAnimationFrame(frame);
          line.dispose();
          mat.dispose();
          renderer.dispose();
        };
      })
      .catch(() => {
        el.hidden = true;
      });
    return () => {
      ended = true;
      dispose();
    };
  }, []);
  return <canvas aria-hidden ref={canvas} />;
}
