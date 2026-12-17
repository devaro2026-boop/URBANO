import { RecordedGpsTrack, BusLine, BusStop } from '../types/bus';
import { StorageService } from './storage';
import { calculateDistanceMeters } from './geoUtils';

export interface GpsRecorderState {
  isRecording: boolean;
  isPaused: boolean;
  points: [number, number][]; // [lat, lng]
  markedStops: { id: string; lat: number; lng: number; name: string; order: number }[];
  totalDistanceKm: number;
  durationSeconds: number;
  currentAccuracy: number | null;
  currentSpeedKmh: number;
  lastCoord: [number, number] | null;
  startTime: number | null;
}

type Listener = (state: GpsRecorderState) => void;

class GpsRecorderManager {
  private state: GpsRecorderState = {
    isRecording: false,
    isPaused: false,
    points: [],
    markedStops: [],
    totalDistanceKm: 0,
    durationSeconds: 0,
    currentAccuracy: null,
    currentSpeedKmh: 0,
    lastCoord: null,
    startTime: null,
  };

  private listeners: Set<Listener> = new Set();
  private timerId: any = null;
  private watchId: number | null = null;
  private lastRecordedTime: number = 0;

  getState(): GpsRecorderState {
    return { ...this.state };
  }

  subscribe(listener: Listener): () => void {
    this.listeners.add(listener);
    listener(this.getState());
    return () => this.listeners.delete(listener);
  }

  private notify() {
    const s = this.getState();
    this.listeners.forEach((l) => l(s));
  }

  startRecording() {
    if (this.state.isRecording) return;

    this.state = {
      isRecording: true,
      isPaused: false,
      points: [],
      markedStops: [],
      totalDistanceKm: 0,
      durationSeconds: 0,
      currentAccuracy: null,
      currentSpeedKmh: 0,
      lastCoord: null,
      startTime: Date.now(),
    };
    this.lastRecordedTime = Date.now();

    // Start timer for duration
    this.timerId = setInterval(() => {
      if (!this.state.isPaused && this.state.isRecording) {
        this.state.durationSeconds += 1;
        this.notify();
      }
    }, 1000);

    // Request Screen Wake Lock to prevent mobile screen from turning off during route recording
    if (typeof navigator !== 'undefined' && 'wakeLock' in navigator) {
      (navigator as any).wakeLock.request('screen').then((lock: any) => {
        this.wakeLock = lock;
      }).catch((err: any) => {
        console.warn('Wake Lock request failed:', err);
      });
    }

    // Start Geolocation watcher if supported (optimized for background / screen off on mobile)
    if (typeof navigator !== 'undefined' && navigator.geolocation) {
      try {
        this.watchId = navigator.geolocation.watchPosition(
          (pos) => {
            if (this.state.isPaused || !this.state.isRecording) return;
            const { latitude, longitude, accuracy, speed } = pos.coords;
            const kmh = speed !== null && speed >= 0 ? Math.round(speed * 3.6) : 0;
            this.addPoint(latitude, longitude, accuracy, kmh);
          },
          (err) => {
            console.warn('GPS recorder error:', err.message);
          },
          {
            enableHighAccuracy: true,
            maximumAge: 0,
            timeout: 20000,
          }
        );
      } catch (e) {
        console.warn('Could not start GPS watcher:', e);
      }
    }

    this.notify();
  }

  private wakeLock: any = null;

  pauseRecording() {
    if (!this.state.isRecording) return;
    this.state.isPaused = true;
    this.notify();
  }

  resumeRecording() {
    if (!this.state.isRecording) return;
    this.state.isPaused = false;
    this.notify();
  }

  stopRecording(): RecordedGpsTrack | null {
    if (!this.state.isRecording) return null;

    if (this.timerId) {
      clearInterval(this.timerId);
      this.timerId = null;
    }

    if (this.watchId !== null && typeof navigator !== 'undefined' && navigator.geolocation) {
      navigator.geolocation.clearWatch(this.watchId);
      this.watchId = null;
    }

    if (this.wakeLock) {
      this.wakeLock.release().catch(() => {});
      this.wakeLock = null;
    }

    const recordedTrack: RecordedGpsTrack = {
      id: 'gps-track-' + Date.now(),
      name: `Trajeto Gravado ${new Date().toLocaleDateString('pt-BR')} ${new Date().toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' })}`,
      timestamp: new Date().toISOString(),
      points: [...this.state.points],
      markedStops: [...this.state.markedStops],
      totalDistanceKm: Number(this.state.totalDistanceKm.toFixed(2)),
      durationSeconds: this.state.durationSeconds,
    };

    if (recordedTrack.points.length >= 2) {
      StorageService.saveRecordedTrack(recordedTrack);
    }

    this.state.isRecording = false;
    this.state.isPaused = false;
    this.notify();

    return recordedTrack;
  }

  reset() {
    if (this.timerId) {
      clearInterval(this.timerId);
      this.timerId = null;
    }
    if (this.watchId !== null && typeof navigator !== 'undefined' && navigator.geolocation) {
      navigator.geolocation.clearWatch(this.watchId);
      this.watchId = null;
    }
    if (this.wakeLock) {
      this.wakeLock.release().catch(() => {});
      this.wakeLock = null;
    }
    this.state = {
      isRecording: false,
      isPaused: false,
      points: [],
      markedStops: [],
      totalDistanceKm: 0,
      durationSeconds: 0,
      currentAccuracy: null,
      currentSpeedKmh: 0,
      lastCoord: null,
      startTime: null,
    };
    this.notify();
  }

  /**
   * Ingest a point (from real GPS watcher or simulator)
   * Applies minimum distance threshold (~4 meters) to prevent duplicate points when stopped
   */
  addPoint(lat: number, lng: number, accuracy?: number | null, speedKmh = 0) {
    if (!this.state.isRecording || this.state.isPaused) return;

    this.state.currentAccuracy = typeof accuracy === 'number' ? Math.round(accuracy) : null;
    this.state.currentSpeedKmh = speedKmh;

    const last = this.state.lastCoord;
    if (last) {
      const distMeters = calculateDistanceMeters(last[0], last[1], lat, lng);
      // Minimum movement distance to record a new waypoint
      if (distMeters < 3.5) {
        return;
      }
      this.state.totalDistanceKm += distMeters / 1000;
    }

    const newCoord: [number, number] = [lat, lng];
    this.state.points.push(newCoord);
    this.state.lastCoord = newCoord;
    this.notify();
  }

  markStopAtCurrentLocation(customName?: string) {
    if (!this.state.lastCoord) return;
    const order = this.state.markedStops.length + 1;
    const name = customName?.trim() || `Parada Gravada #${order}`;
    const newStop = {
      id: 'marked-stop-' + Date.now(),
      lat: this.state.lastCoord[0],
      lng: this.state.lastCoord[1],
      name,
      order,
    };
    this.state.markedStops.push(newStop);
    this.notify();
    return newStop;
  }

  /**
   * Copies recorded points directly to a BusLine (Ida or Volta)
   */
  async copyTrackToLine(
    lineId: string,
    direction: 'ida' | 'volta',
    options: {
      importMarkedStops?: boolean;
    } = {}
  ): Promise<{ success: boolean; message: string; updatedLine?: BusLine }> {
    const lines = StorageService.getLines();
    const line = lines.find((l) => l.id === lineId);
    if (!line) {
      return { success: false, message: 'Linha não encontrada.' };
    }

    const finalPoints = [...this.state.points];
    if (finalPoints.length < 2) {
      return { success: false, message: 'O trajeto gravado precisa de pelo menos 2 pontos.' };
    }

    // Generate updated maneuvers from the real GPS trail so old-route turns don't linger
    const destLabel =
      direction === 'ida'
        ? line.destination || `Final da Linha ${line.code} (Ida)`
        : line.origin || `Final da Linha ${line.code} (Volta)`;
    const gpsManeuvers = this.buildManeuversFromPath(finalPoints, line.code, direction, destLabel);

    // Build updated line
    const updatedLine: BusLine = {
      ...line,
      routePathIda: direction === 'ida' ? finalPoints : line.routePathIda,
      routePathVolta: direction === 'volta' ? finalPoints : line.routePathVolta,
      maneuversIda: direction === 'ida' ? gpsManeuvers : line.maneuversIda,
      maneuversVolta: direction === 'volta' ? gpsManeuvers : line.maneuversVolta,
    };

    // If importMarkedStops
    if (options.importMarkedStops && this.state.markedStops.length > 0) {
      const newBusStops: BusStop[] = this.state.markedStops.map((ms, idx) => ({
        id: 'stop-gps-' + Date.now() + '-' + idx,
        name: ms.name,
        lat: ms.lat,
        lng: ms.lng,
        order: idx + 1,
        isTerminal: idx === 0 || idx === this.state.markedStops.length - 1,
        landmark: 'Coletado via GPS em Trânsito',
      }));

      if (direction === 'ida') {
        updatedLine.stopsIda = newBusStops;
      } else {
        updatedLine.stopsVolta = newBusStops;
      }
    }

    StorageService.updateLine(updatedLine);

    // Save as track in history as well
    const track: RecordedGpsTrack = {
      id: 'gps-applied-' + Date.now(),
      name: `Trajeto Aplicado na Linha ${line.code} (${direction.toUpperCase()})`,
      timestamp: new Date().toISOString(),
      lineCode: line.code,
      direction,
      points: finalPoints,
      markedStops: [...this.state.markedStops],
      totalDistanceKm: Number(this.state.totalDistanceKm.toFixed(2)),
      durationSeconds: this.state.durationSeconds,
    };
    StorageService.saveRecordedTrack(track);

    return {
      success: true,
      message: `Trajeto copiado com sucesso para a Linha ${line.code} (${direction === 'ida' ? 'Sentido Ida' : 'Sentido Volta'}) com ${finalPoints.length} pontos!`,
      updatedLine,
    };
  }

  private buildManeuversFromPath(
    points: [number, number][],
    lineCode: string,
    direction: 'ida' | 'volta',
    destinationLabel: string
  ) {
    if (points.length < 2) return [];
    const dirPrefix = direction === 'ida' ? 'i' : 'v';
    const toRad = (deg: number) => (deg * Math.PI) / 180;
    const bearing = (a: [number, number], b: [number, number]) => {
      const lat1 = toRad(a[0]);
      const lat2 = toRad(b[0]);
      const dLon = toRad(b[1] - a[1]);
      const y = Math.sin(dLon) * Math.cos(lat2);
      const x = Math.cos(lat1) * Math.sin(lat2) - Math.sin(lat1) * Math.cos(lat2) * Math.cos(dLon);
      return ((Math.atan2(y, x) * 180) / Math.PI + 360) % 360;
    };

    // Sample points at least ~35m apart to avoid GPS jitter false turns
    const sampled: [number, number][] = [points[0]];
    for (let i = 1; i < points.length - 1; i++) {
      if (calculateDistanceMeters(sampled[sampled.length - 1][0], sampled[sampled.length - 1][1], points[i][0], points[i][1]) >= 35) {
        sampled.push(points[i]);
      }
    }
    sampled.push(points[points.length - 1]);

    const maneuvers: NonNullable<BusLine['maneuversIda']> = [
      {
        id: `m-${lineCode}-${dirPrefix}-gps-1`,
        instruction: 'Inicie o percurso gravado via GPS',
        streetName: 'Trajeto GPS Real',
        turnType: 'straight',
        lat: sampled[0][0],
        lng: sampled[0][1],
      },
    ];

    for (let i = 1; i < sampled.length - 1; i++) {
      const b1 = bearing(sampled[i - 1], sampled[i]);
      const b2 = bearing(sampled[i], sampled[i + 1]);
      let diff = b2 - b1;
      if (diff > 180) diff -= 360;
      if (diff < -180) diff += 360;

      if (Math.abs(diff) >= 42) {
        const isRight = diff > 0;
        maneuvers.push({
          id: `m-${lineCode}-${dirPrefix}-gps-${maneuvers.length + 1}`,
          instruction: isRight ? 'Vire à direita conforme trajeto GPS' : 'Vire à esquerda conforme trajeto GPS',
          streetName: 'Trajeto GPS Real',
          turnType: isRight ? 'turn-right' : 'turn-left',
          lat: sampled[i][0],
          lng: sampled[i][1],
        });
      }
    }

    const last = sampled[sampled.length - 1];
    maneuvers.push({
      id: `m-${lineCode}-${dirPrefix}-gps-${maneuvers.length + 1}`,
      instruction: `Chegada em ${destinationLabel}`,
      streetName: destinationLabel,
      turnType: 'terminal',
      lat: last[0],
      lng: last[1],
    });

    return maneuvers;
  }
}

export const gpsRecorderService = new GpsRecorderManager();
