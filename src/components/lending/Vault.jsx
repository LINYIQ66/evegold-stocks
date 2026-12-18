import React, { useEffect, useRef } from 'react'

export default function Vault() {
  const mount = useRef(null)
  useEffect(() => {
    const host = mount.current
    let dispose, stopped = false
    import('three').then(T => {
      if (stopped) return
      const renderer = new T.WebGLRenderer({alpha:true, antialias:true})
      const scene = new T.Scene()
      const camera = new T.PerspectiveCamera(32,1,0.1,60)
      const group = new T.Group()
      scene.add(group, new T.HemisphereLight(0xfff5cd,0x234761,1.3))
      function light(color,x,y,z,power) {
        const source = new T.DirectionalLight(color,power)
        source.position.set(x,y,z)
        scene.add(source)
      }
      light(0xffe7bd,-4,6,3,4)
      light(0x57fff3,5,1,-3,6)
      light(0xffb44d,-2,-4,2,2)
      const gold = new T.MeshStandardMaterial({color:0xffbe55,metalness:0.54,roughness:0.32})
      const face = new T.MeshStandardMaterial({color:0x08545c,metalness:0.35,roughness:0.42})
      const shine = new T.MeshBasicMaterial({color:0xffe4a1})
      function mesh(parent,geometry,material,z=0) {
        const m = new T.Mesh(geometry,material)
        parent.add(m)
        m.position.z=z
        return m
      }
      const disc = new T.CylinderGeometry(1,1,.19,96)
      disc.rotateX(Math.PI/2)
      mesh(group,disc,gold)
      mesh(group,new T.CircleGeometry(.91,96),face,.097)
      for (const radius of [.97,.86,.78]) mesh(group,new T.TorusGeometry(radius,.012,8,96),gold,.11)
      const ridge = new T.BoxGeometry(.022,.025,.17)
      for (let i=0;i<96;i++) {
        const angle=i*Math.PI/48
        const m=mesh(group,ridge,gold)
        m.position.set(Math.cos(angle),Math.sin(angle),0)
        m.rotation.z=angle
      }
      // Extruded rising bars with luminous caps.
      for (let i=0;i<3;i++) {
        const h=.38+i*.24
        const m=mesh(group,new T.BoxGeometry(.18,h,.1),gold,.15)
        m.position.set((i-1)*.28,h/2-.4,.15)
        mesh(group,new T.BoxGeometry(.18,.023,.1),shine,.15).position.set(m.position.x,h-.4,.15)
      }
      const rings=[1.36,1.68,2.1].map((r,i)=>{
        const ring=mesh(scene,new T.TorusGeometry(r,.009,6,160,5.4),i===1?shine:gold)
        ring.rotation.x=1.12+i*.09
        ring.rotation.y=.33-i*.29
        return ring
      })
      let id
      const reduce=matchMedia('(prefers-reduced-motion: reduce), (max-width: 600px)')
      const start=performance.now()
      function draw() {
        const t=reduce.matches ? 3 : (performance.now()-start)/1000
        camera.position.z=4.8+3*Math.exp(-t*2)
        group.rotation.set(.18*Math.sin(t),-.38+.28*Math.sin(t*.85)+Math.PI*2*Math.exp(-t*2),-.14)
        group.position.y=.08*Math.sin(t*1.6)
        rings.forEach((r,i)=>{r.rotation.z=t*(i%2 ? -.35 : .45)+i})
        renderer.render(scene,camera)
      }
      function loop() {
        draw()
        if (!reduce.matches) id=requestAnimationFrame(loop)
      }
      function restart() {
        cancelAnimationFrame(id)
        if (!document.hidden && visible) loop()
      }
      let visible=false
      const observer=new IntersectionObserver(([entry])=>{visible=entry.isIntersecting;restart()})
      const size=new ResizeObserver(()=>{
        const {clientWidth:w,clientHeight:h}=host
        if (!w || !h) return
        renderer.setPixelRatio(Math.min(devicePixelRatio,1.5))
        renderer.setSize(w,h)
        camera.aspect=w/h
        camera.updateProjectionMatrix()
        draw()
      })
      host.appendChild(renderer.domElement)
      size.observe(host)
      observer.observe(host)
      reduce.addEventListener('change',restart)
      document.addEventListener('visibilitychange',restart)
      dispose=()=>{
        cancelAnimationFrame(id)
        observer.disconnect()
        size.disconnect()
        reduce.removeEventListener('change',restart)
        document.removeEventListener('visibilitychange',restart)
        scene.traverse(m=>m.geometry?.dispose())
        ;[face,gold,shine].forEach(m=>m.dispose())
        renderer.dispose()
        renderer.domElement.remove()
      }
    }).catch(()=>{ /* The static gold engraving remains available without WebGL. */ })
    return ()=>{ stopped=true;dispose?.() }
  },[])
  return <div aria-hidden="true" ref={mount} className="absolute pointer-events-none -right-8 sm:right-0 top-0 h-full w-[48%] opacity-50 sm:opacity-100" />
}
