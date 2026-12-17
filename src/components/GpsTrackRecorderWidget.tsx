import React, { useState, useEffect } from 'react';
import {
  Radio,
  Play,
  Pause,
  Square,
  Copy,
  MapPin,
  Trash2,
  CheckCircle,
  Navigation,
  ChevronUp,
  ChevronDown,
  PlusCircle,
  X,
} from 'lucide-react';
import { useGpsRecorder } from '../hooks/useGpsRecorder';
import { BusLine, RecordedGpsTrack } from '../types/bus';
import { CreateLineFromGpsModal } from './CreateLineFromGpsModal';

interface GpsTrackRecorderWidgetProps {
  currentLine?: BusLine | null;
  currentDirection?: 'ida' | 'volta';
  allLines: BusLine[];
  onLineUpdated?: (updatedLine: BusLine) => void;
  onLineCreated?: (newLine: BusLine) => void;
  currentCoords?: [number, number];
  isSimulatingBus?: boolean;
  onClose?: () => void;
}

export const GpsTrackRecorderWidget: React.FC<GpsTrackRecorderWidgetProps> = ({
  currentLine,
  currentDirection = 'ida',
  allLines,
  onLineUpdated,
  onLineCreated,
  currentCoords,
  isSimulatingBus,
  onClose,
}) => {
  const {
    isRecording,
    isPaused,
    points,
    markedStops,
    totalDistanceKm,
    durationSeconds,
    currentAccuracy,
    currentSpeedKmh,
    startRecording,
    pauseRecording,
    resumeRecording,
    stopRecording,
    reset,
    addPoint,
    markStop,
    copyToLine,
  } = useGpsRecorder();

  const [isExpanded, setIsExpanded] = useState(true);
  const [showCopyModal, setShowCopyModal] = useState(false);
  const [showCreateNewModal, setShowCreateNewModal] = useState(false);
  const [createTrackSnapshot, setCreateTrackSnapshot] = useState<RecordedGpsTrack | null>(null);
  const [targetLineId, setTargetLineId] = useState<string>(currentLine?.id || allLines[0]?.id || '');
  const [targetDirection, setTargetDirection] = useState<'ida' | 'volta'>(currentDirection);
  const [importMarkedStops, setImportMarkedStops] = useState(false);
  const [isCopying, setIsCopying] = useState(false);
  const [confirmDiscard, setConfirmDiscard] = useState(false);
  const [feedback, setFeedback] = useState<{ text: string; isError?: boolean } | null>(null);

  // Keep targetLineId and targetDirection in sync with open line when modal is closed
  useEffect(() => {
    if (currentLine?.id) {
      setTargetLineId(currentLine.id);
    } else if (allLines.length > 0 && !targetLineId) {
      setTargetLineId(allLines[0].id);
    }
  }, [currentLine?.id, allLines, targetLineId]);

  useEffect(() => {
    if (!showCopyModal) {
      setTargetDirection(currentDirection);
    }
  }, [currentDirection, showCopyModal]);

  // Feed simulator coordinates to recorder ONLY if user is actively running test simulation
  useEffect(() => {
    if (isRecording && !isPaused && isSimulatingBus && currentCoords) {
      addPoint(currentCoords[0], currentCoords[1], 3, currentSpeedKmh || 30);
    }
  }, [isRecording, isPaused, isSimulatingBus, currentCoords, addPoint, currentSpeedKmh]);

  const showFeedback = (text: string, isError = false) => {
    setFeedback({ text, isError });
    setTimeout(() => setFeedback(null), 4000);
  };

  const formatTime = (secs: number) => {
    const m = Math.floor(secs / 60);
    const s = secs % 60;
    return `${m.toString().padStart(2, '0')}:${s.toString().padStart(2, '0')}`;
  };

  const handleStart = () => {
    setConfirmDiscard(false);
    startRecording();
    setIsExpanded(true);
    showFeedback('Gravação GPS iniciada! Acompanhe sua posição no mapa.');
  };

  const handleMarkStop = () => {
    const num = markedStops.length + 1;
    const defaultName = `Parada #${num}`;
    markStop(defaultName);
    showFeedback(`Parada "${defaultName}" marcada nas coordenadas atuais.`);
  };

  const handleOpenCopyModal = () => {
    if (points.length < 2) {
      showFeedback('Grave pelo menos 2 pontos GPS antes de atualizar a linha.', true);
      return;
    }
    if (allLines.length === 0) {
      handleOpenCreateNewModal();
      return;
    }
    if (currentLine?.id) {
      setTargetLineId(currentLine.id);
    }
    setTargetDirection(currentDirection);
    // Only pre-check stop replacement if user actively marked 3+ stops along the ride
    setImportMarkedStops(markedStops.length >= 3);
    setShowCopyModal(true);
  };

  const handleOpenCreateNewModal = () => {
    if (points.length < 2) {
      showFeedback('Grave pelo menos 2 pontos GPS antes de criar a linha.', true);
      return;
    }
    const snapshot: RecordedGpsTrack = {
      id: 'gps-track-' + Date.now(),
      name: `Linha Gravada ${new Date().toLocaleDateString('pt-BR')} ${new Date().toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' })}`,
      timestamp: new Date().toISOString(),
      points: [...points],
      markedStops: [...markedStops],
      totalDistanceKm: Number(totalDistanceKm.toFixed(2)),
      durationSeconds,
    };
    setCreateTrackSnapshot(snapshot);
    setShowCreateNewModal(true);
  };

  const handleConfirmCopy = async () => {
    setIsCopying(true);
    try {
      const res = await copyToLine(targetLineId, targetDirection, {
        importMarkedStops,
      });

      if (res.success && res.updatedLine) {
        if (isRecording) {
          stopRecording();
        }
        showFeedback(res.message);
        if (onLineUpdated) {
          onLineUpdated(res.updatedLine);
        }
        setShowCopyModal(false);
      } else {
        showFeedback(res.message, true);
      }
    } catch (err) {
      console.error(err);
      showFeedback('Erro ao copiar trajeto para o mapa da linha.', true);
    } finally {
      setIsCopying(false);
    }
  };

  return (
    <>
      {/* Floating GPS Recorder Panel on the map */}
      <div className="absolute top-14 sm:top-16 left-2 right-2 sm:left-auto sm:right-3 z-30 flex flex-col items-stretch sm:items-end gap-2 sm:max-w-sm">
        {/* Feedback alert */}
        {feedback && (
          <div
            className={`px-3 py-2 rounded-xl text-xs font-bold shadow-xl border flex items-center gap-2 backdrop-blur-md animate-in fade-in slide-in-from-top-2 duration-150 ${
              feedback.isError
                ? 'bg-rose-950/90 text-rose-200 border-rose-700'
                : 'bg-emerald-950/90 text-emerald-200 border-emerald-700'
            }`}
          >
            <CheckCircle className="w-4 h-4 flex-shrink-0" />
            <span>{feedback.text}</span>
          </div>
        )}

        {/* Main Recorder Card */}
        <div className="bg-slate-900/95 border border-slate-700/80 rounded-2xl shadow-2xl backdrop-blur-md overflow-hidden transition-all duration-200 w-full sm:w-80">
          {/* Header Strip */}
          <div
            className={`px-3.5 py-2.5 flex items-center justify-between cursor-pointer border-b ${
              isRecording
                ? 'bg-purple-950/70 border-purple-800/80'
                : 'bg-slate-950/80 border-slate-800'
            }`}
            onClick={() => setIsExpanded(!isExpanded)}
          >
            <div className="flex items-center gap-2">
              <span className="relative flex h-3 w-3">
                {isRecording && !isPaused && (
                  <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-purple-400 opacity-75"></span>
                )}
                <span
                  className={`relative inline-flex rounded-full h-3 w-3 ${
                    isRecording
                      ? isPaused
                        ? 'bg-amber-400'
                        : 'bg-purple-500'
                      : 'bg-slate-500'
                  }`}
                ></span>
              </span>
              <span className="text-xs font-black text-white flex items-center gap-1.5">
                <Radio className="w-3.5 h-3.5 text-purple-400" />
                <span>
                  {isRecording
                    ? isPaused
                      ? 'GPS Pausado'
                      : 'Gravando Trajeto GPS...'
                    : 'Copiador de Trajeto GPS'}
                </span>
              </span>
            </div>

            <div className="flex items-center gap-1.5">
              {(isRecording || points.length > 0) && (
                <span className="text-[11px] font-mono font-bold text-purple-300 tabular-nums">
                  {formatTime(durationSeconds)}
                </span>
              )}
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  setIsExpanded(!isExpanded);
                }}
                className="text-slate-400 hover:text-white p-1 rounded-md"
                title={isExpanded ? 'Recolher' : 'Expandir'}
              >
                {isExpanded ? <ChevronUp className="w-4 h-4" /> : <ChevronDown className="w-4 h-4" />}
              </button>
              {onClose && (
                <button
                  type="button"
                  onClick={(e) => {
                    e.stopPropagation();
                    onClose();
                  }}
                  className="text-slate-400 hover:text-white p-1 rounded-md hover:bg-slate-800"
                  title="Fechar painel"
                >
                  <X className="w-4 h-4" />
                </button>
              )}
            </div>
          </div>

          {/* Quick Stats bar if recording or has points */}
          {(isRecording || points.length > 0) && (
            <div className="px-3.5 py-2 bg-purple-950/30 border-b border-purple-900/40 grid grid-cols-3 gap-1 text-center">
              <div>
                <span className="block text-[9px] uppercase font-semibold text-purple-300/80">
                  Pontos
                </span>
                <span className="text-xs font-black text-white font-mono">{points.length}</span>
              </div>
              <div>
                <span className="block text-[9px] uppercase font-semibold text-purple-300/80">
                  Distância
                </span>
                <span className="text-xs font-black text-white font-mono">
                  {totalDistanceKm.toFixed(2)} km
                </span>
              </div>
              <div>
                <span className="block text-[9px] uppercase font-semibold text-purple-300/80">
                  Precisão
                </span>
                <span className="text-xs font-black text-white font-mono">
                  {currentAccuracy ? `±${currentAccuracy}m` : 'Alta'}
                </span>
              </div>
            </div>
          )}

          {/* Expanded Controls */}
          {isExpanded && (
            <div className="p-3.5 space-y-2.5">
              <p className="text-[11px] text-slate-400 leading-tight">
                Grave a trilha real percorrida pelo veículo no mapa para criar uma nova linha ou
                atualizar um percurso salvo.
              </p>

              {/* Action Buttons */}
              {!isRecording ? (
                <div className="flex flex-col gap-2">
                  <button
                    onClick={handleStart}
                    className="w-full py-2 px-3 rounded-xl bg-purple-600 hover:bg-purple-500 text-white font-black text-xs flex items-center justify-center gap-2 shadow-lg shadow-purple-950/40 transition"
                  >
                    <Play className="w-4 h-4 fill-white" />
                    <span>
                      {points.length >= 2 ? 'Iniciar Nova Gravação GPS' : 'Iniciar Gravação de Trajeto Real'}
                    </span>
                  </button>

                  {points.length >= 2 && (
                    <>
                      {currentLine && allLines.length > 0 ? (
                        <>
                          <button
                            onClick={handleOpenCopyModal}
                            className="w-full py-2 px-3 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white font-black text-xs flex items-center justify-center gap-2 shadow-md transition"
                          >
                            <Copy className="w-4 h-4" />
                            <span>Atualizar Linha {currentLine.code} ({currentDirection.toUpperCase()})</span>
                          </button>
                          <button
                            onClick={handleOpenCreateNewModal}
                            className="w-full py-1.5 px-3 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-200 font-bold text-xs flex items-center justify-center gap-2 transition"
                          >
                            <PlusCircle className="w-3.5 h-3.5" />
                            <span>Criar Nova Linha com Trajeto</span>
                          </button>
                        </>
                      ) : (
                        <>
                          <button
                            onClick={handleOpenCreateNewModal}
                            className="w-full py-2 px-3 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white font-black text-xs flex items-center justify-center gap-2 shadow-md transition"
                          >
                            <PlusCircle className="w-4 h-4" />
                            <span>Criar Nova Linha com Trajeto</span>
                          </button>

                          {allLines.length > 0 && (
                            <button
                              onClick={handleOpenCopyModal}
                              className="w-full py-1.5 px-3 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-200 font-bold text-xs flex items-center justify-center gap-2 transition"
                            >
                              <Copy className="w-3.5 h-3.5" />
                              <span>Atualizar Linha Existente...</span>
                            </button>
                          )}
                        </>
                      )}
                    </>
                  )}
                </div>
              ) : (
                <div className="space-y-2">
                  <div className="grid grid-cols-2 gap-2">
                    {isPaused ? (
                      <button
                        onClick={resumeRecording}
                        className="py-1.5 px-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white font-bold text-xs flex items-center justify-center gap-1.5 transition"
                      >
                        <Play className="w-3.5 h-3.5 fill-white" />
                        <span>Retomar</span>
                      </button>
                    ) : (
                      <button
                        onClick={pauseRecording}
                        className="py-1.5 px-2.5 rounded-xl bg-amber-600 hover:bg-amber-500 text-white font-bold text-xs flex items-center justify-center gap-1.5 transition"
                      >
                        <Pause className="w-3.5 h-3.5" />
                        <span>Pausar</span>
                      </button>
                    )}

                    <button
                      onClick={handleMarkStop}
                      className="py-1.5 px-2.5 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-200 font-bold text-xs flex items-center justify-center gap-1.5 transition"
                    >
                      <MapPin className="w-3.5 h-3.5 text-emerald-400" />
                      <span>+ Parada ({markedStops.length})</span>
                    </button>
                  </div>

                  {currentLine && allLines.length > 0 ? (
                    <>
                      <button
                        onClick={handleOpenCopyModal}
                        className="w-full py-2 px-3 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white font-black text-xs flex items-center justify-center gap-2 shadow-md transition"
                      >
                        <Copy className="w-4 h-4" />
                        <span>Atualizar Linha {currentLine.code} ({currentDirection.toUpperCase()})</span>
                      </button>
                      <button
                        onClick={handleOpenCreateNewModal}
                        className="w-full py-1.5 px-3 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-200 font-bold text-xs flex items-center justify-center gap-2 transition"
                      >
                        <PlusCircle className="w-3.5 h-3.5" />
                        <span>Criar Nova Linha com este Trajeto</span>
                      </button>
                    </>
                  ) : (
                    <>
                      <button
                        onClick={handleOpenCreateNewModal}
                        className="w-full py-2 px-3 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white font-black text-xs flex items-center justify-center gap-2 shadow-md transition"
                      >
                        <PlusCircle className="w-4 h-4" />
                        <span>Criar Nova Linha com este Trajeto</span>
                      </button>

                      {allLines.length > 0 && (
                        <button
                          onClick={handleOpenCopyModal}
                          className="w-full py-1.5 px-3 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-200 font-bold text-xs flex items-center justify-center gap-2 transition"
                        >
                          <Copy className="w-3.5 h-3.5" />
                          <span>Atualizar Linha Existente...</span>
                        </button>
                      )}
                    </>
                  )}

                  <div className="flex items-center justify-between pt-1 text-[11px]">
                    <button
                      onClick={() => {
                        stopRecording();
                        showFeedback('Trajeto finalizado e salvo no histórico.');
                      }}
                      className="text-slate-300 hover:text-white flex items-center gap-1 transition font-semibold"
                    >
                      <Square className="w-3 h-3 text-rose-400 fill-rose-400" />
                      <span>Finalizar</span>
                    </button>

                    {!confirmDiscard ? (
                      <button
                        onClick={() => setConfirmDiscard(true)}
                        className="text-slate-500 hover:text-rose-400 flex items-center gap-1 transition"
                      >
                        <Trash2 className="w-3 h-3" />
                        <span>Descartar</span>
                      </button>
                    ) : (
                      <div className="flex items-center gap-1.5">
                        <button
                          onClick={() => {
                            reset();
                            setConfirmDiscard(false);
                            showFeedback('Gravação descartada.');
                          }}
                          className="text-rose-400 font-bold hover:underline"
                        >
                          Confirmar
                        </button>
                        <button
                          onClick={() => setConfirmDiscard(false)}
                          className="text-slate-400 hover:text-white"
                        >
                          Não
                        </button>
                      </div>
                    )}
                  </div>
                </div>
              )}
            </div>
          )}
        </div>
      </div>

      {/* Modal: Criar Nova Linha diretamente do Trajeto GPS */}
      {showCreateNewModal && createTrackSnapshot && (
        <CreateLineFromGpsModal
          track={createTrackSnapshot}
          isOpen={showCreateNewModal}
          onClose={() => setShowCreateNewModal(false)}
          onSuccess={(msg, newLine) => {
            if (isRecording) {
              stopRecording();
            }
            showFeedback(msg);
            if (newLine && onLineCreated) {
              onLineCreated(newLine);
            }
          }}
        />
      )}

      {/* Modal: Copiar Trajeto para Linha Existente */}
      {showCopyModal && allLines.length > 0 && (
        <div className="fixed inset-0 z-50 bg-black/80 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="bg-slate-900 border border-slate-700 w-full max-w-md rounded-2xl shadow-2xl p-5 space-y-4 animate-in fade-in zoom-in-95 duration-150">
            <div className="flex items-center justify-between border-b border-slate-800 pb-3">
              <div className="flex items-center gap-2">
                <div className="w-8 h-8 rounded-xl bg-purple-600 flex items-center justify-center text-white">
                  <Copy className="w-4 h-4" />
                </div>
                <div>
                  <h3 className="text-sm font-black text-white">Copiar Trajeto GPS para Linha</h3>
                  <p className="text-[11px] text-slate-400">
                    Substitua o itinerário no mapa pelo percurso gravado
                  </p>
                </div>
              </div>
            </div>

            {/* Trajectory summary info */}
            <div className="p-3 rounded-xl bg-slate-950 border border-slate-800 grid grid-cols-3 gap-2 text-center text-xs">
              <div>
                <span className="text-[10px] text-slate-400 block">Pontos GPS</span>
                <span className="font-bold text-white font-mono">{points.length}</span>
              </div>
              <div>
                <span className="text-[10px] text-slate-400 block">Distância</span>
                <span className="font-bold text-white font-mono">{totalDistanceKm.toFixed(2)} km</span>
              </div>
              <div>
                <span className="text-[10px] text-slate-400 block">Paradas Marcadas</span>
                <span className="font-bold text-white font-mono">{markedStops.length}</span>
              </div>
            </div>

            {/* Target Line Select */}
            <div className="space-y-1.5">
              <label className="block text-[11px] font-semibold text-slate-300">
                Selecione a Linha de Destino:
              </label>
              <select
                value={targetLineId}
                onChange={(e) => setTargetLineId(e.target.value)}
                className="w-full bg-slate-950 border border-slate-800 rounded-xl px-3 py-2 text-xs text-white font-bold"
              >
                {allLines.map((line) => (
                  <option key={line.id} value={line.id}>
                    {line.code} - {line.name}
                  </option>
                ))}
              </select>
            </div>

            {/* Target Direction */}
            <div className="space-y-1.5">
              <label className="block text-[11px] font-semibold text-slate-300">
                Sentido a Substituir no Mapa:
              </label>
              <div className="grid grid-cols-2 gap-2">
                <button
                  type="button"
                  onClick={() => setTargetDirection('ida')}
                  className={`p-2.5 rounded-xl border text-xs font-bold transition flex flex-col items-center gap-1 ${
                    targetDirection === 'ida'
                      ? 'bg-emerald-950/80 border-emerald-500 text-emerald-200'
                      : 'bg-slate-950 border-slate-800 text-slate-400 hover:text-white'
                  }`}
                >
                  <Navigation className="w-4 h-4 text-emerald-400" />
                  <span>Sentido IDA</span>
                </button>

                <button
                  type="button"
                  onClick={() => setTargetDirection('volta')}
                  className={`p-2.5 rounded-xl border text-xs font-bold transition flex flex-col items-center gap-1 ${
                    targetDirection === 'volta'
                      ? 'bg-cyan-950/80 border-cyan-500 text-cyan-200'
                      : 'bg-slate-950 border-slate-800 text-slate-400 hover:text-white'
                  }`}
                >
                  <Navigation className="w-4 h-4 text-cyan-400 rotate-180" />
                  <span>Sentido VOLTA</span>
                </button>
              </div>
            </div>

            {/* Options */}
            <div className="space-y-2 pt-1 text-xs">
              {markedStops.length > 0 ? (
                <label className="flex items-start gap-2 cursor-pointer p-2.5 rounded-xl bg-slate-950 border border-slate-800">
                  <input
                    type="checkbox"
                    checked={importMarkedStops}
                    onChange={(e) => setImportMarkedStops(e.target.checked)}
                    className="rounded-sm bg-slate-950 border-slate-700 text-purple-600 focus:ring-0 mt-0.5"
                  />
                  <div>
                    <span className="font-semibold text-slate-200">
                      Substituir paradas atuais pelas {markedStops.length} marcadas no GPS
                    </span>
                    <span className="text-[10px] text-slate-400 block">
                      Se desmarcado, apenas o desenho do trajeto nas ruas será atualizado e as paradas cadastradas continuam salvas.
                    </span>
                  </div>
                </label>
              ) : (
                <div className="p-2.5 rounded-xl bg-slate-950 border border-slate-800 text-[11px] text-slate-400">
                  Apenas o traçado nas ruas deste sentido será atualizado. As paradas já cadastradas da linha serão mantidas.
                </div>
              )}
            </div>

            {/* Actions */}
            <div className="flex items-center justify-end gap-2 pt-2 border-t border-slate-800">
              <button
                type="button"
                onClick={() => setShowCopyModal(false)}
                className="px-3 py-1.5 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-300 text-xs font-semibold"
              >
                Cancelar
              </button>
              <button
                type="button"
                onClick={handleConfirmCopy}
                disabled={isCopying}
                className="px-4 py-2 rounded-xl bg-purple-600 hover:bg-purple-500 disabled:opacity-50 text-white text-xs font-black flex items-center gap-1.5 shadow-lg shadow-purple-950/40 transition"
              >
                {isCopying ? (
                  <span>Copiando...</span>
                ) : (
                  <>
                    <CheckCircle className="w-4 h-4" />
                    <span>Copiar Trajeto para Linha</span>
                  </>
                )}
              </button>
            </div>
          </div>
        </div>
      )}
    </>
  );
};
