import { BusLine, BusVehicle, IncidentReport, ActiveTrip, RecordedGpsTrack } from '../types/bus';
import { FORTALEZA_TERMINALS } from '../data/fortalezaTerminals';
import { PHOTO_FORTALEZA_LINES } from '../data/photoFortalezaLines';
import { TursoService } from './tursoService';

const STORAGE_KEYS = {
  LINES: 'tu_bus_lines_v1',
  PHOTO_SEED_FLAG: 'tu_photo_35_seeded_v6',
  LEGACY_PHOTO_SEED_FLAG: 'tu_photo_35_seeded_v5',
  VEHICLES: 'tu_bus_vehicles_v1',
  INCIDENTS: 'tu_incidents_v1',
  ACTIVE_TRIP: 'tu_active_trip_v1',
  SETTINGS: 'tu_settings_v1',
  RECORDED_TRACKS: 'vfc_gps_tracks_v1',
};

export interface DriverSettings {
  soundAlerts: boolean;
  voiceAnnouncements: boolean;
  speedWarning: boolean;
  highContrastNight: boolean;
  autoAdvanceStops: boolean;
  geofenceRadiusMeters: number; // default 55m
  driverName: string;
}

const DEFAULT_SETTINGS: DriverSettings = {
  soundAlerts: true,
  voiceAnnouncements: true,
  speedWarning: true,
  highContrastNight: false,
  autoAdvanceStops: true,
  geofenceRadiusMeters: 55,
  driverName: 'Motorista Operador',
};

export const StorageService = {
  async initTursoSync(): Promise<void> {
    try {
      const isOnline = await TursoService.isConnected();
      if (!isOnline) return;

      const remoteLines = await TursoService.get(STORAGE_KEYS.LINES);
      const localLines = this.getLines();
      if (remoteLines && Array.isArray(remoteLines) && remoteLines.length > 0) {
        // If remote has lines, always merge or prefer remote cloud state
        const mergedMap = new Map<string, BusLine>();
        // Add remote first
        for (const rl of remoteLines) {
          mergedMap.set(rl.id, rl);
        }
        // Add local custom/new lines not yet synced
        for (const ll of localLines) {
          mergedMap.set(ll.id, ll);
        }
        const combined = Array.from(mergedMap.values());
        localStorage.setItem(STORAGE_KEYS.LINES, JSON.stringify(combined));
        window.dispatchEvent(new CustomEvent('vfc_lines_updated'));
        // Push combined back to Turso
        await TursoService.set(STORAGE_KEYS.LINES, combined);
        await TursoService.syncRelationalData(combined, this.getVehicles());
      } else if (localLines.length > 0) {
        await TursoService.set(STORAGE_KEYS.LINES, localLines);
        await TursoService.syncRelationalData(localLines, this.getVehicles());
      }

      const remoteVehicles = await TursoService.get(STORAGE_KEYS.VEHICLES);
      const localVehicles = this.getVehicles();
      if (remoteVehicles && Array.isArray(remoteVehicles) && remoteVehicles.length > 0 && localVehicles.length === 0) {
        localStorage.setItem(STORAGE_KEYS.VEHICLES, JSON.stringify(remoteVehicles));
        window.dispatchEvent(new CustomEvent('vfc_vehicles_updated'));
      }
    } catch (e) {
      console.error('Turso sync background error:', e);
    }
  },

  getLines(): BusLine[] {
    try {
      // Remove legacy Viação Fortaleza storage key if present
      if (localStorage.getItem('vfc_bus_lines_v4')) {
        localStorage.removeItem('vfc_bus_lines_v4');
      }

      const raw = localStorage.getItem(STORAGE_KEYS.LINES);
      const parsed: BusLine[] = raw ? JSON.parse(raw) : [];
      const existing = Array.isArray(parsed) ? parsed : [];

      if (!localStorage.getItem(STORAGE_KEYS.PHOTO_SEED_FLAG)) {
        const hadLegacySeed = localStorage.getItem(STORAGE_KEYS.LEGACY_PHOTO_SEED_FLAG) === 'true';
        // If the user explicitly clicked "Deixar em Branco" after v1 was seeded, preserve empty list
        if (hadLegacySeed && raw !== null && existing.length === 0) {
          localStorage.setItem(STORAGE_KEYS.PHOTO_SEED_FLAG, 'true');
          localStorage.removeItem(STORAGE_KEYS.LEGACY_PHOTO_SEED_FLAG);
          return [];
        }
        const photoCodes = new Set(PHOTO_FORTALEZA_LINES.map((l) => l.code));
        const customLines = existing.filter((l) => !photoCodes.has(l.code));
        const seeded = [...customLines, ...PHOTO_FORTALEZA_LINES];
        localStorage.setItem(STORAGE_KEYS.LINES, JSON.stringify(seeded));
        localStorage.setItem(STORAGE_KEYS.PHOTO_SEED_FLAG, 'true');
        localStorage.removeItem(STORAGE_KEYS.LEGACY_PHOTO_SEED_FLAG);
        return seeded;
      }

      return existing;
    } catch {
      return [];
    }
  },

  restorePhotoLines(): BusLine[] {
    const existing = this.getLines();
    const photoCodes = new Set(PHOTO_FORTALEZA_LINES.map((l) => l.code));
    const customLines = existing.filter((l) => !photoCodes.has(l.code));
    const merged = [...customLines, ...PHOTO_FORTALEZA_LINES];
    localStorage.setItem(STORAGE_KEYS.PHOTO_SEED_FLAG, 'true');
    this.saveLines(merged);
    return merged;
  },

  saveLines(lines: BusLine[]): void {
    localStorage.setItem(STORAGE_KEYS.LINES, JSON.stringify(lines));
    window.dispatchEvent(new CustomEvent('vfc_lines_updated'));
    TursoService.set(STORAGE_KEYS.LINES, lines).catch(() => {});
  },

  updateLine(updatedLine: BusLine): void {
    const lines = this.getLines();
    const updated = lines.map((l) => (l.id === updatedLine.id ? updatedLine : l));
    this.saveLines(updated);
  },

  deleteLine(lineId: string): void {
    const lines = this.getLines();
    const updated = lines.filter((l) => l.id !== lineId);
    this.saveLines(updated);
  },

  createLine(newLine: BusLine): void {
    const lines = this.getLines();
    const updated = [newLine, ...lines];
    this.saveLines(updated);
  },

  getVehicles(): BusVehicle[] {
    try {
      const raw = localStorage.getItem(STORAGE_KEYS.VEHICLES);
      if (!raw) {
        return [];
      }
      const parsed = JSON.parse(raw);
      return Array.isArray(parsed) ? parsed : [];
    } catch {
      return [];
    }
  },

  saveVehicles(vehicles: BusVehicle[]): void {
    localStorage.setItem(STORAGE_KEYS.VEHICLES, JSON.stringify(vehicles));
    window.dispatchEvent(new CustomEvent('vfc_vehicles_updated'));
    TursoService.set(STORAGE_KEYS.VEHICLES, vehicles).catch(() => {});
  },

  getIncidents(): IncidentReport[] {
    try {
      const raw = localStorage.getItem(STORAGE_KEYS.INCIDENTS);
      return raw ? JSON.parse(raw) : [];
    } catch {
      return [];
    }
  },

  saveIncident(report: IncidentReport): void {
    const list = this.getIncidents();
    const updated = [report, ...list];
    localStorage.setItem(STORAGE_KEYS.INCIDENTS, JSON.stringify(updated));
    window.dispatchEvent(new CustomEvent('vfc_incidents_updated'));
    TursoService.set(STORAGE_KEYS.INCIDENTS, updated).catch(() => {});
  },

  getActiveTrip(): ActiveTrip | null {
    try {
      const raw = localStorage.getItem(STORAGE_KEYS.ACTIVE_TRIP);
      return raw ? JSON.parse(raw) : null;
    } catch {
      return null;
    }
  },

  saveActiveTrip(trip: ActiveTrip | null): void {
    if (trip) {
      localStorage.setItem(STORAGE_KEYS.ACTIVE_TRIP, JSON.stringify(trip));
    } else {
      localStorage.removeItem(STORAGE_KEYS.ACTIVE_TRIP);
    }
    window.dispatchEvent(new CustomEvent('vfc_trip_updated'));
  },

  getSettings(): DriverSettings {
    try {
      const raw = localStorage.getItem(STORAGE_KEYS.SETTINGS);
      return raw ? { ...DEFAULT_SETTINGS, ...JSON.parse(raw) } : DEFAULT_SETTINGS;
    } catch {
      return DEFAULT_SETTINGS;
    }
  },

  saveSettings(settings: DriverSettings): void {
    localStorage.setItem(STORAGE_KEYS.SETTINGS, JSON.stringify(settings));
    window.dispatchEvent(new CustomEvent('vfc_settings_updated'));
    TursoService.set(STORAGE_KEYS.SETTINGS, settings).catch(() => {});
  },

  getRecordedTracks(): RecordedGpsTrack[] {
    try {
      const raw = localStorage.getItem(STORAGE_KEYS.RECORDED_TRACKS);
      return raw ? JSON.parse(raw) : [];
    } catch {
      return [];
    }
  },

  saveRecordedTrack(track: RecordedGpsTrack): void {
    const list = this.getRecordedTracks();
    const updated = [track, ...list.filter((t) => t.id !== track.id)];
    localStorage.setItem(STORAGE_KEYS.RECORDED_TRACKS, JSON.stringify(updated));
    window.dispatchEvent(new CustomEvent('vfc_recorded_tracks_updated'));
  },

  deleteRecordedTrack(trackId: string): void {
    const list = this.getRecordedTracks();
    const updated = list.filter((t) => t.id !== trackId);
    localStorage.setItem(STORAGE_KEYS.RECORDED_TRACKS, JSON.stringify(updated));
    window.dispatchEvent(new CustomEvent('vfc_recorded_tracks_updated'));
  },

  clearRecordedTracks(): void {
    localStorage.removeItem(STORAGE_KEYS.RECORDED_TRACKS);
    window.dispatchEvent(new CustomEvent('vfc_recorded_tracks_updated'));
  },

  exportDatabaseJSON(): string {
    const data = {
      version: '1.0',
      exportedAt: new Date().toISOString(),
      company: 'Transportes Urbano',
      lines: this.getLines(),
      vehicles: this.getVehicles(),
      incidents: this.getIncidents(),
      settings: this.getSettings(),
      recordedTracks: this.getRecordedTracks(),
    };
    return JSON.stringify(data, null, 2);
  },

  importDatabaseJSON(jsonStr: string): { success: boolean; message: string } {
    try {
      const parsed = JSON.parse(jsonStr);
      if (Array.isArray(parsed.lines)) {
        this.saveLines(parsed.lines);
      }
      if (Array.isArray(parsed.vehicles)) {
        this.saveVehicles(parsed.vehicles);
      }
      if (Array.isArray(parsed.incidents)) {
        localStorage.setItem(STORAGE_KEYS.INCIDENTS, JSON.stringify(parsed.incidents));
        TursoService.set(STORAGE_KEYS.INCIDENTS, parsed.incidents).catch(() => {});
      }
      if (Array.isArray(parsed.recordedTracks)) {
        localStorage.setItem(STORAGE_KEYS.RECORDED_TRACKS, JSON.stringify(parsed.recordedTracks));
      }
      return { success: true, message: 'Dados importados e sincronizados com Turso!' };
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : String(err);
      return { success: false, message: 'Arquivo JSON inválido: ' + msg };
    }
  },

  resetToDefaults(): void {
    localStorage.setItem(STORAGE_KEYS.PHOTO_SEED_FLAG, 'true');
    this.saveLines([]);
    this.saveVehicles([]);
    localStorage.removeItem(STORAGE_KEYS.INCIDENTS);
    localStorage.removeItem(STORAGE_KEYS.ACTIVE_TRIP);
    localStorage.removeItem(STORAGE_KEYS.RECORDED_TRACKS);
    window.dispatchEvent(new CustomEvent('vfc_recorded_tracks_updated'));
  },

  async forceSyncToTurso(): Promise<{ success: boolean; count: number; message: string }> {
    try {
      const lines = this.getLines();
      const vehicles = this.getVehicles();
      const incidents = this.getIncidents();
      const settings = this.getSettings();

      const syncResult = await TursoService.syncRelationalData(lines, vehicles, FORTALEZA_TERMINALS);
      await TursoService.set(STORAGE_KEYS.INCIDENTS, incidents);
      await TursoService.set(STORAGE_KEYS.SETTINGS, settings);

      return {
        success: true,
        count: syncResult.routesCount,
        message: `Sucesso! ${syncResult.routesCount} rotas e ${syncResult.vehiclesCount} veículos sincronizados no Turso SQLite.`,
      };
    } catch (e: unknown) {
      const msg = e instanceof Error ? e.message : String(e);
      return { success: false, count: 0, message: 'Erro ao sincronizar com Turso: ' + msg };
    }
  },
};
