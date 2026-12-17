import { BusLine, RecordedGpsTrack } from '../types/bus';
import { StorageService } from '../services/storage';
import { DrawRouteModal } from './DrawRouteModal';
import {
  X,
  Save,
  Route,
  Navigation,
  RotateCcw,
  Layers,
  ArrowRightLeft,
  CheckCircle,
  AlertCircle,
  Radio,
  PenTool,
  Move,
  Trash2,
  Scissors,
  Plus,
} from 'lucide-react';
import React, { useState } from 'react';

interface EditLineModalProps {
  line: BusLine;
  isOpen: boolean;
  onClose: () => void;
  onSaved: (updatedLine: BusLine) => void;
}

export const EditLineModal: React.FC<EditLineModalProps> = ({
  line,
  isOpen,
  onClose,
  onSaved,
}) => {
  if (!isOpen) return null;

  const [code, setCode] = useState(line.code);
  const [name, setName] = useState(line.name);
  const [origin, setOrigin] = useState(line.origin);
  const [destination, setDestination] = useState(line.destination);
  const [category, setCategory] = useState<BusLine['category']>(line.category);
  const [color, setColor] = useState(line.color);
  const [speedLimit, setSpeedLimit] = useState(line.speedLimit || 50);
  const [frequencyMinutes, setFrequencyMinutes] = useState(line.frequencyMinutes || 12);
  const [operatingDays, setOperatingDays] = useState(line.operatingDays || 'Dias úteis');
  const [activePrefix, setActivePrefix] = useState(line.activePrefix || '02501');

  // Textual street list
  const [streetsIdaText, setStreetsIdaText] = useState((line.streetListIda || []).join('\n'));
  const [streetsVoltaText, setStreetsVoltaText] = useState((line.streetListVolta || []).join('\n'));

  // Path coordinates
  const [pathIda, setPathIda] = useState<[number, number][]>(line.routePathIda || []);
  const [pathVolta, setPathVolta] = useState<[number, number][]>(line.routePathVolta || []);
  const [regenerateStops, setRegenerateStops] = useState(true);

  const [statusMsg, setStatusMsg] = useState<{ text: string; isError?: boolean } | null>(null);

  // Draw modal state
  const [drawModalDir, setDrawModalDir] = useState<'ida' | 'volta' | null>(null);
  const [drawModalAction, setDrawModalAction] = useState<'model' | 'new'>('model');

  // Available GPS tracks
  const recordedTracks: RecordedGpsTrack[] = StorageService.getRecordedTracks();

  const showMsg = (text: string, isError = false) => {
    setStatusMsg({ text, isError });
    setTimeout(() => setStatusMsg(null), 3500);
  };

  // Invert Ida trajectory to Volta
  const handleInvertIdaToVolta = () => {
    if (pathIda.length < 2) {
      showMsg('O traçado de Ida não tem pontos suficientes para inverter.', true);
      return;
    }
    const inverted = [...pathIda].reverse();
    setPathVolta(inverted);
    showMsg(`Traçado de volta gerado por espelhamento da Ida (${inverted.length} pontos)!`);
  };

  // Apply a recorded GPS track
  const handleApplyGpsTrack = (track: RecordedGpsTrack, targetDir: 'ida' | 'volta') => {
    if (targetDir === 'ida') {
      setPathIda(track.points);
    } else {
      setPathVolta(track.points);
    }
    showMsg(`Trajeto GPS "${track.name}" (${track.points.length} pontos) aplicado ao sentido ${targetDir}!`);
  };

  const handleSave = (e: React.FormEvent) => {
    e.preventDefault();

    if (!code.trim() || !name.trim()) {
      showMsg('Código e Nome da linha são obrigatórios.', true);
      return;
    }

    let updatedStopsIda = line.stopsIda;
    let updatedStopsVolta = line.stopsVolta;

    if (regenerateStops) {
      if (pathIda.length >= 2) {
        const count = Math.min(8, Math.max(2, Math.floor(pathIda.length / 10)));
        const newStopsIda: any[] = [];
        for (let i = 0; i < count; i++) {
          const idx = Math.round((i / (count - 1)) * (pathIda.length - 1));
          const pt = pathIda[idx];
          const isFirst = i === 0;
          const isLast = i === count - 1;
          newStopsIda.push({
            id: `stop-ida-${Date.now()}-${i}`,
            name: isFirst ? (origin.trim() || 'Origem') : isLast ? (destination.trim() || 'Destino') : `Parada ${i + 1} (${origin.trim() || 'Rota'})`,
            lat: pt[0],
            lng: pt[1],
            order: i + 1,
            isTerminal: isFirst || isLast,
            landmark: isFirst ? 'Terminal de Origem' : isLast ? 'Terminal de Destino' : 'Ponto ao longo da rota',
          });
        }
        updatedStopsIda = newStopsIda;
      }

      if (pathVolta.length >= 2) {
        const count = Math.min(8, Math.max(2, Math.floor(pathVolta.length / 10)));
        const newStopsVolta: any[] = [];
        for (let i = 0; i < count; i++) {
          const idx = Math.round((i / (count - 1)) * (pathVolta.length - 1));
          const pt = pathVolta[idx];
          const isFirst = i === 0;
          const isLast = i === count - 1;
          newStopsVolta.push({
            id: `stop-volta-${Date.now()}-${i}`,
            name: isFirst ? (destination.trim() || 'Destino') : isLast ? (origin.trim() || 'Origem') : `Parada ${i + 1} (${destination.trim() || 'Rota'})`,
            lat: pt[0],
            lng: pt[1],
            order: i + 1,
            isTerminal: isFirst || isLast,
            landmark: isFirst ? 'Terminal de Destino' : isLast ? 'Terminal de Origem' : 'Ponto ao longo da rota',
          });
        }
        updatedStopsVolta = newStopsVolta;
      }
    }

    let updatedManeuversIda = line.maneuversIda;
    let updatedManeuversVolta = line.maneuversVolta;

    if (pathIda !== line.routePathIda && pathIda.length >= 2) {
      updatedManeuversIda = [
        {
          id: `m-${code.trim()}-i-1`,
          instruction: `Inicie o percurso em ${origin.trim() || 'Origem'}`,
          streetName: origin.trim() || 'Origem',
          turnType: 'straight',
          lat: pathIda[0][0],
          lng: pathIda[0][1],
        },
        {
          id: `m-${code.trim()}-i-end`,
          instruction: `Chegada no destino ${destination.trim() || 'Destino'}`,
          streetName: destination.trim() || 'Destino',
          turnType: 'terminal',
          lat: pathIda[pathIda.length - 1][0],
          lng: pathIda[pathIda.length - 1][1],
        },
      ];
    }

    if (pathVolta !== line.routePathVolta && pathVolta.length >= 2) {
      updatedManeuversVolta = [
        {
          id: `m-${code.trim()}-v-1`,
          instruction: `Inicie o percurso em ${destination.trim() || 'Destino'}`,
          streetName: destination.trim() || 'Destino',
          turnType: 'straight',
          lat: pathVolta[0][0],
          lng: pathVolta[0][1],
        },
        {
          id: `m-${code.trim()}-v-end`,
          instruction: `Chegada no destino ${origin.trim() || 'Origem'}`,
          streetName: origin.trim() || 'Origem',
          turnType: 'terminal',
          lat: pathVolta[pathVolta.length - 1][0],
          lng: pathVolta[pathVolta.length - 1][1],
        },
      ];
    }

    const updatedLine: BusLine = {
      ...line,
      code: code.trim(),
      name: name.trim(),
      origin: origin.trim(),
      destination: destination.trim(),
      category,
      color,
      speedLimit: Number(speedLimit) || 50,
      frequencyMinutes: Number(frequencyMinutes) || 12,
      operatingDays: operatingDays.trim(),
      activePrefix: activePrefix.trim(),
      streetListIda: streetsIdaText
        .split('\n')
        .map((s) => s.trim())
        .filter(Boolean),
      streetListVolta: streetsVoltaText
        .split('\n')
        .map((s) => s.trim())
        .filter(Boolean),
      routePathIda: pathIda,
      routePathVolta: pathVolta,
      stopsIda: updatedStopsIda,
      stopsVolta: updatedStopsVolta,
      maneuversIda: updatedManeuversIda,
      maneuversVolta: updatedManeuversVolta,
    };

    StorageService.updateLine(updatedLine);
    onSaved(updatedLine);
    showMsg('Linha atualizada com sucesso!');
    setTimeout(() => {
      onClose();
    }, 600);
  };

  return (
    <div className="fixed inset-0 z-50 bg-black/80 backdrop-blur-sm flex items-center justify-center p-3 sm:p-4 overflow-y-auto">
      <div className="bg-slate-900 border border-slate-700 w-full max-w-3xl rounded-2xl shadow-2xl overflow-hidden flex flex-col max-h-[92vh] animate-in fade-in zoom-in-95 duration-150">
        {/* Modal Header */}
        <div className="p-4 sm:p-5 border-b border-slate-800 bg-slate-950/60 flex items-center justify-between">
          <div className="flex items-center gap-3">
            <div
              className="w-10 h-10 rounded-xl flex items-center justify-center text-white font-black text-sm shadow-md"
              style={{ backgroundColor: color }}
            >
              {code || '---'}
            </div>
            <div>
              <h2 className="text-base sm:text-lg font-black text-white flex items-center gap-2">
                <span>Editar Rota & Linha</span>
                <span className="text-xs px-2 py-0.5 rounded-md bg-slate-800 text-slate-300 font-normal">
                  ID: {line.id}
                </span>
              </h2>
              <p className="text-xs text-slate-400">
                Altere dados cadastrais, itinerário de vias e traçado no mapa
              </p>
            </div>
          </div>
          <button
            onClick={onClose}
            className="p-2 text-slate-400 hover:text-white rounded-xl hover:bg-slate-800 transition"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Status notification */}
        {statusMsg && (
          <div
            className={`px-4 py-2.5 text-xs font-semibold flex items-center gap-2 ${
              statusMsg.isError
                ? 'bg-rose-950/90 text-rose-200 border-b border-rose-800'
                : 'bg-emerald-950/90 text-emerald-200 border-b border-emerald-800'
            }`}
          >
            {statusMsg.isError ? (
              <AlertCircle className="w-4 h-4 flex-shrink-0" />
            ) : (
              <CheckCircle className="w-4 h-4 flex-shrink-0" />
            )}
            <span>{statusMsg.text}</span>
          </div>
        )}

        {/* Modal Body / Form */}
        <form onSubmit={handleSave} className="flex-1 overflow-y-auto p-4 sm:p-6 space-y-5">
          {/* Section 1: Basic Info */}
          <div className="space-y-3">
            <h3 className="text-xs font-bold text-emerald-400 uppercase tracking-wider flex items-center gap-1.5">
              <Layers className="w-3.5 h-3.5" />
              <span>1. Informações Principais</span>
            </h3>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <div>
                <label className="block text-[11px] font-semibold text-slate-300 mb-1">
                  Código da Linha
                </label>
                <input
                  type="text"
                  required
                  value={code}
                  onChange={(e) => setCode(e.target.value)}
                  placeholder="Ex: 040"
                  className="w-full bg-slate-950 border border-slate-800 rounded-xl px-3 py-2 text-xs text-white focus:border-emerald-500 font-bold"
                />
              </div>

              <div className="sm:col-span-2">
                <label className="block text-[11px] font-semibold text-slate-300 mb-1">
                  Nome da Linha
                </label>
                <input
                  type="text"
                  required
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  placeholder="Ex: Parangaba / Lagoa"
                  className="w-full bg-slate-950 border border-slate-800 rounded-xl px-3 py-2 text-xs text-white focus:border-emerald-500"
                />
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-4 gap-3">
              <div>
                <label className="block text-[11px] font-semibold text-slate-300 mb-1">
                  Origem
                </label>
                <input
                  type="text"
                  value={origin}
                  onChange={(e) => setOrigin(e.target.value)}
                  placeholder="Terminal Parangaba"
                  className="w-full bg-slate-950 border border-slate-800 rounded-xl px-3 py-2 text-xs text-white"
                />
              </div>

              <div>
                <label className="block text-[11px] font-semibold text-slate-300 mb-1">
                  Destino
                </label>
                <input
                  type="text"
                  value={destination}
                  onChange={(e) => setDestination(e.target.value)}
                  placeholder="Terminal Lagoa"
                  className="w-full bg-slate-950 border border-slate-800 rounded-xl px-3 py-2 text-xs text-white"
                />
              </div>

              <div>
                <label className="block text-[11px] font-semibold text-slate-300 mb-1">
                  Categoria
                </label>
                <select
                  value={category}
                  onChange={(e) => setCategory(e.target.value as BusLine['category'])}
                  className="w-full bg-slate-950 border border-slate-800 rounded-xl px-3 py-2 text-xs text-white"
                >
                  <option value="Troncal">Troncal</option>
                  <option value="Inter-terminais">Inter-terminais</option>
                  <option value="Radial">Radial</option>
                  <option value="Circular">Circular</option>
                  <option value="Alimentadora">Alimentadora</option>
                </select>
              </div>

              <div>
                <label className="block text-[11px] font-semibold text-slate-300 mb-1">
                  Cor da Linha
                </label>
                <div className="flex items-center gap-2">
                  <input
                    type="color"
                    value={color}
                    onChange={(e) => setColor(e.target.value)}
                    className="w-9 h-8 rounded-lg cursor-pointer bg-transparent border-0"
                  />
                  <input
                    type="text"
                    value={color}
                    onChange={(e) => setColor(e.target.value)}
                    className="flex-1 bg-slate-950 border border-slate-800 rounded-xl px-2 py-1.5 text-xs text-white font-mono"
                  />
                </div>
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <div>
                <label className="block text-[11px] font-semibold text-slate-300 mb-1">
                  Limite de Velocidade (km/h)
                </label>
                <input
                  type="number"
                  value={speedLimit}
                  onChange={(e) => setSpeedLimit(Number(e.target.value))}
                  className="w-full bg-slate-950 border border-slate-800 rounded-xl px-3 py-2 text-xs text-white font-mono"
                />
              </div>

              <div>
                <label className="block text-[11px] font-semibold text-slate-300 mb-1">
                  Frequência Média (min)
                </label>
                <input
                  type="number"
                  value={frequencyMinutes}
                  onChange={(e) => setFrequencyMinutes(Number(e.target.value))}
                  className="w-full bg-slate-950 border border-slate-800 rounded-xl px-3 py-2 text-xs text-white font-mono"
                />
              </div>

              <div>
                <label className="block text-[11px] font-semibold text-slate-300 mb-1">
                  Dias de Operação
                </label>
                <input
                  type="text"
                  value={operatingDays}
                  onChange={(e) => setOperatingDays(e.target.value)}
                  placeholder="Dias úteis, sábados e domingos"
                  className="w-full bg-slate-950 border border-slate-800 rounded-xl px-3 py-2 text-xs text-white"
                />
              </div>
            </div>
          </div>

          {/* Section 2: Trajectory & GPS Map Path */}
          <div className="space-y-3 pt-3 border-t border-slate-800">
            <div className="flex items-center justify-between">
              <h3 className="text-xs font-bold text-sky-400 uppercase tracking-wider flex items-center gap-1.5">
                <Route className="w-3.5 h-3.5" />
                <span>2. Traçado no Mapa (Coordenadas Reais sobre as Ruas)</span>
              </h3>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              {/* Ida Path Box */}
              <div className="p-3.5 rounded-2xl bg-slate-950/70 border border-slate-800 space-y-2.5">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-bold text-white flex items-center gap-1.5">
                    <span className="w-2.5 h-2.5 rounded-full bg-emerald-500"></span>
                    Sentido IDA: {pathIda.length} pontos
                  </span>
                  <div className="flex items-center gap-1">
                    <button
                      type="button"
                      onClick={() => {
                        setDrawModalAction('model');
                        setDrawModalDir('ida');
                      }}
                      className="px-2 py-1 rounded-lg bg-sky-600/30 hover:bg-sky-600 text-sky-200 border border-sky-500/40 text-[10px] font-bold flex items-center gap-1 transition"
                      title="Ajustar e modelar os pontos da rota atual arrastando no mapa"
                    >
                      <Move className="w-3 h-3 text-sky-400" />
                      <span>Modelar</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setDrawModalAction('new');
                        setDrawModalDir('ida');
                      }}
                      className="px-2 py-1 rounded-lg bg-emerald-600/30 hover:bg-emerald-600 text-emerald-200 border border-emerald-500/40 text-[10px] font-bold flex items-center gap-1 transition"
                      title="Apagar a rota antiga e traçar uma nova do zero"
                    >
                      <PenTool className="w-3 h-3 text-emerald-400" />
                      <span>Nova Rota</span>
                    </button>
                    {pathIda.length > 0 && (
                      <button
                        type="button"
                        onClick={() => {
                          setPathIda([]);
                          showMsg('Traçado de IDA apagado.');
                        }}
                        className="p-1 rounded-lg bg-rose-950/70 hover:bg-rose-900 border border-rose-800/60 text-rose-300 hover:text-white transition"
                        title="Apagar traçado da Ida"
                      >
                        <Trash2 className="w-3 h-3" />
                      </button>
                    )}
                  </div>
                </div>
                <p className="text-[11px] text-slate-400">
                  {pathIda.length > 20
                    ? `Traçado de alta fidelidade (${pathIda.length} coordenadas navegáveis).`
                    : pathIda.length > 0
                    ? `Traçado preliminar (${pathIda.length} pontos).`
                    : 'Nenhum traçado salvo (toque em Nova Rota para desenhar).'}
                </p>

                {/* Apply GPS Track to Ida */}
                {recordedTracks.length > 0 && (
                  <div className="pt-2 border-t border-slate-800/80">
                    <label className="block text-[10px] font-semibold text-purple-300 mb-1 flex items-center gap-1">
                      <Radio className="w-3 h-3 text-purple-400 animate-pulse" />
                      Copiar Trajeto Gravado via GPS para IDA:
                    </label>
                    <div className="flex items-center gap-1.5 flex-wrap">
                      {recordedTracks.slice(0, 3).map((track) => (
                        <button
                          key={track.id}
                          type="button"
                          onClick={() => handleApplyGpsTrack(track, 'ida')}
                          className="px-2 py-1 rounded-lg bg-purple-950/70 hover:bg-purple-900 border border-purple-700/60 text-purple-200 text-[10px] font-medium transition flex items-center gap-1"
                        >
                          <span>{track.name}</span>
                          <span className="text-[9px] text-purple-400 font-mono">
                            ({track.points.length} pts, {track.totalDistanceKm}km)
                          </span>
                        </button>
                      ))}
                    </div>
                  </div>
                )}
              </div>

              {/* Volta Path Box */}
              <div className="p-3.5 rounded-2xl bg-slate-950/70 border border-slate-800 space-y-2.5">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-bold text-white flex items-center gap-1.5">
                    <span className="w-2.5 h-2.5 rounded-full bg-cyan-500"></span>
                    Sentido VOLTA: {pathVolta.length} pontos
                  </span>
                  <div className="flex items-center gap-1">
                    <button
                      type="button"
                      onClick={() => {
                        setDrawModalAction('model');
                        setDrawModalDir('volta');
                      }}
                      className="px-2 py-1 rounded-lg bg-sky-600/30 hover:bg-sky-600 text-sky-200 border border-sky-500/40 text-[10px] font-bold flex items-center gap-1 transition"
                      title="Ajustar e modelar os pontos da volta arrastando no mapa"
                    >
                      <Move className="w-3 h-3 text-sky-400" />
                      <span>Modelar</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setDrawModalAction('new');
                        setDrawModalDir('volta');
                      }}
                      className="px-2 py-1 rounded-lg bg-cyan-600/30 hover:bg-cyan-600 text-cyan-200 border border-cyan-500/40 text-[10px] font-bold flex items-center gap-1 transition"
                      title="Apagar a volta antiga e traçar uma nova do zero"
                    >
                      <PenTool className="w-3 h-3 text-cyan-400" />
                      <span>Nova Rota</span>
                    </button>
                    <button
                      type="button"
                      onClick={handleInvertIdaToVolta}
                      title="Copiar e inverter traçado da ida para a volta"
                      className="px-2 py-1 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-200 text-[10px] font-bold flex items-center gap-1 transition"
                    >
                      <ArrowRightLeft className="w-3 h-3 text-cyan-400" />
                      <span className="hidden sm:inline">Inverter Ida</span>
                    </button>
                    {pathVolta.length > 0 && (
                      <button
                        type="button"
                        onClick={() => {
                          setPathVolta([]);
                          showMsg('Traçado de VOLTA apagado.');
                        }}
                        className="p-1 rounded-lg bg-rose-950/70 hover:bg-rose-900 border border-rose-800/60 text-rose-300 hover:text-white transition"
                        title="Apagar traçado da Volta"
                      >
                        <Trash2 className="w-3 h-3" />
                      </button>
                    )}
                  </div>
                </div>
                <p className="text-[11px] text-slate-400">
                  {pathVolta.length > 20
                    ? `Traçado de volta com ${pathVolta.length} coordenadas pelas ruas.`
                    : pathVolta.length > 0
                    ? `Traçado preliminar (${pathVolta.length} pontos).`
                    : 'Nenhum traçado salvo (toque em Nova Rota para desenhar).'}
                </p>

                {/* Apply GPS Track to Volta */}
                {recordedTracks.length > 0 && (
                  <div className="pt-2 border-t border-slate-800/80">
                    <label className="block text-[10px] font-semibold text-purple-300 mb-1 flex items-center gap-1">
                      <Radio className="w-3 h-3 text-purple-400 animate-pulse" />
                      Copiar Trajeto Gravado via GPS para VOLTA:
                    </label>
                    <div className="flex items-center gap-1.5 flex-wrap">
                      {recordedTracks.slice(0, 3).map((track) => (
                        <button
                          key={track.id}
                          type="button"
                          onClick={() => handleApplyGpsTrack(track, 'volta')}
                          className="px-2 py-1 rounded-lg bg-purple-950/70 hover:bg-purple-900 border border-purple-700/60 text-purple-200 text-[10px] font-medium transition flex items-center gap-1"
                        >
                          <span>{track.name}</span>
                          <span className="text-[9px] text-purple-400 font-mono">
                            ({track.points.length} pts, {track.totalDistanceKm}km)
                          </span>
                        </button>
                      ))}
                    </div>
                  </div>
                )}
              </div>
            </div>
          </div>

          {/* Section 3: Textual Street List (Itinerário das Ruas) */}
          <div className="space-y-3 pt-3 border-t border-slate-800">
            <h3 className="text-xs font-bold text-amber-400 uppercase tracking-wider flex items-center gap-1.5">
              <Navigation className="w-3.5 h-3.5" />
              <span>3. Ruas Percorridas (Itinerário Descritivo para o Motorista)</span>
            </h3>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="block text-[11px] font-semibold text-slate-300 mb-1">
                  Ruas do Sentido IDA (uma por linha)
                </label>
                <textarea
                  rows={4}
                  value={streetsIdaText}
                  onChange={(e) => setStreetsIdaText(e.target.value)}
                  placeholder="Rua Carlos Amora&#10;Rua Gomes Brasil&#10;Avenida Osório de Paiva"
                  className="w-full bg-slate-950 border border-slate-800 rounded-xl p-2.5 text-xs text-white font-mono leading-relaxed resize-none"
                />
              </div>

              <div>
                <label className="block text-[11px] font-semibold text-slate-300 mb-1">
                  Ruas do Sentido VOLTA (uma por linha)
                </label>
                <textarea
                  rows={4}
                  value={streetsVoltaText}
                  onChange={(e) => setStreetsVoltaText(e.target.value)}
                  placeholder="Avenida Augusto dos Anjos&#10;Rua Dom Pedro II&#10;Terminal Parangaba"
                  className="w-full bg-slate-950 border border-slate-800 rounded-xl p-2.5 text-xs text-white font-mono leading-relaxed resize-none"
                />
              </div>
            </div>
          </div>

          {/* Regenerate Stops Checkbox */}
          <div className="bg-slate-950/60 p-3 rounded-xl border border-slate-800 flex items-center gap-3">
            <input
              type="checkbox"
              id="regenStops"
              checked={regenerateStops}
              onChange={(e) => setRegenerateStops(e.target.checked)}
              className="w-4 h-4 rounded accent-emerald-500 cursor-pointer flex-shrink-0"
            />
            <label htmlFor="regenStops" className="text-xs text-slate-200 cursor-pointer font-medium leading-tight">
              🔄 Atualizar e realinhar paradas automaticamente ao longo do novo traçado (remove paradas antigas que ficaram fora da nova rota)
            </label>
          </div>

          {/* Modal Footer */}
          <div className="flex items-center justify-between pt-4 border-t border-slate-800">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-300 text-xs font-semibold transition"
            >
              Cancelar
            </button>

            <button
              type="submit"
              className="px-5 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-black flex items-center gap-2 shadow-lg shadow-emerald-950/40 transition"
            >
              <Save className="w-4 h-4" />
              <span>Salvar Alterações da Rota</span>
            </button>
          </div>
        </form>
      </div>

      {drawModalDir && (
        <DrawRouteModal
          isOpen={!!drawModalDir}
          onClose={() => setDrawModalDir(null)}
          lineCode={code}
          lineName={name}
          direction={drawModalDir}
          initialPath={drawModalDir === 'ida' ? pathIda : pathVolta}
          startAction={drawModalAction}
          onSave={(newPath) => {
            if (drawModalDir === 'ida') {
              setPathIda(newPath);
            } else {
              setPathVolta(newPath);
            }
            setDrawModalDir(null);
          }}
        />
      )}
    </div>
  );
};
