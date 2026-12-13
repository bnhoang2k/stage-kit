// A DOM-only tween outside any scene: it marks the page's body after a timer. The page lists it in stage-exempt.json.
setTimeout(() => {
    document.body.dataset["tweened"] = "yes";
}, 20); // motion-kit:not-motion
export {};
