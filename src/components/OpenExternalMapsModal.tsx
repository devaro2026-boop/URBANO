import React, { useState, useMemo } from 'react';
import {
  X,
  ExternalLink,
  Copy,
  Check,
  MapPin,
  Navigation,
  Repeat,
  Smartphone,
  Monitor,
  LocateFixed,
} from 'lucide-react';
import { BusLine } from '../types/bus';
import {
  buildGoogleMapsUrl,
  getExternalMapsPoints,
  ExternalMapsDirection,
  ExternalMapsDetail,
} from '../services/externalMapsService';

interface OpenExternalMapsModalProps {
  line: BusLine;
  isOpen: boolean;
  onClose: () => void;
}

export const OpenExternalMapsModal: React.FC<OpenExternalMapsModalProps> = ({
  line,
  isOpen,
  onClose,
}) => {
  const [direction, setDirection] = useState<ExternalMapsDirection>('ida_volta');
  const [detail, setDetail] = useState<ExternalMapsDetail>('mobile');
  const [startFromCurrentLocation, setStartFromCurrentLocation] = useState(false);
  const [copied, setCopied] = useState(false);

  const summary = useMemo(
    () => getExternalMapsPoints(line, { direction, detail, startFromCurrentLocation }),
    [line, direction, detail, startFromCurrentLocation]
  );

  const mapsUrl = useMemo(
    () => buildGoogleMapsUrl(line, { direction, detail, startFromCurrentLocation }),
    [line, direction, detail, startFromCurrentLocation]
  );

  if (!isOpen) return null;

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(mapsUrl);
      setCopied(true);
      setTimeout(() => setCopied(false), 2500);
    } catch {
      // Fallback ignored
    }
  };

  return (
    <div className="fixed inset-0 z-50 bg-black/80 backdrop-blur-sm flex items-center justify-center p-3 sm:p-4">
      <div className="bg-slate-900 border border-slate-700 w-full max-w-lg rounded-2xl shadow-2xl overflow-hidden flex flex-col max-h-[92vh] animate-in fade-in zoom-in-95 duration-150">
        {/* Header */}
        <div className="p-4 border-b border-slate-800 bg-slate-950/70 flex items-center justify-between gap-3">
          <div className="flex items-center gap-3 min-w-0">
            <div
              className="w-10 h-10 rounded-xl flex items-center justify-center text-white font-black text-sm shadow-md flex-shrink-0"
              style={{ backgroundColor: line.color || '#10b981' }}
            >
              {line.code}
            </div>
            <div className="min-w-0">
              <h3 className="text-sm sm:text-base font-black text-white truncate">
                Abrir Percurso no Google Maps
              </h3>
              <p className="text-xs text-slate-400 truncate">
                {line.name} • Refazer trajeto externamente
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 rounded-lg text-slate-400 hover:text-white hover:bg-slate-800 transition"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Body */}
        <div className="p-4 space-y-4 overflow-y-auto">
          {/* Direction selection */}
          <div className="space-y-1.5">
            <label className="block text-[11px] font-bold uppercase tracking-wider text-slate-400">
              Percurso a Abrir Externamente
            </label>
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
              <button
                type="button"
                onClick={() => setDirection('ida_volta')}
                className={`p-2.5 rounded-xl border text-xs font-bold flex flex-col items-center gap-1 transition ${
                  direction === 'ida_volta'
                    ? 'bg-emerald-950/80 border-emerald-500 text-emerald-200 shadow-sm'
                    : 'bg-slate-950 border-slate-800 text-slate-400 hover:text-white'
                }`}
              >
                <Repeat className="w-4 h-4 text-emerald-400" />
                <span>Ida + Volta Juntos</span>
              </button>

              <button
                type="button"
                onClick={() => setDirection('ida')}
                className={`p-2.5 rounded-xl border text-xs font-bold flex flex-col items-center gap-1 transition ${
                  direction === 'ida'
                    ? 'bg-sky-950/80 border-sky-500 text-sky-200 shadow-sm'
                    : 'bg-slate-950 border-slate-800 text-slate-400 hover:text-white'
                }`}
              >
                <Navigation className="w-4 h-4 text-sky-400" />
                <span>Somente Ida</span>
              </button>

              <button
                type="button"
                onClick={() => setDirection('volta')}
                className={`p-2.5 rounded-xl border text-xs font-bold flex flex-col items-center gap-1 transition ${
                  direction === 'volta'
                    ? 'bg-cyan-950/80 border-cyan-500 text-cyan-200 shadow-sm'
                    : 'bg-slate-950 border-slate-800 text-slate-400 hover:text-white'
                }`}
              >
                <Navigation className="w-4 h-4 text-cyan-400 rotate-180" />
                <span>Somente Volta</span>
              </button>
            </div>
          </div>

          {/* Detail Level (Mobile App vs Web) */}
          <div className="space-y-1.5">
            <label className="block text-[11px] font-bold uppercase tracking-wider text-slate-400">
              Precisão / Compatibilidade do Maps
            </label>
            <div className="grid grid-cols-2 gap-2">
              <button
                type="button"
                onClick={() => setDetail('mobile')}
                className={`p-2.5 rounded-xl border text-left transition flex items-start gap-2 ${
                  detail === 'mobile'
                    ? 'bg-emerald-950/60 border-emerald-500 text-white'
                    : 'bg-slate-950 border-slate-800 text-slate-400 hover:text-white'
                }`}
              >
                <Smartphone className="w-4 h-4 text-emerald-400 mt-0.5 flex-shrink-0" />
                <div>
                  <span className="block text-xs font-bold">App Celular (10 pts)</span>
                  <span className="block text-[10px] text-slate-400">
                    Ideal para iniciar GPS no Android/iOS
                  </span>
                </div>
              </button>

              <button
                type="button"
                onClick={() => setDetail('web')}
                className={`p-2.5 rounded-xl border text-left transition flex items-start gap-2 ${
                  detail === 'web'
                    ? 'bg-sky-950/60 border-sky-500 text-white'
                    : 'bg-slate-950 border-slate-800 text-slate-400 hover:text-white'
                }`}
              >
                <Monitor className="w-4 h-4 text-sky-400 mt-0.5 flex-shrink-0" />
                <div>
                  <span className="block text-xs font-bold">Detalhado Web (23 pts)</span>
                  <span className="block text-[10px] text-slate-400">
                    Máxima fidelidade no navegador
                  </span>
                </div>
              </button>
            </div>
          </div>

          {/* Start from current GPS location option */}
          <label className="flex items-start gap-2.5 p-3 rounded-xl bg-slate-950 border border-slate-800 cursor-pointer">
            <input
              type="checkbox"
              checked={startFromCurrentLocation}
              onChange={(e) => setStartFromCurrentLocation(e.target.checked)}
              className="mt-0.5 rounded accent-emerald-500 cursor-pointer"
            />
            <div>
              <span className="text-xs font-bold text-slate-200 flex items-center gap-1.5">
                <LocateFixed className="w-3.5 h-3.5 text-emerald-400" />
                <span>Partir da minha localização atual (GPS)</span>
              </span>
              <span className="text-[11px] text-slate-400 block mt-0.5">
                Se desmarcado, o Maps traça desde o ponto inicial cadastrado da linha até o retorno final.
              </span>
            </div>
          </label>

          {/* Summary Box */}
          <div className="p-3.5 rounded-xl bg-slate-950/80 border border-slate-800 space-y-2 text-xs">
            <div className="grid grid-cols-3 gap-2 text-center pb-2 border-b border-slate-800/80">
              <div>
                <span className="block text-[10px] text-slate-400">Pontos Enviados</span>
                <span className="font-black text-white font-mono">{summary.points.length}</span>
              </div>
              <div>
                <span className="block text-[10px] text-slate-400">Extensão Total</span>
                <span className="font-black text-emerald-400 font-mono">
                  {summary.totalDistanceKm} km
                </span>
              </div>
              <div>
                <span className="block text-[10px] text-slate-400">Modo</span>
                <span className="font-black text-sky-400">
                  {direction === 'ida_volta' ? 'Ida + Volta' : direction === 'ida' ? 'Ida' : 'Volta'}
                </span>
              </div>
            </div>

            <div className="space-y-1 text-[11px] text-slate-300">
              <div className="flex items-center gap-1.5">
                <MapPin className="w-3.5 h-3.5 text-emerald-400 flex-shrink-0" />
                <span className="truncate">
                  <strong>Início:</strong>{' '}
                  {startFromCurrentLocation ? 'Sua posição GPS atual' : line.origin || 'Origem'}
                </span>
              </div>
              {direction === 'ida_volta' && (
                <div className="flex items-center gap-1.5">
                  <Repeat className="w-3.5 h-3.5 text-amber-400 flex-shrink-0" />
                  <span className="truncate">
                    <strong>Retorno (Meio):</strong> {line.destination || 'Destino'}
                    {!summary.hasSeparateVolta && ' (volta espelhada pela ida)'}
                  </span>
                </div>
              )}
              <div className="flex items-center gap-1.5">
                <MapPin className="w-3.5 h-3.5 text-rose-400 flex-shrink-0" />
                <span className="truncate">
                  <strong>Chegada Final:</strong>{' '}
                  {direction === 'ida' ? line.destination || 'Destino' : line.origin || 'Origem'}
                </span>
              </div>
            </div>
          </div>

          {summary.points.length < 2 && (
            <div className="p-3 rounded-xl bg-rose-950/70 border border-rose-700 text-rose-200 text-xs font-semibold">
              Esta linha ainda não possui pontos suficientes gravados no traçado para abrir no Maps.
            </div>
          )}
        </div>

        {/* Footer */}
        <div className="p-4 border-t border-slate-800 bg-slate-950/60 flex flex-col sm:flex-row items-stretch sm:items-center justify-between gap-2">
          <button
            type="button"
            onClick={handleCopy}
            disabled={summary.points.length < 2}
            className="px-3.5 py-2.5 rounded-xl bg-slate-800 hover:bg-slate-700 disabled:opacity-40 text-slate-200 text-xs font-bold flex items-center justify-center gap-1.5 transition"
          >
            {copied ? (
              <>
                <Check className="w-4 h-4 text-emerald-400" />
                <span className="text-emerald-400">Link Copiado!</span>
              </>
            ) : (
              <>
                <Copy className="w-4 h-4" />
                <span>Copiar Link do Maps</span>
              </>
            )}
          </button>

          {summary.points.length >= 2 ? (
            <a
              href={mapsUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="flex-1 sm:flex-initial px-5 py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-black flex items-center justify-center gap-2 shadow-lg shadow-emerald-950/40 transition"
            >
              <ExternalLink className="w-4 h-4" />
              <span>
                Abrir no Google Maps (
                {direction === 'ida_volta' ? 'Ida + Volta' : direction === 'ida' ? 'Ida' : 'Volta'})
              </span>
            </a>
          ) : (
            <button
              type="button"
              disabled
              className="px-5 py-2.5 rounded-xl bg-slate-800 text-slate-500 text-xs font-black flex items-center justify-center gap-2 opacity-50 cursor-not-allowed"
            >
              <ExternalLink className="w-4 h-4" />
              <span>Abrir no Google Maps</span>
            </button>
          )}
        </div>
      </div>
    </div>
  );
};
