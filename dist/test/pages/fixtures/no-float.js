// Under ?nofloat, hides the float colour buffer extensions, so the stage takes its 8-bit path. Import it before the stage is made.
if (new URLSearchParams(location.search).has("nofloat")) {
    const hide = (name) => name === "EXT_color_buffer_float" || name === "EXT_color_buffer_half_float";
    const proto = WebGL2RenderingContext.prototype;
    const getExtension = proto.getExtension;
    proto.getExtension = function (name) {
        return hide(name) ? null : getExtension.call(this, name);
    };
    const supported = WebGL2RenderingContext.prototype.getSupportedExtensions;
    WebGL2RenderingContext.prototype.getSupportedExtensions = function () {
        return supported.call(this)?.filter((n) => !hide(n)) ?? null;
    };
}
export {};
