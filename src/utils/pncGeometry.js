/**
 * Cabinet Vision .PNC XML Outline Geometry Parser
 * Converts Parts.Outline and PartOperations.Outline (<template><geometry><entity ...>)
 * into closed SVG path strings in part-local (0..Width, 0..Length) coordinates.
 */

const EPS = 0.015;

function readTagNumber(block, tagName) {
  const match = block.match(new RegExp(`<${tagName}>([\\s\\S]*?)<\\/${tagName}>`, 'i'));
  if (!match) return { x: 0, y: 0 };
  const inner = match[1];
  const xMatch = inner.match(/<x>([^<]+)<\/x>/i);
  const yMatch = inner.match(/<y>([^<]+)<\/y>/i);
  return {
    x: xMatch ? parseFloat(xMatch[1]) || 0 : 0,
    y: yMatch ? parseFloat(yMatch[1]) || 0 : 0,
  };
}

/**
 * Parse <entity type="line2d" | "arc2d"> elements from a CV XML outline string.
 */
export function parseOutlineEntities(xmlStr) {
  if (!xmlStr || typeof xmlStr !== 'string') return [];
  const entities = [];
  const entityRegex = /<entity\b([^>]*)>([\s\S]*?)<\/entity>/gi;
  let match;

  while ((match = entityRegex.exec(xmlStr)) !== null) {
    const attrs = match[1];
    const body = match[2];
    const typeMatch = attrs.match(/type="([^"]+)"/i);
    const type = typeMatch ? typeMatch[1].toLowerCase() : 'line2d';
    if (type !== 'line2d' && type !== 'arc2d') continue;

    const begin = readTagNumber(body, 'begin');
    const end = readTagNumber(body, 'end');
    const seg = { type, begin, end };

    if (type === 'arc2d') {
      seg.arc = readTagNumber(body, 'arc');
    }
    entities.push(seg);
  }

  return entities;
}

function pointsClose(a, b, tol = EPS) {
  return Math.hypot(a.x - b.x, a.y - b.y) <= tol;
}

function dist(a, b) {
  return Math.hypot(a.x - b.x, a.y - b.y);
}

/**
 * Chain unordered 2D boundary entities into ordered continuous loops.
 */
export function buildOrderedLoops(segments) {
  if (!segments || segments.length === 0) return [];
  const remaining = segments.map((s) => ({ ...s }));
  const loops = [];

  while (remaining.length > 0) {
    const seed = remaining.shift();
    const loop = [{ ...seed }];
    const loopStart = seed.begin;
    let curEnd = seed.end;

    let guard = 0;
    while (!pointsClose(curEnd, loopStart) && remaining.length > 0 && guard < 1000) {
      guard++;
      let bestIdx = -1;
      let bestDist = Infinity;
      let reversed = false;

      for (let i = 0; i < remaining.length; i++) {
        const cand = remaining[i];
        const dBegin = dist(curEnd, cand.begin);
        if (dBegin < bestDist) {
          bestDist = dBegin;
          bestIdx = i;
          reversed = false;
        }
        const dEnd = dist(curEnd, cand.end);
        if (dEnd < bestDist) {
          bestDist = dEnd;
          bestIdx = i;
          reversed = true;
        }
      }

      if (bestIdx === -1 || bestDist > 0.25) break;

      const [nextSeg] = remaining.splice(bestIdx, 1);
      if (reversed) {
        loop.push({
          type: nextSeg.type,
          begin: nextSeg.end,
          end: nextSeg.begin,
          arc: nextSeg.arc,
        });
        curEnd = nextSeg.begin;
      } else {
        loop.push({ ...nextSeg });
        curEnd = nextSeg.end;
      }
    }

    loops.push(loop);
  }

  return loops;
}

function transformPoint(pt, posX = 0, posY = 0, rotXDeg = 0, rotYDeg = 0, rotZDeg = 0) {
  let x = pt.x;
  let y = pt.y;
  let z = 0;

  if (rotXDeg) {
    const rx = (rotXDeg * Math.PI) / 180;
    const cosX = Math.cos(rx);
    const sinX = Math.sin(rx);
    const y1 = y * cosX - z * sinX;
    const z1 = y * sinX + z * cosX;
    y = y1;
    z = z1;
  }

  if (rotYDeg) {
    const ry = (rotYDeg * Math.PI) / 180;
    const cosY = Math.cos(ry);
    const sinY = Math.sin(ry);
    const x2 = x * cosY + z * sinY;
    const z2 = -x * sinY + z * cosY;
    x = x2;
    z = z2;
  }

  if (rotZDeg) {
    const rz = (rotZDeg * Math.PI) / 180;
    const cosZ = Math.cos(rz);
    const sinZ = Math.sin(rz);
    const x3 = x * cosZ - y * sinZ;
    const y3 = x * sinZ + y * cosZ;
    x = x3;
    y = y3;
  }

  return {
    x: x + posX,
    y: y + posY,
  };
}

function fmt(n) {
  return Number(n.toFixed(4));
}

/**
 * Convert a 3-point circular arc (p1 -> mid -> p2) into an SVG Arc command.
 */
function arcThroughPointToSvg(p1, mid, p2) {
  const x1 = p1.x;
  const y1 = p1.y;
  const xm = mid.x;
  const ym = mid.y;
  const x2 = p2.x;
  const y2 = p2.y;

  const denom = 2 * (x1 * (ym - y2) + xm * (y2 - y1) + x2 * (y1 - ym));
  if (Math.abs(denom) < 1e-7) {
    return `L ${fmt(x2)} ${fmt(y2)}`;
  }

  const s1 = x1 * x1 + y1 * y1;
  const sm = xm * xm + ym * ym;
  const s2 = x2 * x2 + y2 * y2;

  const cx = (s1 * (ym - y2) + sm * (y2 - y1) + s2 * (y1 - ym)) / denom;
  const cy = (s1 * (x2 - xm) + sm * (x1 - x2) + s2 * (xm - x1)) / denom;
  const r = Math.hypot(x1 - cx, y1 - cy);

  if (!isFinite(r) || r <= 0 || r > 5000) {
    return `L ${fmt(x2)} ${fmt(y2)}`;
  }

  const crossMid = (xm - x1) * (y2 - y1) - (ym - y1) * (x2 - x1);
  const crossCenter = (cx - x1) * (y2 - y1) - (cy - y1) * (x2 - x1);
  const sweepFlag = crossMid > 0 ? 1 : 0;
  const largeArcFlag = crossMid * crossCenter > 1e-6 ? 1 : 0;

  return `A ${fmt(r)} ${fmt(r)} 0 ${largeArcFlag} ${sweepFlag} ${fmt(x2)} ${fmt(y2)}`;
}

/**
 * Convert a Cabinet Vision XML outline string into an SVG path string (`d`).
 */
export function outlineXmlToSvgPath(xmlStr, posX = 0, posY = 0, rotXDeg = 0, rotYDeg = 0, rotZDeg = 0) {
  const entities = parseOutlineEntities(xmlStr);
  if (entities.length === 0) return '';

  const loops = buildOrderedLoops(entities);
  const parts = [];

  for (const loop of loops) {
    if (loop.length === 0) continue;
    const start = transformPoint(loop[0].begin, posX, posY, rotXDeg, rotYDeg, rotZDeg);
    parts.push(`M ${fmt(start.x)} ${fmt(start.y)}`);

    for (const seg of loop) {
      const end = transformPoint(seg.end, posX, posY, rotXDeg, rotYDeg, rotZDeg);
      if (seg.type === 'arc2d' && seg.arc) {
        const mid = transformPoint(seg.arc, posX, posY, rotXDeg, rotYDeg, rotZDeg);
        const p1 = transformPoint(seg.begin, posX, posY, rotXDeg, rotYDeg, rotZDeg);
        parts.push(arcThroughPointToSvg(p1, mid, end));
      } else {
        parts.push(`L ${fmt(end.x)} ${fmt(end.y)}`);
      }
    }
    parts.push('Z');
  }

  return parts.join(' ');
}
