// Generated abstract artwork for the invented library (no photos, no real covers).
const path = require("path");
const sharp = require(path.join(__dirname, "../../frontend/node_modules/sharp"));
const { rng, hash } = require("./catalog");

const S = 600;

function noise(id) {
    return `<filter id="n${id}"><feTurbulence type="fractalNoise" baseFrequency="0.9" numOctaves="2" seed="${id % 97}"/><feColorMatrix values="0 0 0 0 1  0 0 0 0 1  0 0 0 0 1  0 0 0 0.09 0"/></filter>`;
}

function albumSvg(album) {
    const [a, b, c, d] = album.palette;
    const r = rng(hash(album.title));
    const id = hash(album.id) % 100000;
    let body = "";
    let defs = noise(id);
    switch (album.style) {
        case "sun": {
            defs += `<linearGradient id="g${id}" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="${d}"/><stop offset=".55" stop-color="${c}"/><stop offset="1" stop-color="${b}"/></linearGradient>
<linearGradient id="s${id}" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="${a}"/><stop offset="1" stop-color="${b}"/></linearGradient>`;
            const cy = 250 + r() * 60;
            body = `<rect width="${S}" height="${S}" fill="url(#g${id})"/><circle cx="300" cy="${cy}" r="${130 + r() * 40}" fill="url(#s${id})"/>`;
            for (let i = 0; i < 9; i++) {
                const y = cy + 20 + i * (14 + i * 2.2);
                body += `<rect x="0" y="${y}" width="${S}" height="${3 + i * 1.6}" fill="${d}" opacity=".85"/>`;
            }
            body += `<rect y="${cy + 150}" width="${S}" height="${S}" fill="${d}" opacity=".9"/>`;
            for (let i = 0; i < 6; i++) body += `<path d="M0 ${cy + 160 + i * 34} Q150 ${cy + 140 + i * 34} 300 ${cy + 160 + i * 34} T600 ${cy + 160 + i * 34}" stroke="${a}" stroke-opacity="${0.5 - i * 0.07}" stroke-width="2" fill="none"/>`;
            break;
        }
        case "rings": {
            body = `<rect width="${S}" height="${S}" fill="${d}"/>`;
            const cx = 200 + r() * 200;
            const cy = 200 + r() * 200;
            for (let i = 14; i > 0; i--) {
                const col = [a, b, c][i % 3];
                body += `<circle cx="${cx}" cy="${cy}" r="${i * 34}" fill="none" stroke="${col}" stroke-width="${6 + (i % 4) * 3}" opacity="${0.25 + (i % 5) * 0.15}"/>`;
            }
            body += `<circle cx="${cx}" cy="${cy}" r="28" fill="${a}"/>`;
            break;
        }
        case "blobs": {
            defs += `<filter id="b${id}" x="-50%" y="-50%" width="200%" height="200%"><feGaussianBlur stdDeviation="60"/></filter>`;
            body = `<rect width="${S}" height="${S}" fill="${d}"/><g filter="url(#b${id})">`;
            [a, b, c, a, b].forEach((col, i) => {
                body += `<circle cx="${80 + r() * 440}" cy="${80 + r() * 440}" r="${120 + r() * 120}" fill="${col}" opacity="${0.85 - i * 0.08}"/>`;
            });
            body += `</g>`;
            break;
        }
        case "grid": {
            body = `<rect width="${S}" height="${S}" fill="${d}"/>`;
            for (let y = 0; y < 8; y++) for (let x = 0; x < 8; x++) {
                const v = r();
                const col = [a, b, c][Math.floor(r() * 3)];
                const cx = 37.5 + x * 75;
                const cy = 37.5 + y * 75;
                const sz = 10 + v * 26;
                body += v > 0.55 ? `<circle cx="${cx}" cy="${cy}" r="${sz}" fill="${col}"/>` : `<rect x="${cx - sz}" y="${cy - sz}" width="${sz * 2}" height="${sz * 2}" rx="${sz * 0.3}" fill="${col}" opacity=".8" transform="rotate(${Math.floor(v * 90)} ${cx} ${cy})"/>`;
            }
            break;
        }
        case "bands": {
            body = `<rect width="${S}" height="${S}" fill="${d}"/><g transform="rotate(${-30 + r() * 60} 300 300)">`;
            for (let i = -6; i < 14; i++) body += `<rect x="-300" y="${i * 60}" width="1200" height="${18 + r() * 34}" fill="${[a, b, c][(i + 30) % 3]}" opacity="${0.55 + r() * 0.45}"/>`;
            body += `</g>`;
            break;
        }
        case "waves": {
            defs += `<linearGradient id="g${id}" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="${c}"/><stop offset="1" stop-color="${d}"/></linearGradient>`;
            body = `<rect width="${S}" height="${S}" fill="url(#g${id})"/>`;
            for (let i = 0; i < 16; i++) {
                const y = 60 + i * 34;
                const amp = 20 + r() * 50;
                body += `<path d="M-20 ${y} C150 ${y - amp} 250 ${y + amp} 400 ${y} S 560 ${y - amp} 620 ${y}" stroke="${i % 2 ? a : b}" stroke-width="${4 + r() * 8}" fill="none" stroke-linecap="round" opacity="${0.5 + r() * 0.5}"/>`;
            }
            break;
        }
        case "bauhaus":
        default: {
            body = `<rect width="${S}" height="${S}" fill="${a}"/>
<rect x="0" y="300" width="300" height="300" fill="${c}"/>
<circle cx="300" cy="300" r="${150 + r() * 40}" fill="${b}"/>
<path d="M300 0 A300 300 0 0 1 600 300 L300 300 Z" fill="${d}"/>
<rect x="390" y="390" width="150" height="150" fill="${a}"/>
<circle cx="150" cy="150" r="60" fill="${d}"/>`;
            break;
        }
    }
    return `<svg xmlns="http://www.w3.org/2000/svg" width="${S}" height="${S}" viewBox="0 0 ${S} ${S}"><defs>${defs}</defs>${body}<rect width="${S}" height="${S}" filter="url(#n${id})"/></svg>`;
}

/** An abstract "portrait": layered soft shapes, no faces or photos. */
function artistSvg(artist) {
    const [a, b, c, d] = artist.palette;
    const r = rng(hash(artist.name));
    const id = hash(artist.id) % 100000;
    const blobs = [a, b, c].map((col) => `<circle cx="${100 + r() * 400}" cy="${100 + r() * 400}" r="${150 + r() * 120}" fill="${col}"/>`).join("");
    const shape = r() > 0.5
        ? `<g opacity=".5" fill="#fff">${[0, 1, 2, 3].map((i) => `<path d="M${150 + i * 100} -20 L${110 + i * 100 - 60} 620 L${190 + i * 100 + 60} 620 Z" opacity="${0.12 + i * 0.05}"/>`).join("")}</g><rect y="470" width="${S}" height="130" fill="${d}" opacity=".7"/>`
        : `<g opacity=".45" fill="none" stroke="${d}" stroke-width="10">${[0, 1, 2, 3, 4].map((i) => `<circle cx="300" cy="300" r="${60 + i * 50}"/>`).join("")}</g>`;
    return `<svg xmlns="http://www.w3.org/2000/svg" width="${S}" height="${S}" viewBox="0 0 ${S} ${S}"><defs>${noise(id)}<filter id="b${id}" x="-50%" y="-50%" width="200%" height="200%"><feGaussianBlur stdDeviation="70"/></filter></defs><rect width="${S}" height="${S}" fill="${d}"/><g filter="url(#b${id})">${blobs}</g>${shape}<rect width="${S}" height="${S}" filter="url(#n${id})"/></svg>`;
}

const cache = new Map();
async function renderPng(key, svg) {
    if (!cache.has(key)) cache.set(key, await sharp(Buffer.from(svg)).png().toBuffer());
    return cache.get(key);
}

module.exports = { albumSvg, artistSvg, renderPng };
