// Hand-written WebGL1 renderer: one shader for the whole world.
// Flat-shaded vertex colours, a warm low sun, hemisphere fill, distance fog
// tinted like the horizon, and an emissive channel so runway lights, town
// windows, navigation lights and courier rings glow through the dusk.
import { identityMatrix, multiplyMatrices, perspectiveMatrix } from './math.js';

const VERTEX_SHADER = `
attribute vec3 aPosition;
attribute vec3 aNormal;
attribute vec4 aColour;
attribute float aEmissive;
uniform mat4 uModel;
uniform mat4 uViewProjection;
varying vec4 vColour;
varying vec3 vNormal;
varying vec3 vWorld;
varying float vEmissive;
void main() {
  vec4 world = uModel * vec4(aPosition, 1.0);
  vWorld = world.xyz;
  vNormal = normalize(mat3(uModel) * aNormal);
  vColour = aColour;
  vEmissive = aEmissive;
  gl_Position = uViewProjection * world;
}`;

const FRAGMENT_SHADER = `
precision mediump float;
uniform vec3 uSunDirection;
uniform vec3 uSunColour;
uniform vec3 uSkyColour;
uniform vec3 uGroundColour;
uniform vec3 uFogColour;
uniform float uFogDensity;
uniform vec3 uCameraPosition;
uniform float uTime;
varying vec4 vColour;
varying vec3 vNormal;
varying vec3 vWorld;
varying float vEmissive;
void main() {
  vec3 normal = normalize(vNormal);
  float sunAmount = max(dot(normal, uSunDirection), 0.0);
  vec3 hemisphere = mix(uGroundColour, uSkyColour, normal.y * 0.5 + 0.5);
  vec3 lit = vColour.rgb * (hemisphere + uSunColour * sunAmount);
  // Gentle aurora shimmer on emissive surfaces so the rings feel alive.
  float shimmer = 0.94 + 0.06 * sin(uTime * 2.4 + vWorld.x * 0.002 + vWorld.y * 0.004);
  lit += vColour.rgb * vEmissive * 1.35 * shimmer;
  float distanceToCamera = length(vWorld - uCameraPosition);
  float fogFactor = 1.0 - exp(-uFogDensity * distanceToCamera);
  // Emissive things (lights, rings) punch through fog a little, like real lamps.
  fogFactor *= 1.0 - min(vEmissive, 1.0) * 0.45;
  vec3 colour = mix(lit, uFogColour, clamp(fogFactor, 0.0, 1.0));
  gl_FragColor = vec4(colour, vColour.a);
}`;

// Golden-hour palette shared by sky, fog and lights so the whole scene agrees.
export const DUSK = {
  sunDirection: [-0.62, 0.34, -0.55], // low sun over the western sea, ahead-left
  sunColour: [1.25, 0.72, 0.42],
  skyColour: [0.34, 0.42, 0.66],
  groundColour: [0.30, 0.24, 0.26],
  fogColour: [0.96, 0.62, 0.47],
  fogDensity: 0.00016,
  clearColour: [0.98, 0.63, 0.46, 1],
};

export class Renderer {
  constructor(canvas) {
    this.canvas = canvas;
    const gl = canvas.getContext('webgl', { antialias: true, alpha: false });
    if (!gl) throw new Error('WebGL is not available in this browser.');
    this.gl = gl;
    this.program = this.compileProgram(VERTEX_SHADER, FRAGMENT_SHADER);
    this.locations = {
      position: gl.getAttribLocation(this.program, 'aPosition'),
      normal: gl.getAttribLocation(this.program, 'aNormal'),
      colour: gl.getAttribLocation(this.program, 'aColour'),
      emissive: gl.getAttribLocation(this.program, 'aEmissive'),
      model: gl.getUniformLocation(this.program, 'uModel'),
      viewProjection: gl.getUniformLocation(this.program, 'uViewProjection'),
      sunDirection: gl.getUniformLocation(this.program, 'uSunDirection'),
      sunColour: gl.getUniformLocation(this.program, 'uSunColour'),
      skyColour: gl.getUniformLocation(this.program, 'uSkyColour'),
      groundColour: gl.getUniformLocation(this.program, 'uGroundColour'),
      fogColour: gl.getUniformLocation(this.program, 'uFogColour'),
      fogDensity: gl.getUniformLocation(this.program, 'uFogDensity'),
      cameraPosition: gl.getUniformLocation(this.program, 'uCameraPosition'),
      time: gl.getUniformLocation(this.program, 'uTime'),
    };
    gl.enable(gl.DEPTH_TEST);
    gl.enable(gl.BLEND);
    gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA);
    this.resize();
  }

  compileProgram(vertexSource, fragmentSource) {
    const gl = this.gl;
    const compile = (type, source) => {
      const shader = gl.createShader(type);
      gl.shaderSource(shader, source);
      gl.compileShader(shader);
      if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS)) {
        throw new Error(gl.getShaderInfoLog(shader));
      }
      return shader;
    };
    const program = gl.createProgram();
    gl.attachShader(program, compile(gl.VERTEX_SHADER, vertexSource));
    gl.attachShader(program, compile(gl.FRAGMENT_SHADER, fragmentSource));
    gl.linkProgram(program);
    if (!gl.getProgramParameter(program, gl.LINK_STATUS)) {
      throw new Error(gl.getProgramInfoLog(program));
    }
    return program;
  }

  resize() {
    const ratio = Math.min(window.devicePixelRatio || 1, 2);
    const width = Math.floor(window.innerWidth * ratio);
    const height = Math.floor(window.innerHeight * ratio);
    if (this.canvas.width !== width || this.canvas.height !== height) {
      this.canvas.width = width;
      this.canvas.height = height;
    }
    this.gl.viewport(0, 0, width, height);
    this.aspect = width / height;
    return { width, height };
  }

  // Begin a frame: set the dusk lighting and return the view-projection matrix
  // (also handed to the HUD so it can project the target marker).
  beginFrame(viewMatrix, cameraPosition, timeSeconds, fogDensity = DUSK.fogDensity) {
    const gl = this.gl;
    gl.clearColor(...DUSK.clearColour);
    gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
    gl.useProgram(this.program);
    const sun = DUSK.sunDirection;
    const sunLen = Math.hypot(sun[0], sun[1], sun[2]);
    gl.uniform3f(this.locations.sunDirection, sun[0] / sunLen, sun[1] / sunLen, sun[2] / sunLen);
    gl.uniform3fv(this.locations.sunColour, DUSK.sunColour);
    gl.uniform3fv(this.locations.skyColour, DUSK.skyColour);
    gl.uniform3fv(this.locations.groundColour, DUSK.groundColour);
    gl.uniform3fv(this.locations.fogColour, DUSK.fogColour);
    this.frameFogDensity = fogDensity;
    gl.uniform1f(this.locations.fogDensity, fogDensity);
    gl.uniform3fv(this.locations.cameraPosition, cameraPosition);
    gl.uniform1f(this.locations.time, timeSeconds);
    const projection = perspectiveMatrix(1.12, this.aspect, 0.5, 14000);
    this.viewProjection = multiplyMatrices(projection, viewMatrix);
    gl.uniformMatrix4fv(this.locations.viewProjection, false, this.viewProjection);
    return this.viewProjection;
  }

  drawMesh(mesh, modelMatrix = identityMatrix(), { transparent = false, fogScale = 1 } = {}) {
    const gl = this.gl;
    if (!mesh || mesh.count === 0) return;
    if (transparent) gl.depthMask(false);
    gl.uniform1f(this.locations.fogDensity, (this.frameFogDensity ?? DUSK.fogDensity) * fogScale);
    gl.uniformMatrix4fv(this.locations.model, false, modelMatrix);
    const bind = (buffer, location, size) => {
      gl.bindBuffer(gl.ARRAY_BUFFER, buffer);
      gl.enableVertexAttribArray(location);
      gl.vertexAttribPointer(location, size, gl.FLOAT, false, 0, 0);
    };
    bind(mesh.positions, this.locations.position, 3);
    bind(mesh.normals, this.locations.normal, 3);
    bind(mesh.colours, this.locations.colour, 4);
    bind(mesh.emissive, this.locations.emissive, 1);
    gl.drawArrays(gl.TRIANGLES, 0, mesh.count);
    if (transparent) gl.depthMask(true);
  }
}
