const SIZE = 2048;
/** Each picture's place on the canvas, pixels from its top left: x, y, width, height. */
const CELLS = {
    white: [0, 0, 64, 64],
    bakery: [0, 128, 1024, 112],
    books: [0, 256, 1024, 112],
    chandler: [0, 384, 1024, 112],
    teas: [0, 512, 1024, 112],
    winBread: [0, 640, 768, 448],
    winBooks: [0, 1104, 768, 448],
    winGoods: [0, 1568, 768, 448],
    signLoaf: [1040, 128, 240, 216],
    signBook: [1296, 128, 240, 216],
    signAnchor: [1552, 128, 240, 216],
    signCup: [1040, 360, 240, 216],
    doorGlass: [1296, 360, 200, 280],
    collection: [1520, 360, 96, 128],
    chalk: [784, 640, 256, 364],
    chalk2: [1056, 656, 256, 364],
    poster1: [784, 1104, 240, 340],
    poster2: [1040, 1104, 240, 340],
    poster3: [1296, 1104, 240, 340],
    poster4: [1552, 1104, 240, 340],
    manhole: [1344, 656, 256, 256],
    grate: [1616, 656, 256, 192],
};
/** The same as texture coordinates (the picture loads flipped): u0, v0, du, dv, a pixel inside each cell. */
export const SIGN_UV = Object.fromEntries(Object.entries(CELLS).map(([n, [x, y, w, h]]) => [n, [(x + 1) / SIZE, 1 - (y + h - 1) / SIZE, (w - 2) / SIZE, (h - 2) / SIZE]]));
export function signPicture(THREE) {
    const el = document.createElement("canvas");
    el.width = el.height = SIZE;
    const g = el.getContext("2d");
    g.fillStyle = "#fff";
    g.fillRect(0, 0, SIZE, SIZE);
    let seed = 41;
    const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
    const cell = (n, f) => {
        const [x, y, w, h] = CELLS[n];
        g.save();
        g.beginPath();
        g.rect(x, y, w, h);
        g.clip();
        g.translate(x, y);
        f(w, h);
        g.restore();
    };
    const fill = (c, x, y, w, h) => {
        g.fillStyle = c;
        g.fillRect(x, y, w, h);
    };
    /** Weather: streaks down, pale scuffs and small chips. */
    const wear = (w, h, k) => {
        for (let i = 0; i < w * 0.25 * k; i++) {
            const x = rnd() * w;
            g.fillStyle = `rgba(20,14,8,${0.05 + 0.1 * rnd()})`;
            g.fillRect(x, 0, 1 + rnd() * 3, h * (0.3 + 0.7 * rnd()));
        }
        for (let i = 0; i < w * 0.3 * k; i++) {
            g.fillStyle = rnd() > 0.5 ? `rgba(200,190,165,${0.12 + 0.3 * rnd()})` : `rgba(25,18,12,${0.15 + 0.3 * rnd()})`;
            g.fillRect(rnd() * w, rnd() * h, 1 + rnd() * 5, 1 + rnd() * 3);
        }
    };
    const text = (s, x, y, font, c, shade) => {
        g.font = font;
        g.textAlign = "center";
        g.textBaseline = "middle";
        if (shade) {
            g.fillStyle = shade;
            g.fillText(s, x + 3, y + 4);
        }
        g.fillStyle = c;
        g.fillText(s, x, y);
    };
    const fascia = (n, bg, ink, shade, s, font) => cell(n, (w, h) => {
        fill(bg, 0, 0, w, h);
        g.strokeStyle = ink;
        g.lineWidth = 3;
        g.strokeRect(12, 10, w - 24, h - 20);
        text(s, w / 2, h / 2 + 3, font, ink, shade);
        wear(w, h, 1);
    });
    fascia("bakery", "#1f3b30", "#d9b765", "#0d1a15", "ORMEROD & SON  ·  BAKERS", "bold 58px Georgia, serif");
    fascia("books", "#5a1f1d", "#e0cf9f", "#2a0d0c", "Quill Lane Books", "italic bold 66px Georgia, serif");
    fascia("chandler", "#22384e", "#e6dfc9", "#0e1822", "J. TARN    SHIP'S  CHANDLER", "bold 54px Georgia, serif");
    fascia("teas", "#c9bd9c", "#3b2b20", "#e9e0c6", "The Culvert Tea Room", "bold 60px Georgia, serif");
    /** A lit room behind a window: warm, brightest at the lamp, dark at the corners, with shelves across it. */
    const room = (w, h, shelves, item) => {
        const b = g.createRadialGradient(w * 0.45, h * 0.12, 10, w * 0.5, h * 0.4, w * 0.62);
        b.addColorStop(0, "#fff0c4");
        b.addColorStop(0.25, "#f0b765");
        b.addColorStop(0.7, "#8a4f22");
        b.addColorStop(1, "#2c170b");
        g.fillStyle = b;
        g.fillRect(0, 0, w, h);
        let top = 0;
        for (const y of shelves) {
            let x = 6 + rnd() * 10;
            while (x < w - 12)
                x += item(x, y, y - top) + 2 + rnd() * 6;
            fill("rgba(40,20,8,.95)", 0, y, w, 9);
            fill("rgba(20,8,2,.35)", 0, y + 9, w, 16);
            top = y;
        }
        // The lamps' own shades, and the dark of the sides.
        for (const x of [w * 0.28, w * 0.7]) {
            fill("rgba(30,18,10,.9)", x - 1, 0, 3, 34);
            g.fillStyle = "#fffbe6";
            g.beginPath();
            g.ellipse(x, 44, 22, 12, 0, 0, Math.PI * 2);
            g.fill();
        }
        const v = g.createLinearGradient(0, 0, w, 0);
        v.addColorStop(0, "rgba(10,5,2,.75)");
        v.addColorStop(0.14, "rgba(10,5,2,0)");
        v.addColorStop(0.86, "rgba(10,5,2,0)");
        v.addColorStop(1, "rgba(10,5,2,.75)");
        g.fillStyle = v;
        g.fillRect(0, 0, w, h);
    };
    cell("winBread", (w, h) => room(w, h, [170, 300, 430], (x, y) => {
        const r = 20 + rnd() * 16;
        const long = rnd() > 0.55 ? 1.9 : 1.1;
        const l = g.createLinearGradient(0, y - r * 1.4, 0, y);
        l.addColorStop(0, "#e9ad5c");
        l.addColorStop(0.5, "#b8702c");
        l.addColorStop(1, "#5a2d10");
        g.fillStyle = l;
        g.beginPath();
        g.ellipse(x + r * long, y - r * 0.68, r * long, r * 0.75, 0, 0, Math.PI * 2);
        g.fill();
        g.strokeStyle = "rgba(255,225,165,.6)";
        g.lineWidth = 3;
        for (let i = -1; i <= 1; i++) {
            g.beginPath();
            g.moveTo(x + r * long + i * r * 0.5 - 6, y - r * 1.15);
            g.lineTo(x + r * long + i * r * 0.5 + 6, y - r * 0.55);
            g.stroke();
        }
        return r * long * 2;
    }));
    cell("winBooks", (w, h) => room(w, h, [120, 225, 330, 436], (x, y) => {
        const bw = 8 + rnd() * 15;
        const bh = 58 + rnd() * 30;
        const cols = ["#6e2a22", "#294a3a", "#23395a", "#8a6a34", "#4a2c44", "#b59a6a", "#3b3129"];
        fill(cols[Math.floor(rnd() * cols.length)], x, y - bh, bw, bh);
        fill("rgba(255,214,140,.45)", x + 1, y - bh, 2, bh);
        fill("rgba(232,204,140,.8)", x + 2, y - bh * 0.78, bw - 4, 4);
        return bw - 3;
    }));
    cell("winGoods", (w, h) => room(w, h, [160, 295, 430], (x, y) => {
        const k = rnd();
        const bh = 40 + rnd() * 55;
        const bw = 20 + rnd() * 20;
        if (k < 0.5) {
            fill(["#2c5a4a", "#7a3a1e", "#c9b98f", "#3a4a5e"][Math.floor(rnd() * 4)], x, y - bh, bw, bh);
            fill("#d8b05a", x + bw * 0.3, y - bh - 10, bw * 0.4, 12);
            fill("rgba(240,230,200,.8)", x + 2, y - bh * 0.6, bw - 4, bh * 0.3);
        }
        else {
            g.strokeStyle = k < 0.75 ? "#c8a060" : "#5e4a34";
            g.lineWidth = 9;
            for (let r = 1; r < 3; r++) {
                g.beginPath();
                g.arc(x + 26, y - 26, 21 - r * 7 + 7, 0, Math.PI * 2);
                g.stroke();
            }
            return 54;
        }
        return bw;
    }));
    cell("doorGlass", (w, h) => {
        const b = g.createLinearGradient(0, 0, 0, h);
        b.addColorStop(0, "#ffdf9c");
        b.addColorStop(0.6, "#c07a35");
        b.addColorStop(1, "#4a2712");
        g.fillStyle = b;
        g.fillRect(0, 0, w, h);
        fill("#e8dfc6", w * 0.2, h * 0.3, w * 0.6, h * 0.2);
        text("OPEN", w / 2, h * 0.4, "bold 34px Georgia, serif", "#7a1f18");
    });
    const board = (n, bg, f) => cell(n, (w, h) => {
        fill(bg, 0, 0, w, h);
        f(w, h);
        wear(w, h, 0.9);
    });
    board("signLoaf", "#23453a", (w, h) => {
        g.fillStyle = "#d8a24c";
        g.beginPath();
        g.ellipse(w / 2, h * 0.42, 76, 40, -0.15, 0, Math.PI * 2);
        g.fill();
        g.strokeStyle = "#7a4a1a";
        g.lineWidth = 7;
        for (const d of [-36, 0, 36]) {
            g.beginPath();
            g.moveTo(w / 2 + d - 9, h * 0.3);
            g.lineTo(w / 2 + d + 9, h * 0.5);
            g.stroke();
        }
        text("BAKERS", w / 2, h * 0.82, "bold 40px Georgia, serif", "#e6cf93");
    });
    board("signBook", "#5a1f1d", (w, h) => {
        g.fillStyle = "#e6dab8";
        g.beginPath();
        g.moveTo(w / 2, 62);
        g.quadraticCurveTo(w * 0.3, 34, 36, 56);
        g.lineTo(36, 126);
        g.quadraticCurveTo(w * 0.3, 104, w / 2, 134);
        g.quadraticCurveTo(w * 0.7, 104, w - 36, 126);
        g.lineTo(w - 36, 56);
        g.quadraticCurveTo(w * 0.7, 34, w / 2, 62);
        g.fill();
        fill("#5a1f1d", w / 2 - 2, 62, 4, 72);
        text("BOOKS", w / 2, h * 0.82, "bold 42px Georgia, serif", "#e0cf9f");
    });
    board("signAnchor", "#1d3246", (w, h) => {
        g.strokeStyle = "#e2d6b2";
        g.lineWidth = 12;
        g.beginPath();
        g.arc(w / 2, 40, 14, 0, Math.PI * 2);
        g.moveTo(w / 2, 54);
        g.lineTo(w / 2, 140);
        g.moveTo(w / 2 - 34, 76);
        g.lineTo(w / 2 + 34, 76);
        g.moveTo(w / 2 - 56, 104);
        g.quadraticCurveTo(w / 2 - 40, 142, w / 2, 142);
        g.quadraticCurveTo(w / 2 + 40, 142, w / 2 + 56, 104);
        g.stroke();
        text("TARN", w / 2, h * 0.86, "bold 40px Georgia, serif", "#e2d6b2");
    });
    board("signCup", "#cdbf9b", (w, h) => {
        g.fillStyle = "#3b2b20";
        g.beginPath();
        g.moveTo(62, 56);
        g.lineTo(166, 56);
        g.quadraticCurveTo(160, 128, 114, 128);
        g.quadraticCurveTo(68, 128, 62, 56);
        g.fill();
        g.strokeStyle = "#3b2b20";
        g.lineWidth = 9;
        g.beginPath();
        g.arc(170, 82, 20, -1.2, 1.7);
        g.stroke();
        fill("#3b2b20", 54, 136, 120, 8);
        text("TEAS", w / 2, h * 0.84, "bold 44px Georgia, serif", "#3b2b20");
    });
    const chalk = (n, lines) => cell(n, (w, h) => {
        fill("#1b201e", 0, 0, w, h);
        for (let i = 0; i < 60; i++)
            fill(`rgba(210,210,200,${0.02 + 0.03 * rnd()})`, rnd() * w - 30, rnd() * h, 60 + rnd() * 90, 6 + rnd() * 22);
        for (const [s, y, px] of lines)
            text(s, w / 2 + (rnd() - 0.5) * 8, y, `italic ${px}px "Bradley Hand", "Comic Sans MS", cursive`, "rgba(236,232,218,.92)");
        g.strokeStyle = "rgba(230,200,130,.8)";
        g.lineWidth = 3;
        g.beginPath();
        g.moveTo(40, 100);
        g.quadraticCurveTo(w / 2, 112, w - 40, 98);
        g.stroke();
    });
    chalk("chalk", [["Fresh", 38, 46], ["today", 78, 40], ["rye & barley", 144, 36], ["plum tart", 196, 36], ["hot pies", 248, 36], ["from 7", 312, 40]]);
    chalk("chalk2", [["Tea", 40, 54], ["& toast", 82, 38], ["soup", 146, 40], ["seed cake", 198, 36], ["ginger", 250, 38], ["come in", 316, 42]]);
    const poster = (n, bg, ink, f) => cell(n, (w, h) => {
        fill(bg, 0, 0, w, h);
        g.fillStyle = ink;
        f(w, h);
        // Rain has run it and creased it.
        for (let i = 0; i < 26; i++)
            fill(`rgba(70,58,40,${0.05 + 0.12 * rnd()})`, rnd() * w, 0, 2 + rnd() * 10, h * (0.4 + 0.6 * rnd()));
        for (let i = 0; i < 5; i++)
            fill("rgba(255,250,235,.25)", 0, rnd() * h, w, 1.5);
    });
    poster("poster1", "#d3c49c", "#7a2418", (w, h) => {
        text("HARBOUR", w / 2, 50, "bold 42px Georgia, serif", "#7a2418");
        text("FAIR", w / 2, 104, "bold 62px Georgia, serif", "#7a2418");
        g.beginPath();
        g.moveTo(w / 2, 142);
        g.lineTo(w / 2 + 66, 238);
        g.lineTo(w / 2 - 66, 238);
        g.fill();
        fill("#24495a", 30, 246, w - 60, 14);
        text("Saturday · noon", w / 2, 298, "28px Georgia, serif", "#33281c");
    });
    poster("poster2", "#26474f", "#e2d2a0", (w) => {
        g.beginPath();
        g.arc(w / 2, 130, 70, 0, Math.PI * 2);
        g.fill();
        fill("#26474f", 0, 140, w, 70);
        fill("#e2d2a0", 40, 156, w - 80, 5);
        fill("#e2d2a0", 62, 174, w - 124, 5);
        text("NIGHT", w / 2, 244, "bold 46px Georgia, serif", "#e2d2a0");
        text("BOATS", w / 2, 292, "bold 46px Georgia, serif", "#e2d2a0");
    });
    poster("poster3", "#c9bfae", "#2c2620", (w) => {
        text("NOTICE", w / 2, 40, "bold 46px Georgia, serif", "#2c2620");
        for (let y = 82; y < 300; y += 20)
            fill("rgba(44,38,32,.75)", 26, y, (w - 52) * (0.6 + 0.4 * rnd()), 6);
    });
    poster("poster4", "#b9532e", "#f0e2bd", (w) => {
        text("BAND", w / 2, 60, "bold 66px Georgia, serif", "#f0e2bd");
        g.beginPath();
        g.ellipse(w / 2 - 22, 214, 30, 22, -0.4, 0, Math.PI * 2);
        g.fill();
        fill("#f0e2bd", w / 2, 108, 9, 106);
        fill("#f0e2bd", w / 2, 108, 48, 20);
        text("in the hall", w / 2, 292, "italic 34px Georgia, serif", "#f0e2bd");
    });
    cell("collection", (w, h) => {
        fill("#e8e4d6", 0, 0, w, h);
        text("POST", w / 2, 22, "bold 26px Georgia, serif", "#8a1a16");
        for (let y = 44; y < 118; y += 12)
            fill("#5a544a", 10, y, w - 20 - rnd() * 20, 4);
    });
    cell("manhole", (w, h) => {
        fill("#3a3733", 0, 0, w, h);
        for (let y = 0; y < 16; y++)
            for (let x = 0; x < 16; x++) {
                const [cx, cy] = [x * 16 + 8, y * 16 + 8];
                fill("#191715", cx - 7, cy - 7, 14, 14);
                fill("#6a635a", cx - 5, cy - 5, 9, 9);
            }
        g.strokeStyle = "#191715";
        g.lineWidth = 10;
        g.beginPath();
        g.arc(w / 2, h / 2, 96, 0, Math.PI * 2);
        g.stroke();
    });
    cell("grate", (w, h) => {
        fill("#4a453e", 0, 0, w, h);
        for (let x = 14; x < w - 10; x += 26)
            fill("#080706", x, 14, 14, h - 28);
    });
    const t = new THREE.CanvasTexture(el);
    t.colorSpace = THREE.SRGBColorSpace;
    t.anisotropy = 8;
    t.name = "lifeSigns";
    return t;
}
