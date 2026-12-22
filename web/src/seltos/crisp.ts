// Anti-aliasing for the big 3D sections. The scene is drawn into a hidden picture
// that is larger than the screen (up to 2 x 2 dots for every screen dot, each with
// 4 edge samples), then carefully scaled down to exactly the screen's own dots.
// Edges, thin seams and bright reflections all come out smooth and sharp.
// The same step adds a soft bloom around the lamps.

import * as THREE from 'three'
import { FullScreenQuad } from 'three/examples/jsm/postprocessing/Pass.js'

const VERT = 'varying vec2 vUv; void main(){ vUv=uv; gl_Position=vec4(position.xy,0.,1.); }'

export class Crisp {
  private r: THREE.WebGLRenderer
  private big: THREE.WebGLRenderTarget
  private halo: THREE.WebGLRenderTarget
  private bright: FullScreenQuad
  private down: FullScreenQuad

  constructor(r: THREE.WebGLRenderer) {
    this.r = r
    this.big = new THREE.WebGLRenderTarget(4, 4, { type: THREE.HalfFloatType, samples: 4 })
    this.halo = new THREE.WebGLRenderTarget(4, 4, { type: THREE.HalfFloatType, depthBuffer: false, generateMipmaps: true, minFilter: THREE.LinearMipmapLinearFilter })

    // Keeps only what is brighter than white: lamps and the hottest reflections.
    this.bright = new FullScreenQuad(
      new THREE.ShaderMaterial({
        uniforms: { map: { value: this.big.texture }, dot_: { value: new THREE.Vector2() } },
        vertexShader: VERT,
        fragmentShader: /* glsl */ `
          varying vec2 vUv; uniform sampler2D map; uniform vec2 dot_;
          void main(){
            vec3 sum=vec3(0.);
            for(int i=0;i<4;i++) for(int j=0;j<4;j++){
              vec3 c=min(texture2D(map,vUv+(vec2(float(i),float(j))-1.5)*dot_).rgb,vec3(6.));
              float l=max(c.r,max(c.g,c.b)); sum+=c*max(0.,l-1.5)/max(l,.001);
            }
            gl_FragColor=vec4(sum/16.,1.);
          }`,
        depthTest: false,
        depthWrite: false,
        toneMapped: false,
      }),
    )

    this.down = new FullScreenQuad(
      new THREE.ShaderMaterial({
        uniforms: { map: { value: this.big.texture }, halo: { value: this.halo.texture }, size: { value: new THREE.Vector2() }, k: { value: 1 }, glow: { value: 0.35 } },
        vertexShader: VERT,
        fragmentShader: /* glsl */ `
          varying vec2 vUv; uniform sampler2D map, halo; uniform vec2 size; uniform float k, glow;
          // Smooth reading of the small glow picture: many soft taps, so its big dots never show.
          vec3 soft(float lod){
            vec2 px=exp2(lod)/vec2(textureSize(halo,0)); vec3 s=vec3(0.); float n=0.;
            for(int i=-2;i<=2;i++) for(int j=-2;j<=2;j++){ float w=exp(-float(i*i+j*j)*.45); s+=textureLod(halo,vUv+vec2(float(i),float(j))*px*.8,lod).rgb*w; n+=w; }
            return s/n;
          }
          void main(){
            // Average every hidden dot within reach of this screen dot, nearest ones most.
            vec4 c;
            if(k<1.01) c=texelFetch(map,ivec2(gl_FragCoord.xy),0);
            else {
              vec2 mid=gl_FragCoord.xy*k; float reach=1.05*k; c=vec4(0.); float all_=0.;
              ivec2 a=ivec2(floor(mid-reach)), b=ivec2(floor(mid+reach)), top=ivec2(size)-1;
              for(int y=a.y;y<=b.y;y++) for(int x=a.x;x<=b.x;x++){
                vec2 d=abs(vec2(x,y)+.5-mid)/reach; if(max(d.x,d.y)>=1.) continue;
                vec2 f=1.-d*d; vec4 s=texelFetch(map,clamp(ivec2(x,y),ivec2(0),top),0);
                // Very bright dots count for less, so a glint can't leave a jagged edge.
                float w=f.x*f.x*f.y*f.y/(1.+max(s.r,max(s.g,s.b)));
                c+=s*w; all_+=w;
              }
              c/=all_;
            }
            vec3 h=soft(0.)*.5+soft(1.5)*.3+soft(3.)*.2;
            // Colours are stored multiplied by their opacity; undo that around the colour conversion.
            float o=clamp(c.a,0.,1.);
            gl_FragColor=vec4(max(c.rgb,0.)/max(o,.004),1.);
            #include <tonemapping_fragment>
            #include <colorspace_fragment>
            vec3 g=h*glow; g=pow(g/(1.+g),vec3(1./2.2));
            // A touch of noise hides bands in dark gradients.
            float n=fract(sin(dot(gl_FragCoord.xy,vec2(12.9898,78.233)))*43758.5453)-.5;
            vec3 lit=gl_FragColor.rgb+n/255.; lit=lit+g*(1.-lit*.8)/max(o,.25);
            o=max(o,max(g.r,max(g.g,g.b))*.6);
            gl_FragColor=vec4(min(lit,1.)*o,o);
          }`,
        depthTest: false,
        depthWrite: false,
        transparent: false,
      }),
    )
  }

  /** Points the renderer at the hidden picture, so shaders get compiled for it. */
  aim() {
    this.r.setRenderTarget(this.big)
  }

  /** w and h are the canvas size in dots, k how many hidden dots make one of them (1–2, per side). */
  render(scene: THREE.Scene, camera: THREE.Camera, w: number, h: number, k: number) {
    const W = Math.round(w * k)
    const H = Math.round(h * k)
    if (this.big.width !== W || this.big.height !== H) {
      this.big.setSize(W, H)
      this.halo.setSize(Math.max(4, W >> 3), Math.max(4, H >> 3))
    }
    const r = this.r
    r.setRenderTarget(this.big)
    r.clear()
    r.render(scene, camera)
    ;(this.bright.material as THREE.ShaderMaterial).uniforms.dot_.value.set(2 / W, 2 / H)
    r.setRenderTarget(this.halo)
    this.bright.render(r)
    const u = (this.down.material as THREE.ShaderMaterial).uniforms
    u.size.value.set(W, H)
    u.k.value = W / w
    r.setRenderTarget(null)
    this.down.render(r)
  }

  /** Gives the large hidden picture's memory back while the section is off screen. */
  rest() {
    this.big.setSize(4, 4)
    this.halo.setSize(4, 4)
  }

  dispose() {
    this.big.dispose()
    this.halo.dispose()
    for (const q of [this.bright, this.down]) {
      ;(q.material as THREE.Material).dispose()
      q.dispose()
    }
  }
}
