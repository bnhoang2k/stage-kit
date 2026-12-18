export const scene = {
    id: "tint",
    cost: "light",
    sheet: {
        scene: "tint",
        beats: [{ id: "shift", drive: "time", cues: [{ id: "mix", role: "lead", start: 0, dur: 1, ease: "linear", motion: "colour moves from red to blue", rel: "none", src: "test fixture: embed.html" }] }],
    },
    create(ctx) {
        const THREE = ctx.THREE;
        const sceneGraph = new THREE.Scene();
        const camera = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 2);
        camera.position.z = 1;
        const material = new THREE.MeshBasicMaterial({ color: new THREE.Color(1, 0, 0) });
        sceneGraph.add(new THREE.Mesh(new THREE.PlaneGeometry(2, 2), material));
        return {
            update(s) {
                const k = s.k("mix");
                material.color.setRGB(1 - k, 0.25, k);
            },
            render(target) {
                ctx.renderer.setRenderTarget(target);
                ctx.renderer.render(sceneGraph, camera);
            },
            dispose() {
                material.dispose();
            },
        };
    },
};
