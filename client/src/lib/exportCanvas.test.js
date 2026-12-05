import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { register } from "node:module";

// Register a minimal ESM resolve/load hook so Node can import Vite-style
// extensionless modules (./canvas, ./sketch, ../components/board/ChartElement.jsx).
const loaderSource = `
import { existsSync } from "node:fs";
import { fileURLToPath } from "node:url";

export async function resolve(specifier, context, nextResolve) {
  if (specifier.startsWith(".") && !/\\.(js|jsx|mjs|cjs|json)$/.test(specifier)) {
    const parentPath = context.parentURL ? fileURLToPath(context.parentURL) : process.cwd();
    const base = new URL(specifier, context.parentURL);
    for (const ext of [".js", ".jsx"]) {
      const candidate = new URL(base.href + ext);
      if (existsSync(fileURLToPath(candidate))) {
        return nextResolve(candidate.href, context);
      }
    }
  }
  return nextResolve(specifier, context);
}

export async function load(url, context, nextLoad) {
  if (url.endsWith(".jsx")) {
    return {
      format: "module",
      shortCircuit: true,
      source: "export default function ChartElement() { return null; }",
    };
  }
  if (url.endsWith("/lib/api.js")) {
    return {
      format: "module",
      shortCircuit: true,
      source: "export const api = {};",
    };
  }
  return nextLoad(url, context);
}
`;

register(`data:text/javascript;base64,${Buffer.from(loaderSource).toString("base64")}`);

const { buildSvgString, elementSvg, getExportSelection } = await import("./exportCanvas.js");

describe("exportCanvas", () => {
  it("buildSvgString crops tightly to a single element with PADDING=48", () => {
    const el = {
      id: "img-1",
      type: "image",
      data: { x: 9800, y: 14400, w: 360, h: 208, src: "https://example.com/a.png" },
    };

    const svg = buildSvgString([el]);
    assert.match(svg, /width="456" height="304" viewBox="9752 14352 456 304"/);
    assert.match(svg, /<image href="https:\/\/example\.com\/a\.png"/);
  });

  it("buildSvgString with multiple elements includes all of them in the bounding box", () => {
    const els = [
      { id: "r1", type: "rect", data: { x: 100, y: 200, w: 120, h: 80 } },
      { id: "r2", type: "rect", data: { x: 400, y: 500, w: 150, h: 100 } },
    ];

    const svg = buildSvgString(els);
    // Union bounds: x=100, y=200, w=450 (550-100), h=400 (600-200)
    // With PADDING=48: x=52, y=152, w=546, h=496
    assert.match(svg, /width="546" height="496" viewBox="52 152 546 496"/);
  });

  it("buildSvgString with empty array falls back to 800x600 + padding (896x696)", () => {
    const svg = buildSvgString([]);
    assert.match(svg, /width="896" height="696" viewBox="-48 -48 896 696"/);
  });

  it("elementSvg renders image, rect, text, and rotated elements properly", () => {
    const imgSvg = elementSvg({
      id: "i1",
      type: "image",
      data: { x: 10, y: 20, w: 100, h: 50, src: "data:image/png;base64,abc" },
    });
    assert.match(imgSvg, /^<image href="data:image\/png;base64,abc" x="10" y="20" width="100" height="50"/);

    const rectSvg = elementSvg({
      id: "r1",
      type: "rect",
      data: { x: 10, y: 20, w: 100, h: 50, fill: "#ff0000", stroke: "#000000" },
    });
    assert.match(rectSvg, /^<rect x="10" y="20" width="100" height="50"/);
    assert.match(rectSvg, /fill="#ff0000"/);

    const txtSvg = elementSvg({
      id: "t1",
      type: "text",
      data: { x: 10, y: 20, w: 200, text: "Hello world" },
    });
    assert.match(txtSvg, /^<text /);
    assert.match(txtSvg, /Hello world/);

    const rotatedSvg = elementSvg({
      id: "rot1",
      type: "rect",
      data: { x: 0, y: 0, w: 100, h: 60, rotation: 45 },
    });
    assert.match(rotatedSvg, /^<g transform="rotate\(45 50 30\)"><rect /);
    assert.match(rotatedSvg, /<\/g>$/);
  });

  it("selection filtering produces an SVG containing only selected elements", () => {
    const allElements = [
      { id: "el-1", type: "image", data: { x: 9800, y: 14400, w: 360, h: 208, src: "https://example.com/selected.png" } },
      { id: "el-2", type: "image", data: { x: 0, y: 0, w: 100, h: 100, src: "https://example.com/unselected.png" } },
      { id: "el-3", type: "text", data: { x: 100, y: 100, w: 200, text: "Unselected text" } },
    ];
    const selectedIds = new Set(["el-1"]);
    const selectedElements = allElements.filter((el) => selectedIds.has(el.id));

    const svg = buildSvgString(selectedElements);
    assert.match(svg, /https:\/\/example\.com\/selected\.png/);
    assert.doesNotMatch(svg, /https:\/\/example\.com\/unselected\.png/);
    assert.doesNotMatch(svg, /Unselected text/);
    assert.match(svg, /width="456" height="304" viewBox="9752 14352 456 304"/);
  });

  describe("getExportSelection", () => {
    it("includes arrows, shapes, text, and freehand drawings overlapping a selected image, preserving z-order", () => {
      const bgShape = { id: "bg-rect", type: "rect", data: { x: 80, y: 80, w: 60, h: 60 } };
      const img = { id: "img-1", type: "image", data: { x: 100, y: 100, w: 200, h: 150, src: "a.png" } };
      const arrow = { id: "arr-1", type: "arrow", data: { x1: 250, y1: 150, x2: 350, y2: 180 } };
      const text = { id: "txt-1", type: "text", data: { x: 120, y: 120, w: 100, text: "Label" } };
      const freedraw = {
        id: "pen-1",
        type: "draw",
        data: { points: [[150, 200], [220, 260]] },
      };

      const allElements = [bgShape, img, arrow, text, freedraw];
      const result = getExportSelection(allElements, ["img-1"]);

      assert.deepEqual(
        result.map((el) => el.id),
        ["bg-rect", "img-1", "arr-1", "txt-1", "pen-1"]
      );
    });

    it("excludes elements outside the selection's bounding box", () => {
      const img = { id: "img-1", type: "image", data: { x: 100, y: 100, w: 200, h: 150, src: "a.png" } };
      const inside = { id: "in-1", type: "rect", data: { x: 150, y: 150, w: 40, h: 40 } };
      const outsideRight = { id: "out-1", type: "rect", data: { x: 400, y: 100, w: 50, h: 50 } };
      const outsideAbove = { id: "out-2", type: "text", data: { x: 100, y: 10, w: 100, text: "Far" } };

      const result = getExportSelection([img, inside, outsideRight, outsideAbove], ["img-1"]);
      assert.deepEqual(
        result.map((el) => el.id),
        ["img-1", "in-1"]
      );
    });

    it("returns [] when selectedIds is empty", () => {
      const allElements = [
        { id: "r1", type: "rect", data: { x: 10, y: 10, w: 50, h: 50 } },
      ];
      assert.deepEqual(getExportSelection(allElements, []), []);
    });

    it("includes elements intersecting the combined unionBounds of a multi-element selection", () => {
      const elA = { id: "a", type: "rect", data: { x: 0, y: 0, w: 50, h: 50 } };
      const elB = { id: "b", type: "rect", data: { x: 200, y: 200, w: 50, h: 50 } };
      // Lies in the gap between elA and elB, inside unionBounds (0..250, 0..250)
      const bridge = { id: "bridge", type: "rect", data: { x: 100, y: 100, w: 40, h: 40 } };
      const outside = { id: "out", type: "rect", data: { x: 300, y: 300, w: 40, h: 40 } };

      const result = getExportSelection([elA, bridge, outside, elB], ["a", "b"]);
      assert.deepEqual(
        result.map((el) => el.id),
        ["a", "bridge", "b"]
      );
    });
  });
});
