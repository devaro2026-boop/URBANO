import { BusLine } from '../types/bus';
import { calculateDistanceMeters } from './geoUtils';

export type ExternalMapsDirection = 'ida_volta' | 'ida' | 'volta';
export type ExternalMapsDetail = 'mobile' | 'web';

export interface ExternalMapsOptions {
  direction: ExternalMapsDirection;
  detail: ExternalMapsDetail;
  startFromCurrentLocation?: boolean;
}

/**
 * Computes cumulative arc-length along a coordinate polyline and samples `count`
 * evenly spaced points (always including start and end when count >= 2).
 */
function samplePolylineByDistance(
  coords: [number, number][],
  targetCount: number
): [number, number][] {
  if (!coords || coords.length === 0) return [];
  if (coords.length <= targetCount) return [...coords];
  if (targetCount <= 1) return [coords[0]];
  if (targetCount === 2) return [coords[0], coords[coords.length - 1]];

  const cumDist: number[] = [0];
  let totalDist = 0;
  for (let i = 1; i < coords.length; i++) {
    totalDist += calculateDistanceMeters(
      coords[i - 1][0],
      coords[i - 1][1],
      coords[i][0],
      coords[i][1]
    );
    cumDist.push(totalDist);
  }

  if (totalDist < 10) {
    // Fallback to index sampling if points are nearly identical
    const result: [number, number][] = [];
    for (let i = 0; i < targetCount; i++) {
      const idx = Math.round((i / (targetCount - 1)) * (coords.length - 1));
      result.push(coords[idx]);
    }
    return result;
  }

  const sampled: [number, number][] = [coords[0]];
  for (let k = 1; k < targetCount - 1; k++) {
    const targetDist = (k / (targetCount - 1)) * totalDist;
    let closestIdx = 0;
    let minDiff = Infinity;
    for (let i = 1; i < cumDist.length - 1; i++) {
      const diff = Math.abs(cumDist[i] - targetDist);
      if (diff < minDiff) {
        minDiff = diff;
        closestIdx = i;
      }
    }
    sampled.push(coords[closestIdx]);
  }
  sampled.push(coords[coords.length - 1]);
  return sampled;
}

/**
 * Removes consecutive points closer than `minMeters` while preserving endpoints.
 */
function deduplicateConsecutive(
  pts: [number, number][],
  minMeters = 25
): [number, number][] {
  if (pts.length <= 2) return pts;
  const result: [number, number][] = [pts[0]];
  for (let i = 1; i < pts.length - 1; i++) {
    const prev = result[result.length - 1];
    const d = calculateDistanceMeters(prev[0], prev[1], pts[i][0], pts[i][1]);
    if (d >= minMeters) {
      result.push(pts[i]);
    }
  }
  result.push(pts[pts.length - 1]);
  return result;
}

function getIdaPath(line: BusLine): [number, number][] {
  if (line.routePathIda && line.routePathIda.length >= 2) {
    return line.routePathIda;
  }
  if (line.stopsIda && line.stopsIda.length >= 2) {
    return line.stopsIda.map((s) => [s.lat, s.lng]);
  }
  if (line.routePathIda && line.routePathIda.length === 1) {
    return line.routePathIda;
  }
  return [];
}

function getVoltaPath(line: BusLine, idaPath: [number, number][]): [number, number][] {
  if (line.routePathVolta && line.routePathVolta.length >= 2) {
    return line.routePathVolta;
  }
  if (line.stopsVolta && line.stopsVolta.length >= 2) {
    return line.stopsVolta.map((s) => [s.lat, s.lng]);
  }
  if (idaPath.length >= 2) {
    // Mirror Ida as return path if Volta wasn't separately recorded yet
    return [...idaPath].reverse();
  }
  return [];
}

export function getExternalMapsPoints(
  line: BusLine,
  options: ExternalMapsOptions
): {
  points: [number, number][];
  hasSeparateVolta: boolean;
  totalDistanceKm: number;
} {
  const maxPoints = options.detail === 'mobile' ? 10 : 23;
  const idaRaw = getIdaPath(line);
  const hasSeparateVolta =
    (line.routePathVolta && line.routePathVolta.length >= 2) ||
    (line.stopsVolta && line.stopsVolta.length >= 2);
  const voltaRaw = getVoltaPath(line, idaRaw);

  let selected: [number, number][] = [];

  if (options.direction === 'ida') {
    selected = samplePolylineByDistance(idaRaw, maxPoints);
  } else if (options.direction === 'volta') {
    selected = samplePolylineByDistance(voltaRaw, maxPoints);
  } else {
    // 'ida_volta': combined outbound + return in one continuous route!
    const isIdenticalCircularLoop =
      line.category === 'Circular' &&
      idaRaw.length >= 2 &&
      voltaRaw.length >= 2 &&
      calculateDistanceMeters(idaRaw[0][0], idaRaw[0][1], voltaRaw[0][0], voltaRaw[0][1]) < 50 &&
      calculateDistanceMeters(
        idaRaw[idaRaw.length - 1][0],
        idaRaw[idaRaw.length - 1][1],
        voltaRaw[voltaRaw.length - 1][0],
        voltaRaw[voltaRaw.length - 1][1]
      ) < 50 &&
      Math.abs(idaRaw.length - voltaRaw.length) <= 2;

    if (isIdenticalCircularLoop) {
      selected = samplePolylineByDistance(idaRaw, maxPoints);
    } else if (idaRaw.length >= 2 && voltaRaw.length >= 2) {
      // Split budget evenly between Ida and Volta, sharing the turnaround point
      const idaBudget = Math.max(3, Math.ceil((maxPoints + 1) / 2));
      const voltaBudget = Math.max(3, maxPoints - idaBudget + 1);
      const idaSampled = samplePolylineByDistance(idaRaw, idaBudget);
      const voltaSampled = samplePolylineByDistance(voltaRaw, voltaBudget);

      // Join without duplicating the exact turnaround coordinate if they are < 30m apart
      const idaEnd = idaSampled[idaSampled.length - 1];
      const voltaStart = voltaSampled[0];
      const gap = calculateDistanceMeters(idaEnd[0], idaEnd[1], voltaStart[0], voltaStart[1]);

      if (gap < 30) {
        selected = [...idaSampled, ...voltaSampled.slice(1)];
      } else {
        selected = [...idaSampled, ...voltaSampled];
      }
      selected = deduplicateConsecutive(selected, 20).slice(0, maxPoints);
    } else if (idaRaw.length >= 2) {
      selected = samplePolylineByDistance(idaRaw, maxPoints);
    } else if (voltaRaw.length >= 2) {
      selected = samplePolylineByDistance(voltaRaw, maxPoints);
    }
  }

  let totalMeters = 0;
  const fullSeq =
    options.direction === 'ida'
      ? idaRaw
      : options.direction === 'volta'
      ? voltaRaw
      : [...idaRaw, ...voltaRaw];

  for (let i = 1; i < fullSeq.length; i++) {
    totalMeters += calculateDistanceMeters(
      fullSeq[i - 1][0],
      fullSeq[i - 1][1],
      fullSeq[i][0],
      fullSeq[i][1]
    );
  }

  return {
    points: selected,
    hasSeparateVolta,
    totalDistanceKm: Number((totalMeters / 1000).toFixed(2)),
  };
}

export function buildGoogleMapsUrl(
  line: BusLine,
  options: ExternalMapsOptions
): string {
  const { points } = getExternalMapsPoints(line, options);
  if (points.length === 0) {
    return 'https://www.google.com/maps';
  }
  if (points.length === 1) {
    const [lat, lng] = points[0];
    return `https://www.google.com/maps/search/?api=1&query=${lat.toFixed(6)},${lng.toFixed(6)}`;
  }

  const fmt = (pt: [number, number]) => `${pt[0].toFixed(6)},${pt[1].toFixed(6)}`;

  const destination = fmt(points[points.length - 1]);

  if (options.startFromCurrentLocation) {
    // Omitting `origin` makes Google Maps start from current GPS location ("Seu local")
    const waypoints = points.slice(0, -1).map(fmt).join('|');
    const wpParam = waypoints ? `&waypoints=${encodeURIComponent(waypoints)}` : '';
    return `https://www.google.com/maps/dir/?api=1&destination=${encodeURIComponent(destination)}${wpParam}&travelmode=driving`;
  }

  const origin = fmt(points[0]);
  const middle = points.slice(1, -1);
  const wpParam = middle.length > 0 ? `&waypoints=${encodeURIComponent(middle.map(fmt).join('|'))}` : '';

  return `https://www.google.com/maps/dir/?api=1&origin=${encodeURIComponent(origin)}&destination=${encodeURIComponent(destination)}${wpParam}&travelmode=driving`;
}
