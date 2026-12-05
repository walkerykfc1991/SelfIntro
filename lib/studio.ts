import { prefersFinePointer, prefersReducedMotion } from "@/lib/env";
import { mat4LookAt, mat4Mul, mat4Perspective } from "@/lib/mat4";
import { CUBE_FRAG, CUBE_VERT, FIELD_FRAG, FULLSCREEN_VERT, LEGACY_FRAG, LEGACY_VERT } from "@/lib/studio-shaders";
import {
  CUBE_MAX_H,
  CUBE_MIN_H,
  createLattice,
  createUnitCube,
  projectToGround,
  stepLattice,
  wavePose,
  type Mesh,
  type WaveLattice,
  type WavePose,
} from "@/lib/wave-cubes";

type Spring = { x: number; v: number };

const TRI = new Float32Array([-1, -1, 3, -1, -1, 3]);

function stepSpring(spring: Spring, target: number, dt: number, frozen: boolean) {
  if (frozen) {
    spring.x = target;
    spring.v = 0;
    return;
  }
  const stiffness = 54;
  const damping = 12.5;
  spring.v += (target - spring.x) * stiffness * dt;
  spring.v *= Math.exp(-damping * dt);
  spring.x += spring.v * dt;
}

function compile(gl: WebGLRenderingContext, type: number, source: string): WebGLShader | null {
  const shader = gl.createShader(type);
  if (!shader) return null;
  gl.shaderSource(shader, source);
  gl.compileShader(shader);
  if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS)) {
    console.warn(gl.getShaderInfoLog(shader));
    gl.deleteShader(shader);
    return null;
  }
  return shader;
}

function link(gl: WebGLRenderingContext, vertSrc: string, fragSrc: string): WebGLProgram | null {
  const vertex = compile(gl, gl.VERTEX_SHADER, vertSrc);
  const fragment = compile(gl, gl.FRAGMENT_SHADER, fragSrc);
  if (!vertex || !fragment) {
    if (vertex) gl.deleteShader(vertex);
    if (fragment) gl.deleteShader(fragment);
    return null;
  }
  const program = gl.createProgram();
  if (!program) return null;
  gl.attachShader(program, vertex);
  gl.attachShader(program, fragment);
  gl.linkProgram(program);
  gl.deleteShader(vertex);
  gl.deleteShader(fragment);
  if (!gl.getProgramParameter(program, gl.LINK_STATUS)) {
    console.warn(gl.getProgramInfoLog(program));
    gl.deleteProgram(program);
    return null;
  }
  return program;
}

function isSoftware(gl: WebGLRenderingContext): boolean {
  const info = gl.getExtension("WEBGL_debug_renderer_info");
  const renderer = info ? String(gl.getParameter(info.UNMASKED_RENDERER_WEBGL) || "") : "";
  return /swiftshader|llvmpipe|softpipe|software/i.test(renderer);
}

function saveDataOn(): boolean {
  return "connection" in navigator && Boolean((navigator as Navigator & { connection?: { saveData?: boolean } }).connection?.saveData);
}

function mountLegacyField(canvas: HTMLCanvasElement): () => void {
  const gl = canvas.getContext("webgl", {
    alpha: false,
    antialias: false,
    depth: false,
    stencil: false,
    powerPreference: prefersFinePointer() ? "high-performance" : "low-power",
  });
  if (!gl) return () => {};
  const program = link(gl, LEGACY_VERT, LEGACY_FRAG);
  if (!program) return () => {};
  const buffer = gl.createBuffer();
  gl.bindBuffer(gl.ARRAY_BUFFER, buffer);
  gl.bufferData(gl.ARRAY_BUFFER, TRI, gl.STATIC_DRAW);
  const location = gl.getAttribLocation(program, "aPos");
  gl.enableVertexAttribArray(location);
  gl.vertexAttribPointer(location, 2, gl.FLOAT, false, 0, 0);
  gl.useProgram(program);
  const uResolution = gl.getUniformLocation(program, "uResolution");
  const uTime = gl.getUniformLocation(program, "uTime");
  const uPointer = gl.getUniformLocation(program, "uPointer");
  const uScroll = gl.getUniformLocation(program, "uScroll");
  const uAmp = gl.getUniformLocation(program, "uAmp");
  return runLoop(canvas, {
    still: prefersReducedMotion() || saveDataOn() || isSoftware(gl),
    coarse: !prefersFinePointer(),
    resize: (width, height) => gl.viewport(0, 0, width, height),
    draw: (state) => {
      gl.uniform2f(uResolution, state.width, state.height);
      gl.uniform1f(uTime, state.time);
      gl.uniform2f(uPointer, state.pointerX * state.dpr, state.pointerY * state.dpr);
      gl.uniform1f(uScroll, state.scroll);
      gl.uniform1f(uAmp, state.frozen ? 0 : 1);
      gl.drawArrays(gl.TRIANGLES, 0, 3);
    },
    dispose: () => {
      gl.deleteProgram(program);
      gl.deleteBuffer(buffer);
    },
  });
}

type LoopState = {
  width: number;
  height: number;
  dpr: number;
  time: number;
  pointerX: number;
  pointerY: number;
  scroll: number;
  frozen: boolean;
  px: number;
  py: number;
  dt: number;
};

function runLoop(
  canvas: HTMLCanvasElement,
  hooks: {
    still: boolean;
    coarse: boolean;
    resize: (width: number, height: number, dpr: number) => void;
    draw: (state: LoopState) => void;
    dispose: () => void;
  },
): () => void {
  let width = 0;
  let height = 0;
  let dpr = 1;
  let frame = 0;
  let redraw = 0;
  let running = true;
  let slowFrames = 0;
  let seenFrames = 0;
  let frozen = hooks.still;
  let last = performance.now();
  const pointer = { x: window.innerWidth * 0.5, y: window.innerHeight * 0.5 };
  const target = { ...pointer };
  const springX: Spring = { x: 0, v: 0 };
  const springY: Spring = { x: 0, v: 0 };

  const draw = (now: number, dt: number) => {
    const nx = (target.x / Math.max(window.innerWidth, 1) - 0.5) * 2;
    const ny = (target.y / Math.max(window.innerHeight, 1) - 0.5) * 2;
    stepSpring(springX, Math.max(-1, Math.min(1, nx)), dt, frozen);
    stepSpring(springY, Math.max(-1, Math.min(1, ny)), dt, frozen);
    pointer.x += (target.x - pointer.x) * (frozen ? 1 : 0.18);
    pointer.y += (target.y - pointer.y) * (frozen ? 1 : 0.18);
    hooks.draw({
      width,
      height,
      dpr,
      time: frozen ? 12.5 : now * 0.001,
      pointerX: pointer.x,
      pointerY: pointer.y,
      scroll: window.scrollY / Math.max(window.innerHeight, 1),
      frozen,
      px: springX.x,
      py: springY.x,
      dt,
    });
  };

  const resize = () => {
    dpr = Math.min(window.devicePixelRatio || 1, hooks.coarse ? 1 : 1.5);
    width = Math.max(1, Math.floor(window.innerWidth * dpr));
    height = Math.max(1, Math.floor(window.innerHeight * dpr));
    canvas.width = width;
    canvas.height = height;
    hooks.resize(width, height, dpr);
    if (!running) return;
    draw(performance.now(), 0.016);
    canvas.classList.add("is-ready");
  };

  const tick = (now: number) => {
    if (!running) return;
    if (document.visibilityState === "hidden") {
      last = now;
      frame = window.requestAnimationFrame(tick);
      return;
    }
    const elapsed = now - last;
    const minFrame = hooks.coarse ? 34 : 16;
    if (elapsed >= minFrame) {
      seenFrames += 1;
      if (!frozen && seenFrames > 8 && elapsed > 48) slowFrames += 1;
      else slowFrames = Math.max(0, slowFrames - 1);
      if (slowFrames > 20) frozen = true;
      last = now;
      draw(now, Math.min(0.05, elapsed / 1000));
      canvas.classList.add("is-ready");
      if (frozen) return;
    }
    frame = window.requestAnimationFrame(tick);
  };

  const requestStill = () => {
    if (!frozen || !running || redraw) return;
    redraw = window.requestAnimationFrame((now) => {
      redraw = 0;
      if (!running) return;
      draw(now, 0.016);
      canvas.classList.add("is-ready");
    });
  };

  const onPointer = (event: PointerEvent) => {
    target.x = event.clientX;
    target.y = event.clientY;
    if (frozen) requestStill();
  };
  const onScroll = () => {
    if (frozen) requestStill();
  };
  const onVisibility = () => {
    if (!frozen && document.visibilityState === "visible" && running) {
      last = performance.now();
      frame = window.requestAnimationFrame(tick);
    }
  };

  resize();
  draw(performance.now(), 0.016);
  canvas.classList.add("is-ready");
  window.addEventListener("pointermove", onPointer, { passive: true });
  window.addEventListener("scroll", onScroll, { passive: true });
  window.addEventListener("resize", resize);
  document.addEventListener("visibilitychange", onVisibility);
  if (!frozen) frame = window.requestAnimationFrame(tick);

  const onLost = (event: Event) => {
    event.preventDefault();
    running = false;
    window.cancelAnimationFrame(frame);
    window.cancelAnimationFrame(redraw);
  };
  canvas.addEventListener("webglcontextlost", onLost);

  return () => {
    running = false;
    window.cancelAnimationFrame(frame);
    window.cancelAnimationFrame(redraw);
    window.removeEventListener("pointermove", onPointer);
    window.removeEventListener("scroll", onScroll);
    window.removeEventListener("resize", resize);
    document.removeEventListener("visibilitychange", onVisibility);
    canvas.removeEventListener("webglcontextlost", onLost);
    hooks.dispose();
  };
}

type CubeGpu = {
  vao: WebGLVertexArrayObject;
  instanceBuffer: WebGLBuffer;
  indexCount: number;
  indexType: number;
  instances: number;
  buffers: WebGLBuffer[];
};

function uploadCubeGpu(gl: WebGL2RenderingContext, mesh: Mesh, lattice: WaveLattice): CubeGpu | null {
  const vao = gl.createVertexArray();
  const position = gl.createBuffer();
  const normal = gl.createBuffer();
  const index = gl.createBuffer();
  const instance = gl.createBuffer();
  if (!vao || !position || !normal || !index || !instance) return null;

  gl.bindVertexArray(vao);
  gl.bindBuffer(gl.ARRAY_BUFFER, position);
  gl.bufferData(gl.ARRAY_BUFFER, mesh.positions, gl.STATIC_DRAW);
  gl.enableVertexAttribArray(0);
  gl.vertexAttribPointer(0, 3, gl.FLOAT, false, 0, 0);

  gl.bindBuffer(gl.ARRAY_BUFFER, normal);
  gl.bufferData(gl.ARRAY_BUFFER, mesh.normals, gl.STATIC_DRAW);
  gl.enableVertexAttribArray(1);
  gl.vertexAttribPointer(1, 3, gl.FLOAT, false, 0, 0);

  gl.bindBuffer(gl.ARRAY_BUFFER, instance);
  gl.bufferData(gl.ARRAY_BUFFER, lattice.instances, gl.DYNAMIC_DRAW);
  gl.enableVertexAttribArray(2);
  gl.vertexAttribPointer(2, 4, gl.FLOAT, false, 0, 0);
  gl.vertexAttribDivisor(2, 1);

  gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, index);
  gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, mesh.indices, gl.STATIC_DRAW);
  gl.bindVertexArray(null);

  return {
    vao,
    instanceBuffer: instance,
    indexCount: mesh.indices.length,
    indexType: mesh.indexType === "u32" ? gl.UNSIGNED_INT : gl.UNSIGNED_SHORT,
    instances: lattice.count,
    buffers: [position, normal, index, instance],
  };
}

function releaseCubeGpu(gl: WebGL2RenderingContext, gpu: CubeGpu) {
  gl.deleteVertexArray(gpu.vao);
  for (const buffer of gpu.buffers) gl.deleteBuffer(buffer);
}

export function mountStudio(canvas: HTMLCanvasElement): () => void {
  const coarse = !prefersFinePointer();
  const gl = canvas.getContext("webgl2", {
    alpha: false,
    antialias: false,
    depth: true,
    stencil: false,
    powerPreference: coarse ? "low-power" : "high-performance",
  });
  if (!gl) return mountLegacyField(canvas);

  const cubeProgram = link(gl, CUBE_VERT, CUBE_FRAG);
  const field = link(gl, FULLSCREEN_VERT, FIELD_FRAG);
  if (!cubeProgram && !field) return () => {};

  const fullscreenVao = gl.createVertexArray();
  const fullscreenBuffer = gl.createBuffer();
  if (fullscreenVao && fullscreenBuffer) {
    gl.bindVertexArray(fullscreenVao);
    gl.bindBuffer(gl.ARRAY_BUFFER, fullscreenBuffer);
    gl.bufferData(gl.ARRAY_BUFFER, TRI, gl.STATIC_DRAW);
    gl.enableVertexAttribArray(0);
    gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);
    gl.bindVertexArray(null);
  }

  const software = isSoftware(gl);

  const fieldLoc = field
    ? {
        resolution: gl.getUniformLocation(field, "uResolution"),
        time: gl.getUniformLocation(field, "uTime"),
        pointer: gl.getUniformLocation(field, "uPointer"),
        scroll: gl.getUniformLocation(field, "uScroll"),
        amp: gl.getUniformLocation(field, "uAmp"),
        focus: gl.getUniformLocation(field, "uFocus"),
        focusAmt: gl.getUniformLocation(field, "uFocusAmt"),
      }
    : null;
  const cubeGeometry = cubeProgram ? createUnitCube() : null;
  let pose: WavePose | null = null;
  let lattice: WaveLattice | null = null;
  let cubeGpu: CubeGpu | null = null;
  const cubeLoc = cubeProgram
    ? {
        viewProj: gl.getUniformLocation(cubeProgram, "uViewProj"),
        size: gl.getUniformLocation(cubeProgram, "uSize"),
        minH: gl.getUniformLocation(cubeProgram, "uMinH"),
        maxH: gl.getUniformLocation(cubeProgram, "uMaxH"),
        resolution: gl.getUniformLocation(cubeProgram, "uResolution"),
        camera: gl.getUniformLocation(cubeProgram, "uCamera"),
        focus: gl.getUniformLocation(cubeProgram, "uFocus"),
        focusAmt: gl.getUniformLocation(cubeProgram, "uFocusAmt"),
      }
    : null;

  const rebuildCubes = (aspect: number) => {
    if (cubeGpu) {
      releaseCubeGpu(gl, cubeGpu);
      cubeGpu = null;
    }
    if (!cubeProgram || !cubeGeometry || !cubeLoc) return;
    pose = wavePose(aspect);
    lattice = createLattice(pose, coarse || software);
    cubeGpu = uploadCubeGpu(gl, cubeGeometry, lattice);
  };

  const drawWave = (state: LoopState): boolean => {
    if (!cubeProgram || !cubeLoc || !cubeGpu || !lattice || !pose) return false;
    const aspect = state.width / Math.max(state.height, 1);
    const ndcX = (state.pointerX / Math.max(window.innerWidth, 1) - 0.5) * 2;
    const ndcY = (0.5 - state.pointerY / Math.max(window.innerHeight, 1)) * 2;
    const hit = projectToGround(pose, aspect, ndcX, ndcY);
    const originX = window.innerWidth * 0.5;
    const originY = window.innerHeight * 0.5;
    const moved = Math.hypot(state.pointerX - originX, state.pointerY - originY) > 12;
    stepLattice(lattice, {
      time: state.time,
      scroll: state.scroll,
      dt: state.dt,
      frozen: state.frozen,
      disturb: !moved || !hit ? 0 : 1,
      pointerX: hit ? hit[0] : 0,
      pointerZ: hit ? hit[2] : 0,
    });
    gl.bindBuffer(gl.ARRAY_BUFFER, cubeGpu.instanceBuffer);
    gl.bufferSubData(gl.ARRAY_BUFFER, 0, lattice.instances);

    const viewProj = mat4Mul(mat4Perspective(pose.fov, aspect, 0.12, 96), mat4LookAt(pose.eye, pose.look, [0, 1, 0]));
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    gl.viewport(0, 0, state.width, state.height);
    gl.clearColor(0.0353, 0.0392, 0.0314, 1);
    gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
    gl.enable(gl.DEPTH_TEST);
    gl.depthMask(true);
    gl.depthFunc(gl.LEQUAL);
    gl.enable(gl.CULL_FACE);
    gl.cullFace(gl.BACK);
    gl.frontFace(gl.CCW);
    gl.disable(gl.BLEND);
    gl.useProgram(cubeProgram);
    gl.uniformMatrix4fv(cubeLoc.viewProj, false, viewProj);
    gl.uniform1f(cubeLoc.size, lattice.size);
    gl.uniform1f(cubeLoc.minH, CUBE_MIN_H);
    gl.uniform1f(cubeLoc.maxH, CUBE_MAX_H);
    gl.uniform2f(cubeLoc.resolution, state.width, state.height);
    gl.uniform3f(cubeLoc.camera, pose.eye[0], pose.eye[1], pose.eye[2]);
    gl.uniform2f(cubeLoc.focus, 0.5, 0.5);
    gl.uniform1f(cubeLoc.focusAmt, 0);
    gl.bindVertexArray(cubeGpu.vao);
    gl.drawElementsInstanced(gl.TRIANGLES, cubeGpu.indexCount, cubeGpu.indexType, 0, cubeGpu.instances);
    gl.disable(gl.DEPTH_TEST);
    gl.disable(gl.CULL_FACE);
    return true;
  };

  return runLoop(canvas, {
    still: prefersReducedMotion() || saveDataOn() || software,
    coarse,
    resize: (_width, height) => {
      rebuildCubes(_width / Math.max(height, 1));
    },
    dispose: () => {
      if (cubeGpu) releaseCubeGpu(gl, cubeGpu);
      gl.deleteVertexArray(fullscreenVao);
      gl.deleteBuffer(fullscreenBuffer);
      if (field) gl.deleteProgram(field);
      if (cubeProgram) gl.deleteProgram(cubeProgram);
    },
    draw: (state) => {
      const scroll = state.scroll;
      const drewWave = drawWave(state);
      if (!drewWave && field && fieldLoc && fullscreenVao) {
        gl.bindFramebuffer(gl.FRAMEBUFFER, null);
        gl.viewport(0, 0, state.width, state.height);
        gl.disable(gl.DEPTH_TEST);
        gl.disable(gl.BLEND);
        gl.disable(gl.CULL_FACE);
        gl.useProgram(field);
        gl.uniform2f(fieldLoc.resolution, state.width, state.height);
        gl.uniform1f(fieldLoc.time, state.time);
        gl.uniform2f(fieldLoc.pointer, state.pointerX * state.dpr, state.pointerY * state.dpr);
        gl.uniform1f(fieldLoc.scroll, scroll);
        gl.uniform1f(fieldLoc.amp, state.frozen ? 0 : 1);
        gl.uniform2f(fieldLoc.focus, 0.5, 0.5);
        gl.uniform1f(fieldLoc.focusAmt, 0);
        gl.bindVertexArray(fullscreenVao);
        gl.drawArrays(gl.TRIANGLES, 0, 3);
      } else if (!drewWave) {
        gl.bindFramebuffer(gl.FRAMEBUFFER, null);
        gl.viewport(0, 0, state.width, state.height);
        gl.clearColor(0.0353, 0.0392, 0.0314, 1);
        gl.clear(gl.COLOR_BUFFER_BIT);
      }
    },
  });
}