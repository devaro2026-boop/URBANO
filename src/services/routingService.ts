import { TurnManeuver } from '../types/bus';
import { calculateDistanceMeters } from './geoUtils';

export interface DetailedNavigationRoute {
  coords: [number, number][];
  distanceMeters: number;
  durationSeconds: number;
  maneuvers: TurnManeuver[];
  isFallback: boolean;
}

interface OsrmStep {
  distance: number;
  duration: number;
  name?: string;
  maneuver?: {
    type?: string;
    modifier?: string;
    location?: [number, number]; // [lng, lat]
  };
}

function mapOsrmTurnType(type?: string, modifier?: string): TurnManeuver['turnType'] {
  if (type === 'arrive') return 'terminal';
  if (type === 'roundabout' || type === 'rotary') return 'roundabout';
  if (type === 'merge' || type === 'on ramp' || type === 'off ramp' || type === 'fork') return 'merge';
  if (modifier === 'right' || modifier === 'sharp right' || modifier === 'slight right') return 'turn-right';
  if (modifier === 'left' || modifier === 'sharp left' || modifier === 'slight left' || modifier === 'uturn') return 'turn-left';
  return 'straight';
}

function formatPortugueseManeuver(step: OsrmStep): { instruction: string; streetName: string } {
  const type = step.maneuver?.type || 'continue';
  const modifier = step.maneuver?.modifier || '';
  const rawName = (step.name || '').trim();
  const streetName = rawName || 'via à frente';

  if (type === 'depart') {
    return {
      instruction: rawName ? `Saia em direção a ${rawName}` : 'Siga pelo trajeto até o início da rota',
      streetName,
    };
  }
  if (type === 'arrive') {
    return {
      instruction: 'Chegada ao ponto inicial da rota',
      streetName: rawName || 'Ponto Inicial da Linha',
    };
  }
  if (type === 'roundabout' || type === 'rotary') {
    return {
      instruction: rawName ? `Entre na rotatória para ${rawName}` : 'Entre na rotatória e siga em frente',
      streetName,
    };
  }
  if (type === 'merge' || type === 'on ramp') {
    return {
      instruction: rawName ? `Acesse a ${rawName}` : 'Acesse a via principal',
      streetName,
    };
  }

  switch (modifier) {
    case 'right':
      return { instruction: rawName ? `Vire à direita na ${rawName}` : 'Vire à direita', streetName };
    case 'sharp right':
      return { instruction: rawName ? `Vire acentuadamente à direita na ${rawName}` : 'Vire acentuadamente à direita', streetName };
    case 'slight right':
      return { instruction: rawName ? `Mantenha-se à direita na ${rawName}` : 'Mantenha-se à direita', streetName };
    case 'left':
      return { instruction: rawName ? `Vire à esquerda na ${rawName}` : 'Vire à esquerda', streetName };
    case 'sharp left':
      return { instruction: rawName ? `Vire acentuadamente à esquerda na ${rawName}` : 'Vire acentuadamente à esquerda', streetName };
    case 'slight left':
      return { instruction: rawName ? `Mantenha-se à esquerda na ${rawName}` : 'Mantenha-se à esquerda', streetName };
    case 'uturn':
      return { instruction: rawName ? `Faça o retorno na ${rawName}` : 'Faça o retorno', streetName };
    default:
      return { instruction: rawName ? `Siga em frente pela ${rawName}` : 'Siga em frente', streetName };
  }
}

export const RoutingService = {
  /**
   * Fetches a detailed turn-by-turn street route between two points (e.g. garage -> route start).
   */
  async fetchDetailedNavigationRoute(
    from: { lat: number; lng: number },
    to: { lat: number; lng: number },
    options: { timeoutMs?: number } = {}
  ): Promise<DetailedNavigationRoute> {
    const coordStr = `${from.lng},${from.lat};${to.lng},${to.lat}`;
    const url = `https://router.project-osrm.org/route/v1/driving/${coordStr}?overview=full&geometries=geojson&steps=true`;

    const controller = new AbortController();
    const timeoutId = setTimeout(() => controller.abort(), options.timeoutMs || 9000);

    try {
      const response = await fetch(url, {
        signal: controller.signal,
        headers: { Accept: 'application/json' },
      });
      clearTimeout(timeoutId);

      if (!response.ok) {
        throw new Error(`OSRM HTTP error: ${response.status}`);
      }

      const data = await response.json();
      if (data.code === 'Ok' && data.routes && data.routes[0]) {
        const route = data.routes[0];
        const rawCoords: [number, number][] = route.geometry?.coordinates || [];
        const coords: [number, number][] = rawCoords.map(([lng, lat]) => [
          Number(lat.toFixed(6)),
          Number(lng.toFixed(6)),
        ]);

        const rawSteps: OsrmStep[] = route.legs?.[0]?.steps || [];
        const maneuvers: TurnManeuver[] = rawSteps
          .filter((s) => s.maneuver?.location && s.maneuver.location.length === 2)
          .map((step, idx) => {
            const [lng, lat] = step.maneuver!.location!;
            const { instruction, streetName } = formatPortugueseManeuver(step);
            return {
              id: `approach-m-${Date.now()}-${idx}`,
              instruction,
              streetName,
              turnType: mapOsrmTurnType(step.maneuver?.type, step.maneuver?.modifier),
              lat: Number(lat.toFixed(6)),
              lng: Number(lng.toFixed(6)),
            };
          });

        if (coords.length >= 2) {
          return {
            coords,
            distanceMeters: Math.round(route.distance || 0),
            durationSeconds: Math.round(route.duration || 0),
            maneuvers:
              maneuvers.length > 0
                ? maneuvers
                : [
                    {
                      id: `approach-m-fallback-${Date.now()}`,
                      instruction: 'Siga até o ponto inicial da rota',
                      streetName: 'Ponto Inicial da Linha',
                      turnType: 'straight',
                      lat: to.lat,
                      lng: to.lng,
                    },
                  ],
            isFallback: false,
          };
        }
      }
    } catch (err) {
      console.warn('Falha ao buscar rota de aproximação OSRM, usando linha direta:', err);
    } finally {
      clearTimeout(timeoutId);
    }

    const fallbackDist = Math.round(calculateDistanceMeters(from.lat, from.lng, to.lat, to.lng));
    const fallbackDuration = Math.round((fallbackDist / 1000 / 25) * 3600);
    return {
      coords: [
        [from.lat, from.lng],
        [to.lat, to.lng],
      ],
      distanceMeters: fallbackDist,
      durationSeconds: fallbackDuration,
      maneuvers: [
        {
          id: `approach-m-direct-${Date.now()}`,
          instruction: 'Siga em direção ao ponto inicial da rota',
          streetName: 'Ponto Inicial da Linha',
          turnType: 'straight',
          lat: to.lat,
          lng: to.lng,
        },
      ],
      isFallback: true,
    };
  },
};
