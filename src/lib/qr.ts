import { toSVG } from "bwip-js/node";

/**
 * QR codes for booking passes (GC-XXXXX) and member passes (GM-00042).
 * Rendered on the server as inline SVG: crisp at any size, prints well, and
 * the door scanner reads it off a phone screen from any angle. BWIPP's
 * default error correction (level M) survives a smudge or a cracked screen.
 */
export function qrSvg(text: string, opts: { color?: string } = {}): string {
  const svg = toSVG({
    bcid: "qrcode",
    text,
    scale: 4,
    paddingwidth: 2, // quiet zone: scanners need it
    paddingheight: 2,
    barcolor: (opts.color ?? "#2a0110").replace("#", ""),
  });
  return svg.replace("<svg ", `<svg role="img" aria-label="QR code ${text}" width="100%" height="100%" `);
}
