// SPDX-FileCopyrightText: 2026 Pace Wisdom Solutions Pvt. Ltd.
// SPDX-License-Identifier: Apache-2.0

import { useEffect, useRef, useState } from "react";
import styles from "./LoginArtwork.module.css";

const VERTEX_SHADER = `
attribute vec2 a_position;
varying vec2 v_uv;

void main() {
  v_uv = a_position * 0.5 + 0.5;
  gl_Position = vec4(a_position, 0.0, 1.0);
}
`;

const FRAGMENT_SHADER = `
#ifdef GL_FRAGMENT_PRECISION_HIGH
precision highp float;
#else
precision mediump float;
#endif

varying vec2 v_uv;
uniform float u_phase;
uniform vec2 u_cssSize;
uniform float u_pixelRatio;

const float TAU = 6.28318530718;
const float PITCH = 8.5;
const float ROW = .866025404;
const vec3 INK = vec3(3., 9., 24.) / 255.;
const vec3 NAVY = vec3(0., 37., 90.) / 255.;
const vec3 COBALT = vec3(0., 105., 200.) / 255.;
const vec3 CYAN = vec3(80., 192., 232.) / 255.;
const vec3 ICE = vec3(212., 250., 255.) / 255.;

float band(float distance, float width) {
  float z = distance / width;
  return exp(-z * z);
}

// The hexagonal lattice stays fixed in CSS-pixel space. Only the
// color and radius of each circular dot change as the light flows.
vec2 dotCenter(vec2 grid, float row) {
  float shift = .5 * mod(row, 2.0);
  return vec2(floor(grid.x - shift + .5) + shift, row * ROW);
}

vec2 nearestDot(vec2 grid) {
  float row = floor(grid.y / ROW + .5);
  vec2 center = dotCenter(grid, row);
  vec2 above = dotCenter(grid, row - 1.0);
  vec2 below = dotCenter(grid, row + 1.0);
  if (distance(grid, above) < distance(grid, center)) center = above;
  if (distance(grid, below) < distance(grid, center)) center = below;
  return center;
}

float lightField(vec2 p) {
  float phase = u_phase;
  float aspect = u_cssSize.x / u_cssSize.y;
  float bend = TAU * (p.y - .075) / .64
    + .28 * sin(phase) + .16 * sin(phase + p.y * 8.0);
  float center = .53 + .43 * cos(bend) + .045 * cos(phase + p.y * 5.0);
  float slope = 4.22 * sin(bend) * aspect;
  float d = (p.x - center) / sqrt(1.0 + slope * slope);

  // A broad S-shaped light ribbon sweeps through a quieter secondary wave.
  float ribbon = band(d, .135 + .045 * sin(.5 * TAU * p.y)
    + .018 * cos(phase + p.y * 6.0));
  float aura = band(d, .33);
  float lowerCenter = .865 - .065 * p.x + .032 * sin(phase + p.x * 4.3);
  float lower = band(p.y - lowerCenter, .135) * .86;
  float crest = .78 + .13 * sin(.5 * TAU * p.y)
    + .06 * sin(p.x * 5.1 + p.y * 7.0 + phase);
  float wave = max(ribbon * crest + aura * .08, lower) + .19 * aura * (1.0 - ribbon);
  wave += band(d - .25 * cos(p.y * 7.0 + phase), .25) * .10 * (1.0 - ribbon);
  float fade = smoothstep(.01, .16, p.y) * (1.0 - smoothstep(.82, 1.0, p.y));
  return clamp((.09 + wave * .94) * fade, 0.0, 1.0);
}

void main() {
  vec2 p = vec2(v_uv.x, 1.0 - v_uv.y);
  vec2 grid = p * u_cssSize / PITCH;
  vec2 center = nearestDot(grid);
  vec2 samplePoint = center * PITCH / u_cssSize;
  float light = lightField(samplePoint);

  // Radius remains uniform within each cell, forming a true halftone.
  float radius = mix(.055, .49, pow(light, .83));
  float aa = .6 / (u_pixelRatio * PITCH);
  float coverage = 1.0 - smoothstep(radius - aa, radius + aa, distance(grid, center));
  vec3 dotColor = mix(NAVY, COBALT, smoothstep(.08, .38, light));
  dotColor = mix(dotColor, CYAN, smoothstep(.36, .78, light));
  dotColor = mix(dotColor, ICE, smoothstep(.78, 1.0, light) * .52);
  float opacity = smoothstep(.008, .24, light);
  vec3 background = mix(INK, NAVY, light * .12);
  gl_FragColor = vec4(mix(background, dotColor, coverage * opacity), 1.0);
}
`;

type Scene = {
  gl: WebGLRenderingContext;
  program: WebGLProgram;
  buffer: WebGLBuffer;
  phase: WebGLUniformLocation;
  cssSize: WebGLUniformLocation;
  pixelRatio: WebGLUniformLocation;
};

function compileShader(gl: WebGLRenderingContext, type: number, source: string) {
  const shader = gl.createShader(type);
  if (!shader) return null;

  gl.shaderSource(shader, source);
  gl.compileShader(shader);
  if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS)) {
    gl.deleteShader(shader);
    return null;
  }

  return shader;
}

function createScene(canvas: HTMLCanvasElement): Scene | null {
  let gl: WebGLRenderingContext | null;
  try {
    gl = canvas.getContext("webgl", {
      alpha: false,
      antialias: false,
      depth: false,
      stencil: false,
      powerPreference: "low-power",
    });
  } catch {
    return null;
  }
  if (!gl) return null;

  const vertex = compileShader(gl, gl.VERTEX_SHADER, VERTEX_SHADER);
  const fragment = compileShader(gl, gl.FRAGMENT_SHADER, FRAGMENT_SHADER);
  const program = gl.createProgram();
  if (!vertex || !fragment || !program) {
    if (vertex) gl.deleteShader(vertex);
    if (fragment) gl.deleteShader(fragment);
    if (program) gl.deleteProgram(program);
    return null;
  }

  gl.attachShader(program, vertex);
  gl.attachShader(program, fragment);
  gl.linkProgram(program);
  gl.deleteShader(vertex);
  gl.deleteShader(fragment);
  if (!gl.getProgramParameter(program, gl.LINK_STATUS)) {
    gl.deleteProgram(program);
    return null;
  }

  const buffer = gl.createBuffer();
  const position = gl.getAttribLocation(program, "a_position");
  const phase = gl.getUniformLocation(program, "u_phase");
  const cssSize = gl.getUniformLocation(program, "u_cssSize");
  const pixelRatio = gl.getUniformLocation(program, "u_pixelRatio");
  if (!buffer || position < 0 || phase === null || cssSize === null || pixelRatio === null) {
    if (buffer) gl.deleteBuffer(buffer);
    gl.deleteProgram(program);
    return null;
  }

  gl.useProgram(program);
  gl.bindBuffer(gl.ARRAY_BUFFER, buffer);
  // One triangle covers the whole canvas.
  gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
  gl.enableVertexAttribArray(position);
  gl.vertexAttribPointer(position, 2, gl.FLOAT, false, 0, 0);

  return { gl, program, buffer, phase, cssSize, pixelRatio };
}

const CYCLE_MS = 10_000;
const FRAME_INTERVAL = 1000 / 30;
const MAX_DPR = 1.5;
const MAX_PIXELS = 1_200_000;
type MotionState = "unavailable" | "playing" | "paused";

export default function LoginArtwork() {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const pausedRef = useRef(false);
  const syncRef = useRef<(() => void) | null>(null);
  const [motion, setMotion] = useState<MotionState>("unavailable");

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas || typeof window.matchMedia !== "function" ||
        typeof IntersectionObserver !== "function" || typeof ResizeObserver !== "function") {
      return;
    }

    const desktop = window.matchMedia("(min-width: 900px)");
    const reducedMotion = window.matchMedia("(prefers-reduced-motion: reduce)");
    if (typeof desktop.addEventListener !== "function" ||
        typeof reducedMotion.addEventListener !== "function") return;

    let scene: Scene | null = null;
    let visible = false;
    let failed = false;
    let contextLost = false;
    let hasFrame = false;
    let width = 0;
    let height = 0;
    let elapsed = 0;
    let lastDraw: number | null = null;
    let frame: number | null = null;

    const supported = () => desktop.matches && !reducedMotion.matches && !failed && !contextLost;
    const canRender = () => supported() && !pausedRef.current && visible &&
      !document.hidden && width > 0 && height > 0;

    const stop = () => {
      if (frame !== null) window.cancelAnimationFrame(frame);
      frame = null;
      lastDraw = null;
    };

    const showFrame = () => {
      if (hasFrame) canvas.dataset.ready = "true";
    };

    const hideFrame = () => {
      delete canvas.dataset.ready;
    };

    const draw = (now: number) => {
      frame = null;
      if (!canRender()) {
        stop();
        return;
      }

      if (lastDraw !== null && now - lastDraw < FRAME_INTERVAL - 1) {
        frame = window.requestAnimationFrame(draw);
        return;
      }

      if (!scene) scene = createScene(canvas);
      if (!scene) {
        failed = true;
        hideFrame();
        setMotion("unavailable");
        return;
      }

      const { gl, phase, cssSize, pixelRatio } = scene;
      const dpr = Math.min(window.devicePixelRatio || 1, MAX_DPR, Math.sqrt(MAX_PIXELS / (width * height)));
      const pixelWidth = Math.max(1, Math.floor(width * dpr));
      const pixelHeight = Math.max(1, Math.floor(height * dpr));
      if (canvas.width !== pixelWidth) canvas.width = pixelWidth;
      if (canvas.height !== pixelHeight) canvas.height = pixelHeight;

      // Keep animation time local to visible frames, with no jump after suspension.
      if (lastDraw !== null) elapsed = (elapsed + Math.min(now - lastDraw, 100)) % CYCLE_MS;
      lastDraw = now;

      gl.viewport(0, 0, pixelWidth, pixelHeight);
      gl.uniform1f(phase, elapsed / CYCLE_MS * Math.PI * 2);
      gl.uniform2f(cssSize, width, height);
      gl.uniform1f(pixelRatio, Math.min(pixelWidth / width, pixelHeight / height));
      gl.drawArrays(gl.TRIANGLES, 0, 3);

      if (!hasFrame) {
        hasFrame = true;
        showFrame();
        setMotion("playing");
      }
      frame = window.requestAnimationFrame(draw);
    };

    const sync = () => {
      if (!supported()) {
        stop();
        hideFrame();
        setMotion("unavailable");
        return;
      }

      showFrame();
      if (pausedRef.current) {
        stop();
        setMotion("paused");
      } else {
        if (hasFrame) setMotion("playing");
        if (!canRender()) stop();
        else if (frame === null) frame = window.requestAnimationFrame(draw);
      }
    };

    const resize = () => {
      const rect = canvas.getBoundingClientRect();
      width = rect.width;
      height = rect.height;
      sync();
    };

    const onContextLost = (event: Event) => {
      event.preventDefault();
      contextLost = true;
      scene = null;
      hasFrame = false;
      sync();
    };

    const onContextRestored = () => {
      contextLost = false;
      failed = false;
      sync();
    };

    // Do not allocate a GL context until the art is visible and permitted to move.
    const intersection = new IntersectionObserver(([entry]) => {
      visible = entry?.isIntersecting ?? false;
      sync();
    });
    const size = new ResizeObserver(resize);
    intersection.observe(canvas);
    size.observe(canvas);
    canvas.addEventListener("webglcontextlost", onContextLost);
    canvas.addEventListener("webglcontextrestored", onContextRestored);
    document.addEventListener("visibilitychange", sync);
    desktop.addEventListener("change", sync);
    reducedMotion.addEventListener("change", sync);
    window.addEventListener("resize", resize);
    syncRef.current = sync;

    return () => {
      stop();
      syncRef.current = null;
      hideFrame();
      intersection.disconnect();
      size.disconnect();
      canvas.removeEventListener("webglcontextlost", onContextLost);
      canvas.removeEventListener("webglcontextrestored", onContextRestored);
      document.removeEventListener("visibilitychange", sync);
      desktop.removeEventListener("change", sync);
      reducedMotion.removeEventListener("change", sync);
      window.removeEventListener("resize", resize);
      if (scene) {
        scene.gl.deleteBuffer(scene.buffer);
        scene.gl.deleteProgram(scene.program);
      }
    };
  }, []);

  const toggleMotion = () => {
    pausedRef.current = !pausedRef.current;
    syncRef.current?.();
  };

  return (
    <div className={styles.artwork}>
      <canvas ref={canvasRef} className={styles.canvas} aria-hidden="true" />
      {motion !== "unavailable" && (
        <button type="button" className={styles.motionButton} onClick={toggleMotion}>
          {motion === "playing" ? "Pause motion" : "Play motion"}
        </button>
      )}
    </div>
  );
}
