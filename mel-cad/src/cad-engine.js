// MelCAD CAD Engine & Cleanroom Helpers Library

// Preloaded engineering and architectural blocks synthesized from cleanroom-helpers/cad-dwgs
const CAD_BLOCKS = {
  '3ft_Single_Door': {
    name: '3ft Single Door (Swing)',
    source: 'cleanroom-helpers/cad-dwgs/3ft-single-and-double-swing-doors-plan-view/3ft0in Single Door.DWG',
    entities: [
      { type: 'LINE', layer: 'DOORS', x1: 0, y1: 0, x2: 36, y2: 0, color: 4 }, // Door panel (36in = 3ft)
      { type: 'ARC', layer: 'DOORS', cx: 0, cy: 0, radius: 36, startAngle: 0, endAngle: 90, color: 4 }, // Swing arc
      { type: 'LINE', layer: 'WALLS', x1: -4, y1: -2, x2: 0, y2: -2, color: 2 }, // Left jamb
      { type: 'LINE', layer: 'WALLS', x1: 36, y1: -2, x2: 40, y2: -2, color: 2 } // Right jamb
    ]
  },
  '3ft_Double_Doors': {
    name: '3ft Double Doors (Pair)',
    source: 'cleanroom-helpers/cad-dwgs/3ft-single-and-double-swing-doors-plan-view/3ft0in Double Doors.dwg',
    entities: [
      { type: 'LINE', layer: 'DOORS', x1: 0, y1: 0, x2: 36, y2: 0, color: 4 },
      { type: 'ARC', layer: 'DOORS', cx: 0, cy: 0, radius: 36, startAngle: 0, endAngle: 90, color: 4 },
      { type: 'LINE', layer: 'DOORS', x1: 72, y1: 0, x2: 36, y2: 0, color: 4 },
      { type: 'ARC', layer: 'DOORS', cx: 72, cy: 0, radius: 36, startAngle: 90, endAngle: 180, color: 4 }
    ]
  },
  'Door_90_Frame_600': {
    name: 'Door 90 Frame 600 Wide Left',
    source: 'cleanroom-helpers/cad-dwgs/Door 90 frame 600 wide left.dwg',
    entities: [
      { type: 'LINE', layer: 'DOORS', x1: 0, y1: 0, x2: 60, y2: 0, color: 4 },
      { type: 'ARC', layer: 'DOORS', cx: 0, cy: 0, radius: 60, startAngle: 0, endAngle: 90, color: 4 },
      { type: 'LINE', layer: 'WALLS', x1: -5, y1: -5, x2: 0, y2: -5, color: 2 },
      { type: 'LINE', layer: 'WALLS', x1: 60, y1: -5, x2: 65, y2: -5, color: 2 }
    ]
  },
  'Computer_Workstation': {
    name: 'Computer Plan & Keyboard Desk',
    source: 'cleanroom-helpers/cad-dwgs/Computer_plan.dwg',
    entities: [
      // Desk
      { type: 'LWPOLYLINE', layer: 'FURNITURE', color: 3, closed: true, vertices: [
        { x: 0, y: 0 }, { x: 60, y: 0 }, { x: 60, y: 30 }, { x: 0, y: 30 }
      ]},
      // Monitor
      { type: 'LWPOLYLINE', layer: 'EQUIPMENT', color: 7, closed: true, vertices: [
        { x: 18, y: 22 }, { x: 42, y: 22 }, { x: 42, y: 26 }, { x: 18, y: 26 }
      ]},
      // Keyboard
      { type: 'LWPOLYLINE', layer: 'EQUIPMENT', color: 7, closed: true, vertices: [
        { x: 20, y: 8 }, { x: 40, y: 8 }, { x: 40, y: 15 }, { x: 20, y: 15 }
      ]}
    ]
  },
  'Compressor_Unit': {
    name: 'Mechanical Compressor Unit',
    source: 'cleanroom-helpers/cad-dwgs/Compressor.dwg',
    entities: [
      { type: 'CIRCLE', layer: 'MECHANICAL', color: 1, cx: 30, cy: 30, radius: 25 },
      { type: 'CIRCLE', layer: 'MECHANICAL', color: 1, cx: 30, cy: 30, radius: 8 },
      { type: 'LINE', layer: 'MECHANICAL', color: 1, x1: 5, y1: 30, x2: 55, y2: 30 },
      { type: 'LINE', layer: 'MECHANICAL', color: 1, x1: 30, y1: 5, x2: 30, y2: 55 },
      { type: 'TEXT', layer: 'TEXT', color: 7, x: 18, y: 62, height: 6, text: 'COMP-101' }
    ]
  },
  'PID_Centrifugal_Pump': {
    name: 'P&ID Pump Symbol',
    source: 'cleanroom-helpers/cad-dwgs/ALL_PID_SYMBOLS_SHEET.dwg',
    entities: [
      { type: 'CIRCLE', layer: 'PID', color: 6, cx: 20, cy: 20, radius: 15 },
      { type: 'LINE', layer: 'PID', color: 6, x1: 5, y1: 20, x2: 0, y2: 20 },
      { type: 'LINE', layer: 'PID', color: 6, x1: 20, y1: 35, x2: 20, y2: 45 },
      { type: 'LINE', layer: 'PID', color: 6, x1: 20, y1: 35, x2: 32, y2: 28 },
      { type: 'TEXT', layer: 'PID', color: 7, x: 12, y: -4, height: 6, text: 'P-101A' }
    ]
  },
  'Arrows': {
    name: 'North & Dimension Arrows',
    source: 'cleanroom-helpers/cad-dwgs/Arrows.dwg',
    entities: [
      { type: 'LINE', layer: 'SYMBOLS', color: 4, x1: 0, y1: 0, x2: 0, y2: 40 },
      { type: 'LWPOLYLINE', layer: 'SYMBOLS', color: 4, closed: true, vertices: [
        { x: -6, y: 30 }, { x: 0, y: 45 }, { x: 6, y: 30 }, { x: 0, y: 34 }
      ]},
      { type: 'TEXT', layer: 'SYMBOLS', color: 7, x: -3, y: 50, height: 8, text: 'N' }
    ]
  },
  'Storage': {
    name: 'Storage Rack Unit',
    source: 'cleanroom-helpers/cad-dwgs/Storage.dwg',
    entities: [
      { type: 'LWPOLYLINE', layer: 'FURNITURE', color: 3, closed: true, vertices: [
        { x: 0, y: 0 }, { x: 48, y: 0 }, { x: 48, y: 24 }, { x: 0, y: 24 }
      ]},
      { type: 'LINE', layer: 'FURNITURE', color: 3, x1: 12, y1: 0, x2: 12, y2: 24 },
      { type: 'LINE', layer: 'FURNITURE', color: 3, x1: 24, y1: 0, x2: 24, y2: 24 },
      { type: 'LINE', layer: 'FURNITURE', color: 3, x1: 36, y1: 0, x2: 36, y2: 24 },
      { type: 'TEXT', layer: 'FURNITURE', color: 7, x: 14, y: 10, height: 5, text: 'STORAGE' }
    ]
  },
  'Keyboard': {
    name: 'Computer Keyboard Detail',
    source: 'cleanroom-helpers/cad-dwgs/keyboard.dwg',
    entities: [
      { type: 'LWPOLYLINE', layer: 'EQUIPMENT', color: 7, closed: true, vertices: [
        { x: 0, y: 0 }, { x: 18, y: 0 }, { x: 18, y: 6 }, { x: 0, y: 6 }
      ]},
      { type: 'LINE', layer: 'EQUIPMENT', color: 7, x1: 2, y1: 1.5, x2: 16, y2: 1.5 },
      { type: 'LINE', layer: 'EQUIPMENT', color: 7, x1: 2, y1: 3, x2: 16, y2: 3 },
      { type: 'LINE', layer: 'EQUIPMENT', color: 7, x1: 2, y1: 4.5, x2: 16, y2: 4.5 }
    ]
  },
  'HC_Vanity': {
    name: 'ADA Accessible Vanity Detail',
    source: 'cleanroom-helpers/cad-dwgs/HC Vanity Detail 1.dwg',
    entities: [
      { type: 'LWPOLYLINE', layer: 'PLUMBING', color: 4, closed: true, vertices: [
        { x: 0, y: 0 }, { x: 36, y: 0 }, { x: 36, y: 22 }, { x: 0, y: 22 }
      ]},
      { type: 'CIRCLE', layer: 'PLUMBING', color: 4, cx: 18, cy: 11, radius: 7 },
      { type: 'CIRCLE', layer: 'PLUMBING', color: 4, cx: 18, cy: 11, radius: 1.5 }
    ]
  },
  'Brick_Veneer': {
    name: 'Brick Veneer Wall Section',
    source: 'cleanroom-helpers/cad-dwgs/Brick Veneer Wall @ Slab.dwg',
    entities: [
      { type: 'LINE', layer: 'WALLS', color: 1, x1: 0, y1: 0, x2: 0, y2: 96 },
      { type: 'LINE', layer: 'WALLS', color: 1, x1: 4, y1: 0, x2: 4, y2: 96 },
      { type: 'LINE', layer: 'WALLS', color: 2, x1: 5, y1: 0, x2: 5, y2: 96 },
      { type: 'LINE', layer: 'WALLS', color: 2, x1: 9, y1: 0, x2: 9, y2: 96 },
      { type: 'TEXT', layer: 'WALLS', color: 7, x: 12, y: 48, height: 4, text: 'BRICK VENEER @ SLAB' }
    ]
  },
  'APA_Panel_Wall': {
    name: 'APA Panel Sheathing Isometric',
    source: 'cleanroom-helpers/cad-dwgs/APA Panel Wall Sheathing Detail (Iso).dwg',
    entities: [
      { type: 'LWPOLYLINE', layer: 'WALLS', color: 2, closed: true, vertices: [
        { x: 0, y: 0 }, { x: 48, y: 24 }, { x: 48, y: 120 }, { x: 0, y: 96 }
      ]},
      { type: 'LINE', layer: 'WALLS', color: 2, x1: 16, y1: 8, x2: 16, y2: 104 },
      { type: 'LINE', layer: 'WALLS', color: 2, x1: 32, y1: 16, x2: 32, y2: 112 },
      { type: 'TEXT', layer: 'WALLS', color: 7, x: 8, y: 50, height: 5, text: 'APA SHEATHING' }
    ]
  }
};

class CadEngine {
  static distance(x1, y1, x2, y2) {
    return Math.hypot(x2 - x1, y2 - y1);
  }

  static angleDeg(x1, y1, x2, y2) {
    let a = Math.atan2(y2 - y1, x2 - x1) * (180 / Math.PI);
    if (a < 0) a += 360;
    return a;
  }

  static boundingBox(entities) {
    if (!entities || entities.length === 0) {
      return { minX: -100, minY: -100, maxX: 100, maxY: 100, width: 200, height: 200 };
    }

    let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
    for (const ent of entities) {
      if (ent.type === 'LINE' || ent.type === 'DIMENSION') {
        minX = Math.min(minX, ent.x1, ent.x2);
        minY = Math.min(minY, ent.y1, ent.y2);
        maxX = Math.max(maxX, ent.x1, ent.x2);
        maxY = Math.max(maxY, ent.y1, ent.y2);
      } else if (ent.type === 'CIRCLE' || ent.type === 'ARC') {
        minX = Math.min(minX, ent.cx - ent.radius);
        minY = Math.min(minY, ent.cy - ent.radius);
        maxX = Math.max(maxX, ent.cx + ent.radius);
        maxY = Math.max(maxY, ent.cy + ent.radius);
      } else if (ent.type === 'LWPOLYLINE' && ent.vertices) {
        for (const v of ent.vertices) {
          minX = Math.min(minX, v.x);
          minY = Math.min(minY, v.y);
          maxX = Math.max(maxX, v.x);
          maxY = Math.max(maxY, v.y);
        }
      } else if (ent.type === 'TEXT') {
        // Estimate the text extent from its longest line (monospace-ish advance of 0.6em)
        const h = ent.height || 10;
        const rows = String(ent.text == null ? '' : ent.text).split(/\r?\n/);
        const w = Math.max(1, ...rows.map(r => r.length)) * h * 0.6;
        minX = Math.min(minX, ent.x);
        minY = Math.min(minY, ent.y - (rows.length - 1) * h * 1.2);
        maxX = Math.max(maxX, ent.x + w);
        maxY = Math.max(maxY, ent.y + h);
      } else if (ent.type === 'POINT') {
        minX = Math.min(minX, ent.x);
        minY = Math.min(minY, ent.y);
        maxX = Math.max(maxX, ent.x);
        maxY = Math.max(maxY, ent.y);
      } else if (ent.type === 'IMAGE') {
        minX = Math.min(minX, ent.x || 0);
        minY = Math.min(minY, ent.y || 0);
        maxX = Math.max(maxX, (ent.x || 0) + (ent.width || 100));
        maxY = Math.max(maxY, (ent.y || 0) + (ent.height || 100));
      }
    }

    if (!isFinite(minX)) {
      return { minX: 0, minY: 0, maxX: 100, maxY: 100, width: 100, height: 100 };
    }

    return {
      minX, minY, maxX, maxY,
      width: Math.max(1, maxX - minX),
      height: Math.max(1, maxY - minY)
    };
  }

  static escapeXml(str) {
    return String(str == null ? '' : str)
      .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;').replace(/'/g, '&apos;');
  }

  // Counter-clockwise sweep from startAngle to endAngle in degrees, in (0, 360].
  static arcSweep(startAngle, endAngle) {
    let sweep = (endAngle - startAngle) % 360;
    if (sweep <= 0) sweep += 360;
    return sweep;
  }

  // options.layers: [{ name, color, hexColor, visible }] used for BYLAYER colours and visibility.
  static exportSvg(entities, width = 800, height = 600, options = {}) {
    const layerTable = new Map();
    for (const l of (options.layers || [])) layerTable.set(l.name, l);
    const aciMap = (typeof ACI_TO_HEX !== 'undefined') ? ACI_TO_HEX
      : (typeof require === 'function' ? require('./dxf').ACI_TO_HEX : {});
    const resolveColor = (ent) => {
      if (ent.hexColor) return ent.hexColor;
      if (ent.color && aciMap[ent.color]) return aciMap[ent.color];
      const layer = layerTable.get(ent.layer);
      if (layer) {
        if (layer.hexColor) return layer.hexColor;
        if (layer.color && aciMap[layer.color]) return aciMap[layer.color];
      }
      return '#38BDF8';
    };

    const visible = (entities || []).filter((ent) => {
      const layer = layerTable.get(ent.layer);
      return !(layer && layer.visible === false);
    });

    const bbox = CadEngine.boundingBox(visible);
    const pad = Math.max(bbox.width, bbox.height) * 0.1;
    const viewBox = `${bbox.minX - pad} ${-(bbox.maxY + pad)} ${bbox.width + pad * 2} ${bbox.height + pad * 2}`;
    const ve = ' vector-effect="non-scaling-stroke"';

    let svg = `<?xml version="1.0" encoding="UTF-8"?>\n`;
    svg += `<svg xmlns="http://www.w3.org/2000/svg" viewBox="${viewBox}" width="${width}" height="${height}" style="background:#1e1e1e;">\n`;
    svg += `  <g transform="scale(1, -1)">\n`; // Invert Y to match CAD coordinates

    const text = (x, y, size, color, str) => {
      const lines = String(str == null ? '' : str).split(/\r?\n/);
      let out = `    <text transform="translate(${x} ${y}) scale(1 -1)" x="0" y="0" font-size="${size}" fill="${color}" font-family="monospace">`;
      lines.forEach((ln, i) => {
        out += `<tspan x="0" dy="${i === 0 ? 0 : size * 1.2}">${CadEngine.escapeXml(ln)}</tspan>`;
      });
      return out + `</text>\n`;
    };

    for (const ent of visible) {
      const color = resolveColor(ent);
      if (ent.type === 'LINE') {
        svg += `    <line x1="${ent.x1}" y1="${ent.y1}" x2="${ent.x2}" y2="${ent.y2}" stroke="${color}" stroke-width="1.5"${ve}/>\n`;
      } else if (ent.type === 'CIRCLE') {
        svg += `    <circle cx="${ent.cx}" cy="${ent.cy}" r="${ent.radius}" stroke="${color}" stroke-width="1.5" fill="none"${ve}/>\n`;
      } else if (ent.type === 'ARC') {
        const sweep = CadEngine.arcSweep(ent.startAngle, ent.endAngle);
        const startRad = (ent.startAngle * Math.PI) / 180;
        const endRad = ((ent.startAngle + sweep) * Math.PI) / 180;
        const sx = ent.cx + ent.radius * Math.cos(startRad);
        const sy = ent.cy + ent.radius * Math.sin(startRad);
        const ex = ent.cx + ent.radius * Math.cos(endRad);
        const ey = ent.cy + ent.radius * Math.sin(endRad);
        if (sweep >= 360) {
          svg += `    <circle cx="${ent.cx}" cy="${ent.cy}" r="${ent.radius}" stroke="${color}" stroke-width="1.5" fill="none"${ve}/>\n`;
        } else {
          const largeArc = sweep > 180 ? 1 : 0;
          svg += `    <path d="M ${sx} ${sy} A ${ent.radius} ${ent.radius} 0 ${largeArc} 1 ${ex} ${ey}" stroke="${color}" stroke-width="1.5" fill="none"${ve}/>\n`;
        }
      } else if (ent.type === 'LWPOLYLINE' && ent.vertices) {
        const pts = ent.vertices.map(v => `${v.x},${v.y}`).join(' ');
        const tag = ent.closed ? 'polygon' : 'polyline';
        svg += `    <${tag} points="${pts}" stroke="${color}" stroke-width="1.5" fill="none"${ve}/>\n`;
      } else if (ent.type === 'TEXT') {
        svg += text(ent.x, ent.y, ent.height || 10, color, ent.text);
      } else if (ent.type === 'DIMENSION') {
        svg += `    <line x1="${ent.x1}" y1="${ent.y1}" x2="${ent.x2}" y2="${ent.y2}" stroke="${color}" stroke-width="1"${ve}/>\n`;
        const label = ent.text || CadEngine.distance(ent.x1, ent.y1, ent.x2, ent.y2).toFixed(2);
        svg += text((ent.x1 + ent.x2) / 2, (ent.y1 + ent.y2) / 2, 8, color, label);
      } else if (ent.type === 'POINT') {
        svg += `    <circle cx="${ent.x}" cy="${ent.y}" r="1.5" fill="${color}"/>\n`;
      }
    }

    svg += `  </g>\n`;
    svg += `</svg>`;
    return svg;
  }
}

if (typeof module !== 'undefined' && module.exports) {
  module.exports = { CadEngine, CAD_BLOCKS };
}
