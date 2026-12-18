// MelCAD Standard AutoCAD DXF Reader & Writer

// AutoCAD Color Index (ACI) to RGB Hex map
const ACI_TO_HEX = {
  1: '#FF0000', // Red
  2: '#FFFF00', // Yellow
  3: '#00FF00', // Green
  4: '#00FFFF', // Cyan
  5: '#0000FF', // Blue
  6: '#FF00FF', // Magenta
  7: '#FFFFFF', // White / Black
  8: '#808080', // Dark Gray
  9: '#C0C0C0'  // Light Gray
};

const HEX_TO_ACI = {
  '#ff0000': 1,
  '#ffff00': 2,
  '#00ff00': 3,
  '#00ffff': 4,
  '#0000ff': 5,
  '#ff00ff': 6,
  '#ffffff': 7,
  '#000000': 7,
  '#808080': 8
};

// Reduce MTEXT inline formatting to plain text.
function cleanMText(text, isMText) {
  if (!isMText) return text.replace(/\\P/g, '\n').replace(/%%[dD]/g, '\u00B0').replace(/%%[pP]/g, '\u00B1').replace(/%%[cC]/g, '\u2205');
  return text
    .replace(/\\P/g, '\n')                       // paragraph break
    .replace(/\\[fF][^;]*;/g, '')               // font change
    .replace(/\\[CcHhWwQqTtAa][^;]*;/g, '')     // colour / height / width / oblique / tracking / align
    .replace(/\\[LlOoKk]/g, '')                  // underline / overline / strike toggles
    .replace(/\\S([^^;]*)\^([^;]*);/g, '$1/$2')   // stacked fractions
    .replace(/\\~/g, '\u00A0')
    .replace(/\\([\\{}])/g, '$1')
    .replace(/[{}]/g, '')
    .replace(/%%[dD]/g, '\u00B0').replace(/%%[pP]/g, '\u00B1').replace(/%%[cC]/g, '\u2205');
}

class DxfDocument {
  constructor(options = {}) {
    this.layers = options.layers || [
      { name: '0', color: 7, linetype: 'CONTINUOUS', visible: true, locked: false },
      { name: 'WALLS', color: 2, linetype: 'CONTINUOUS', visible: true, locked: false },
      { name: 'DOORS', color: 4, linetype: 'CONTINUOUS', visible: true, locked: false },
      { name: 'DIMENSIONS', color: 1, linetype: 'CONTINUOUS', visible: true, locked: false }
    ];
    this.entities = options.entities || [];
  }

  // Generate standard AutoCAD ASCII DXF
  toDxf() {
    let out = '';
    function line(code, val) {
      out += `${code}\n${val}\n`;
    }

    // SECTION HEADER
    line(0, 'SECTION');
    line(2, 'HEADER');
    line(9, '$ACADVER');
    line(1, 'AC1015'); // AutoCAD 2000 format
    line(9, '$INSUNITS');
    line(70, 1); // 1 = Inches, 4 = Millimeters
    line(0, 'ENDSEC');

    // SECTION TABLES
    line(0, 'SECTION');
    line(2, 'TABLES');

    // LAYER TABLE
    line(0, 'TABLE');
    line(2, 'LAYER');
    line(70, this.layers.length);
    for (const l of this.layers) {
      line(0, 'LAYER');
      line(100, 'AcDbSymbolTableRecord');
      line(100, 'AcDbLayerTableRecord');
      line(2, l.name);
      line(70, (l.locked ? 4 : 0));
      // A negative colour number marks a layer that is switched off
      line(62, (l.visible === false ? -1 : 1) * (Math.abs(l.color) || 7));
      line(6, l.linetype || 'CONTINUOUS');
    }
    line(0, 'ENDTAB');

    line(0, 'ENDSEC');

    // SECTION ENTITIES
    line(0, 'SECTION');
    line(2, 'ENTITIES');

    for (const ent of this.entities) {
      if (ent.type === 'LINE') {
        line(0, 'LINE');
        line(100, 'AcDbEntity');
        line(8, ent.layer || '0');
        if (ent.color) line(62, ent.color);
        line(100, 'AcDbLine');
        line(10, ent.x1.toFixed(4));
        line(20, ent.y1.toFixed(4));
        line(30, 0.0);
        line(11, ent.x2.toFixed(4));
        line(21, ent.y2.toFixed(4));
        line(31, 0.0);
      } else if (ent.type === 'CIRCLE') {
        line(0, 'CIRCLE');
        line(100, 'AcDbEntity');
        line(8, ent.layer || '0');
        if (ent.color) line(62, ent.color);
        line(100, 'AcDbCircle');
        line(10, ent.cx.toFixed(4));
        line(20, ent.cy.toFixed(4));
        line(30, 0.0);
        line(40, ent.radius.toFixed(4));
      } else if (ent.type === 'ARC') {
        line(0, 'ARC');
        line(100, 'AcDbEntity');
        line(8, ent.layer || '0');
        if (ent.color) line(62, ent.color);
        line(100, 'AcDbCircle');
        line(10, ent.cx.toFixed(4));
        line(20, ent.cy.toFixed(4));
        line(30, 0.0);
        line(40, ent.radius.toFixed(4));
        line(100, 'AcDbArc');
        line(50, ent.startAngle.toFixed(4));
        line(51, ent.endAngle.toFixed(4));
      } else if (ent.type === 'LWPOLYLINE') {
        line(0, 'LWPOLYLINE');
        line(100, 'AcDbEntity');
        line(8, ent.layer || '0');
        if (ent.color) line(62, ent.color);
        line(100, 'AcDbPolyline');
        line(90, ent.vertices.length);
        line(70, ent.closed ? 1 : 0);
        for (const v of ent.vertices) {
          line(10, v.x.toFixed(4));
          line(20, v.y.toFixed(4));
        }
      } else if (ent.type === 'TEXT') {
        line(0, 'TEXT');
        line(100, 'AcDbEntity');
        line(8, ent.layer || '0');
        if (ent.color) line(62, ent.color);
        line(100, 'AcDbText');
        line(10, ent.x.toFixed(4));
        line(20, ent.y.toFixed(4));
        line(30, 0.0);
        line(40, (ent.height || 12).toFixed(4));
        // Newlines cannot appear in a TEXT value line; encode them as MTEXT paragraph breaks
        line(1, String(ent.text == null ? '' : ent.text).replace(/\r?\n/g, '\\P'));
        line(100, 'AcDbText');
      } else if (ent.type === 'DIMENSION') {
        line(0, 'DIMENSION');
        line(8, ent.layer || 'DIMENSIONS');
        line(70, 0); // Linear dimension
        line(10, ent.x1.toFixed(4));
        line(20, ent.y1.toFixed(4));
        line(11, ent.x2.toFixed(4));
        line(21, ent.y2.toFixed(4));
        line(1, ent.text || '');
      }
    }

    line(0, 'ENDSEC');
    line(0, 'EOF');

    return out;
  }

  // Parse ASCII DXF string
  static parse(dxfText) {
    // Robust line tokenizer: handles CRLF, blank lines, comments (group 999)
    const rawLines = dxfText.split(/\r?\n/);
    const pairs = [];
    let curCode = null;
    for (let j = 0; j < rawLines.length; j++) {
      const rawLine = rawLines[j];
      const line = rawLine.trim();
      if (curCode === null) {
        if (!line) continue;
        const codeNum = parseInt(line, 10);
        if (isNaN(codeNum)) continue;
        curCode = codeNum;
      } else {
        if (curCode === 999) {
          curCode = null;
          continue;
        }
        // Values are data: keep leading/trailing spaces, drop only the line terminator
        // (only free-text groups 1 and 3 keep their surrounding whitespace)
        pairs.push({ code: curCode, val: (curCode === 1 || curCode === 3) ? rawLine.replace(/\r$/, '') : line });
        curCode = null;
      }
    }

    const layers = [];
    const entities = [];
    let pIdx = 0;
    // Entities inside BLOCKS (and other sections) are definitions, not model geometry.
    let section = null;

    while (pIdx < pairs.length) {
      const { code, val } = pairs[pIdx];
      pIdx++;

      if (code === 0 && val === 'EOF') break;
      if (code === 0 && val === 'SECTION') {
        section = (pairs[pIdx] && pairs[pIdx].code === 2) ? pairs[pIdx].val.toUpperCase() : null;
        continue;
      }
      if (code === 0 && val === 'ENDSEC') { section = null; continue; }
      const inModelSpace = section === null || section === 'ENTITIES';

      if (code === 0 && val === 'LAYER') {
        const layer = { name: '0', color: 7, linetype: 'CONTINUOUS', visible: true, locked: false };
        while (pIdx < pairs.length) {
          if (pairs[pIdx].code === 0) break;
          const { code: lCode, val: lVal } = pairs[pIdx];
          pIdx++;
          if (lCode === 2) layer.name = lVal;
          if (lCode === 62) {
            const c = parseInt(lVal, 10);
            if (!isNaN(c)) {
              if (c < 0) layer.visible = false; // negative colour = layer off
              layer.color = Math.abs(c) || 7;
            }
          }
          if (lCode === 6) layer.linetype = lVal;
          if (lCode === 70) {
            const flags = parseInt(lVal, 10) || 0;
            if (flags & 1) layer.visible = false; // frozen
            if (flags & 4) layer.locked = true;
          }
        }
        layers.push(layer);
      } else if (code === 0 && val === 'POLYLINE' && inModelSpace) {
        const ent = { type: 'LWPOLYLINE', layer: '0', color: null, closed: false, vertices: [] };
        while (pIdx < pairs.length) {
          if (pairs[pIdx].code === 0) {
            const nextType = pairs[pIdx].val;
            if (nextType === 'VERTEX') {
              pIdx++;
              let vx = 0, vy = 0;
              while (pIdx < pairs.length && pairs[pIdx].code !== 0) {
                const { code: vc, val: vv } = pairs[pIdx];
                pIdx++;
                if (vc === 10) vx = parseFloat(vv);
                if (vc === 20) vy = parseFloat(vv);
              }
              ent.vertices.push({ x: vx, y: vy });
            } else if (nextType === 'SEQEND') {
              pIdx++;
              while (pIdx < pairs.length && pairs[pIdx].code !== 0) pIdx++;
              break;
            } else {
              break;
            }
          } else {
            const { code: eCode, val: eVal } = pairs[pIdx];
            pIdx++;
            if (eCode === 8) ent.layer = eVal;
            if (eCode === 62) ent.color = parseInt(eVal, 10);
            if (eCode === 70) ent.closed = (parseInt(eVal, 10) & 1) === 1;
          }
        }
        entities.push(ent);
      } else if (code === 0 && inModelSpace && (val === 'LINE' || val === 'CIRCLE' || val === 'ARC' || val === 'LWPOLYLINE' || val === 'TEXT' || val === 'MTEXT' || val === 'DIMENSION' || val === 'POINT' || val === 'SOLID' || val === 'ELLIPSE')) {
        const entType = (val === 'MTEXT') ? 'TEXT' : val;
        const ent = { type: entType, layer: '0', color: null };
        const vertices = [];
        let curX = 0, curY = 0;
        let p1 = { x: 0, y: 0 }, p2 = { x: 0, y: 0 }, p3 = { x: 0, y: 0 }, p4 = null;

        while (pIdx < pairs.length) {
          if (pairs[pIdx].code === 0) break;
          const { code: eCode, val: eVal } = pairs[pIdx];
          pIdx++;

          if (eCode === 8) ent.layer = eVal;
          if (eCode === 62) ent.color = parseInt(eVal, 10);

          if (entType === 'LINE') {
            if (eCode === 10) ent.x1 = parseFloat(eVal);
            if (eCode === 20) ent.y1 = parseFloat(eVal);
            if (eCode === 11) ent.x2 = parseFloat(eVal);
            if (eCode === 21) ent.y2 = parseFloat(eVal);
          } else if (entType === 'CIRCLE') {
            if (eCode === 10) ent.cx = parseFloat(eVal);
            if (eCode === 20) ent.cy = parseFloat(eVal);
            if (eCode === 40) ent.radius = parseFloat(eVal);
          } else if (entType === 'ARC') {
            if (eCode === 10) ent.cx = parseFloat(eVal);
            if (eCode === 20) ent.cy = parseFloat(eVal);
            if (eCode === 40) ent.radius = parseFloat(eVal);
            if (eCode === 50) ent.startAngle = parseFloat(eVal);
            if (eCode === 51) ent.endAngle = parseFloat(eVal);
          } else if (entType === 'LWPOLYLINE') {
            if (eCode === 10) curX = parseFloat(eVal);
            if (eCode === 20) {
              curY = parseFloat(eVal);
              vertices.push({ x: curX, y: curY });
            }
            if (eCode === 70) ent.closed = (parseInt(eVal, 10) & 1) === 1;
          } else if (entType === 'TEXT') {
            if (eCode === 10) ent.x = parseFloat(eVal);
            if (eCode === 20) ent.y = parseFloat(eVal);
            if (eCode === 40) ent.height = parseFloat(eVal);
            // Group 3 carries leading 250-char chunks of long MTEXT; group 1 is the final chunk
            if (eCode === 3 || eCode === 1) ent.text = (ent.text || '') + eVal;
          } else if (entType === 'DIMENSION') {
            if (eCode === 10) ent.x1 = parseFloat(eVal);
            if (eCode === 20) ent.y1 = parseFloat(eVal);
            if (eCode === 11) ent.x2 = parseFloat(eVal);
            if (eCode === 21) ent.y2 = parseFloat(eVal);
            if (eCode === 1) ent.text = eVal;
          } else if (entType === 'POINT') {
            if (eCode === 10) ent.x = parseFloat(eVal);
            if (eCode === 20) ent.y = parseFloat(eVal);
          } else if (entType === 'SOLID') {
            if (eCode === 10) p1.x = parseFloat(eVal);
            if (eCode === 20) p1.y = parseFloat(eVal);
            if (eCode === 11) p2.x = parseFloat(eVal);
            if (eCode === 21) p2.y = parseFloat(eVal);
            if (eCode === 12) p3.x = parseFloat(eVal);
            if (eCode === 22) p3.y = parseFloat(eVal);
            if (eCode === 13) { p4 = p4 || { x: 0, y: 0 }; p4.x = parseFloat(eVal); }
            if (eCode === 23) { p4 = p4 || { x: 0, y: 0 }; p4.y = parseFloat(eVal); }
          } else if (entType === 'ELLIPSE') {
            if (eCode === 10) ent.cx = parseFloat(eVal);
            if (eCode === 20) ent.cy = parseFloat(eVal);
            if (eCode === 11) ent.majorX = parseFloat(eVal);
            if (eCode === 21) ent.majorY = parseFloat(eVal);
            if (eCode === 40) ent.ratio = parseFloat(eVal);
            if (eCode === 41) ent.ellStart = parseFloat(eVal);
            if (eCode === 42) ent.ellEnd = parseFloat(eVal);
          }
        }

        if (entType === 'LWPOLYLINE') {
          ent.vertices = vertices;
          entities.push(ent);
        } else if (entType === 'TEXT') {
          if (ent.text !== undefined) ent.text = cleanMText(ent.text, val === 'MTEXT');
          entities.push(ent);
        } else if (entType === 'SOLID') {
          // DXF stores SOLID corners in "bow-tie" order: p1, p2, p4, p3. A missing 4th corner equals the 3rd.
          ent.type = 'LWPOLYLINE';
          ent.closed = true;
          ent.vertices = p4 ? [p1, p2, p4, p3] : [p1, p2, p3];
          entities.push(ent);
        } else if (entType === 'ELLIPSE') {
          // Approximate with a polyline: centre + major-axis vector, minor/major ratio, parameter range
          const mx = ent.majorX === undefined ? 1 : ent.majorX;
          const my = ent.majorY || 0;
          const ratio = ent.ratio === undefined ? 0.5 : ent.ratio;
          const t0 = ent.ellStart === undefined ? 0 : ent.ellStart;
          let t1 = ent.ellEnd === undefined ? Math.PI * 2 : ent.ellEnd;
          if (t1 <= t0) t1 += Math.PI * 2;
          const full = Math.abs((t1 - t0) - Math.PI * 2) < 1e-9;
          const segs = 64;
          const pts = [];
          for (let i = 0; i <= segs; i++) {
            if (full && i === segs) break;
            const t = t0 + (t1 - t0) * (i / segs);
            const ct = Math.cos(t), st = Math.sin(t);
            pts.push({
              x: (ent.cx || 0) + mx * ct - my * ratio * st,
              y: (ent.cy || 0) + my * ct + mx * ratio * st
            });
          }
          const out = { type: 'LWPOLYLINE', layer: ent.layer, color: ent.color, closed: full, vertices: pts };
          entities.push(out);
        } else {
          entities.push(ent);
        }
      }
    }

    return new DxfDocument({
      layers: layers.length ? layers : [{ name: '0', color: 7, linetype: 'CONTINUOUS' }],
      entities
    });
  }
}

if (typeof module !== 'undefined' && module.exports) {
  module.exports = { DxfDocument, ACI_TO_HEX, HEX_TO_ACI };
}
