import React, { useEffect, useRef, useState, useMemo } from 'react';
import L from 'leaflet';
import 'leaflet/dist/leaflet.css';
import {
  X,
  Save,
  RotateCcw,
  Trash2,
  PenTool,
  MousePointer,
  CheckCircle,
  Info,
  Scissors,
  Route,
  Move,
  Plus,
  RefreshCw,
  Sparkles,
} from 'lucide-react';

interface DrawRouteModalProps {
  isOpen: boolean;
  onClose: () => void;
  lineCode: string;
  lineName: string;
  direction: 'ida' | 'volta';
  initialPath: [number, number][];
  startAction?: 'model' | 'new';
  onSave: (newPath: [number, number][]) => void;
}

export const DrawRouteModal: React.FC<DrawRouteModalProps> = ({
  isOpen,
  onClose,
  lineCode,
  lineName,
  direction,
  initialPath,
  startAction = 'model',
  onSave,
}) => {
  if (!isOpen) return null;

  const mapContainerRef = useRef<HTMLDivElement>(null);
  const mapInstanceRef = useRef<L.Map | null>(null);
  const polylineRef = useRef<L.Polyline | null>(null);
  const handlesLayerRef = useRef<L.LayerGroup | null>(null);

  // Initialize path according to startAction
  const [path, setPath] = useState<[number, number][]>(() => {
    return startAction === 'new' ? [] : initialPath || [];
  });

  const [mode, setMode] = useState<'model' | 'click' | 'cut' | 'freehand'>(() => {
    return startAction === 'new' ? 'click' : 'model';
  });

  const [isDrawing, setIsDrawing] = useState(false);
  const [isCalculatingOsrm, setIsCalculatingOsrm] = useState(false);
  const [confirmClear, setConfirmClear] = useState(false);
  const [selectedCutIndex, setSelectedCutIndex] = useState<number | null>(null);
  const [statusMsg, setStatusMsg] = useState<{ text: string; isError?: boolean } | null>(null);

  const showMsg = (text: string, isError = false) => {
    setStatusMsg({ text, isError });
    setTimeout(() => setStatusMsg(null), 4000);
  };

  // Approximate distance
  const totalDistanceKm = useMemo(() => {
    if (path.length < 2) return '0.00';
    let dist = 0;
    for (let i = 0; i < path.length - 1; i++) {
      const p1 = L.latLng(path[i][0], path[i][1]);
      const p2 = L.latLng(path[i + 1][0], path[i + 1][1]);
      dist += p1.distanceTo(p2);
    }
    return (dist / 1000).toFixed(2);
  }, [path]);

  // Initialize Map
  useEffect(() => {
    if (!mapContainerRef.current) return;

    if (!mapInstanceRef.current) {
      const initialCenter: [number, number] =
        initialPath && initialPath.length > 0 ? initialPath[0] : [-3.7319, -38.5267];

      const map = L.map(mapContainerRef.current, {
        center: initialCenter,
        zoom: 14,
        zoomControl: false,
        dragging: true,
      });

      L.control.zoom({ position: 'bottomright' }).addTo(map);

      L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', {
        attribution: '&copy; OpenStreetMap contributors',
        maxZoom: 19,
      }).addTo(map);

      const handlesLayer = L.layerGroup().addTo(map);
      handlesLayerRef.current = handlesLayer;

      const polyline = L.polyline(path, {
        color: direction === 'ida' ? '#10b981' : '#06b6d4',
        weight: 5,
        opacity: 0.9,
        lineCap: 'round',
        lineJoin: 'round',
      }).addTo(map);
      polylineRef.current = polyline;

      // Fit bounds if initial path exists
      if (initialPath && initialPath.length >= 2) {
        try {
          map.fitBounds(polyline.getBounds(), { padding: [40, 40] });
        } catch {}
      }

      // Map click handler for 'click' mode
      map.on('click', (e: L.LeafletMouseEvent) => {
        // Only append point if in 'click' mode
        setMode((currentMode) => {
          if (currentMode === 'click') {
            const newPt: [number, number] = [Number(e.latlng.lat.toFixed(5)), Number(e.latlng.lng.toFixed(5))];
            setPath((prev) => [...prev, newPt]);
          }
          return currentMode;
        });
      });

      // Freehand drawing handlers
      const domContainer = map.getContainer();
      domContainer.addEventListener('contextmenu', (e) => e.preventDefault());

      let isPanningWithRight = false;
      let lastX = 0;
      let lastY = 0;

      const handleMouseDown = (e: MouseEvent) => {
        if (e.button === 2) {
          isPanningWithRight = true;
          lastX = e.clientX;
          lastY = e.clientY;
          e.preventDefault();
          return;
        }

        setMode((currentMode) => {
          if (e.button === 0 && currentMode === 'freehand') {
            setIsDrawing(true);
            const containerPoint = L.point(
              e.clientX - domContainer.getBoundingClientRect().left,
              e.clientY - domContainer.getBoundingClientRect().top
            );
            const latlng = map.containerPointToLatLng(containerPoint);
            setPath((prev) => [...prev, [Number(latlng.lat.toFixed(5)), Number(latlng.lng.toFixed(5))]]);
          }
          return currentMode;
        });
      };

      const handleMouseMove = (e: MouseEvent) => {
        if (isPanningWithRight) {
          const dx = e.clientX - lastX;
          const dy = e.clientY - lastY;
          lastX = e.clientX;
          lastY = e.clientY;
          map.panBy([-dx, -dy], { animate: false });
          return;
        }

        setMode((currentMode) => {
          if (currentMode === 'freehand') {
            setIsDrawing((drawing) => {
              if (drawing) {
                const containerPoint = L.point(
                  e.clientX - domContainer.getBoundingClientRect().left,
                  e.clientY - domContainer.getBoundingClientRect().top
                );
                const latlng = map.containerPointToLatLng(containerPoint);
                setPath((prev) => {
                  const last = prev[prev.length - 1];
                  if (
                    last &&
                    Math.abs(last[0] - latlng.lat) < 0.00015 &&
                    Math.abs(last[1] - latlng.lng) < 0.00015
                  ) {
                    return prev;
                  }
                  return [...prev, [Number(latlng.lat.toFixed(5)), Number(latlng.lng.toFixed(5))]];
                });
              }
              return drawing;
            });
          }
          return currentMode;
        });
      };

      const handleMouseUp = (e: MouseEvent) => {
        if (e.button === 2) {
          isPanningWithRight = false;
        }
        setIsDrawing(false);
      };

      domContainer.addEventListener('mousedown', handleMouseDown);
      window.addEventListener('mousemove', handleMouseMove);
      window.addEventListener('mouseup', handleMouseUp);

      mapInstanceRef.current = map;

      return () => {
        domContainer.removeEventListener('contextmenu', (e) => e.preventDefault());
        domContainer.removeEventListener('mousedown', handleMouseDown);
        window.removeEventListener('mousemove', handleMouseMove);
        window.removeEventListener('mouseup', handleMouseUp);
        map.remove();
        mapInstanceRef.current = null;
      };
    }
  }, []);

  // Update Polyline & Interactive Handle Markers
  useEffect(() => {
    if (!mapInstanceRef.current || !polylineRef.current) return;

    polylineRef.current.setLatLngs(path);

    const layer = handlesLayerRef.current;
    if (!layer) return;
    layer.clearLayers();

    if (path.length === 0) return;

    // Determine which points get interactive handles:
    // If small number of points (<= 40), show every point.
    // If dense polyline (> 40 points), show key vertices (start, end, and sampled steps every ~15-20 points).
    const step = path.length <= 40 ? 1 : Math.max(2, Math.floor(path.length / 30));
    const handleIndices: number[] = [0];
    for (let i = step; i < path.length - 1; i += step) {
      handleIndices.push(i);
    }
    if (path.length > 1 && handleIndices[handleIndices.length - 1] !== path.length - 1) {
      handleIndices.push(path.length - 1);
    }

    handleIndices.forEach((ptIdx) => {
      const pt = path[ptIdx];
      const isStart = ptIdx === 0;
      const isEnd = ptIdx === path.length - 1;

      // Icon colors
      const bg = isStart ? '#10b981' : isEnd ? '#ef4444' : '#38bdf8';
      const label = isStart ? 'Início' : isEnd ? 'Fim' : `${ptIdx + 1}`;

      const iconHtml = `
        <div class="cursor-pointer group flex flex-col items-center select-none" style="transform: translate(-50%, -50%);">
          <div style="background-color: ${bg}; width: ${isStart || isEnd ? 22 : 14}px; height: ${isStart || isEnd ? 22 : 14}px;"
               class="rounded-full border-2 border-white shadow-lg flex items-center justify-center text-white text-[9px] font-black transition-transform hover:scale-125">
            ${isStart ? '🏁' : isEnd ? '🛑' : ''}
          </div>
          <span class="text-[9px] font-bold bg-slate-900/90 text-white px-1 rounded shadow-sm opacity-0 group-hover:opacity-100 transition whitespace-nowrap -mt-1 pointer-events-none">
            ${label}
          </span>
        </div>
      `;

      const marker = L.marker(pt, {
        icon: L.divIcon({
          className: 'custom-route-handle',
          html: iconHtml,
          iconSize: [24, 24],
        }),
        draggable: mode === 'model',
        zIndexOffset: isStart || isEnd ? 1000 : 500,
      });

      // Dragging a handle updates the point in `path`
      marker.on('drag', (e: L.LeafletEvent) => {
        const newLatLng = (e.target as L.Marker).getLatLng();
        setPath((prev) => {
          const next = [...prev];
          next[ptIdx] = [Number(newLatLng.lat.toFixed(5)), Number(newLatLng.lng.toFixed(5))];
          return next;
        });
      });

      // Clicking a handle in 'cut' or 'model' mode
      marker.on('click', (e) => {
        L.DomEvent.stopPropagation(e);
        setSelectedCutIndex(ptIdx);
      });

      layer.addLayer(marker);
    });
  }, [path, mode]);

  // Action: Clear entire old path to start fresh
  const handleClearEntireRoute = () => {
    setPath([]);
    setConfirmClear(false);
    setSelectedCutIndex(null);
    setMode('click');
    showMsg('Trajetória antiga apagada! O mapa está limpo para você traçar o novo percurso.');
  };

  // Action: Cut route from a selected vertex onward
  const handleCutFromSelected = (index: number) => {
    if (index < 0 || index >= path.length) return;
    const truncated = path.slice(0, index + 1);
    setPath(truncated);
    setSelectedCutIndex(null);
    setMode('click');
    showMsg(
      `Trecho posterior apagado! A rota agora termina no ponto ${index + 1}. Continue clicando no mapa para traçar as novas ruas.`
    );
  };

  // Action: Delete only this single point
  const handleDeleteSinglePoint = (index: number) => {
    if (path.length <= 2) {
      showMsg('A rota precisa de pelo menos 2 pontos.', true);
      return;
    }
    const filtered = path.filter((_, i) => i !== index);
    setPath(filtered);
    setSelectedCutIndex(null);
    showMsg(`Ponto ${index + 1} removido.`);
  };

  // Action: Restore original path
  const handleRestoreInitial = () => {
    setPath(initialPath || []);
    setSelectedCutIndex(null);
    showMsg('Rota restaurada para o traçado original.');
  };

  // Action: Snap / Recalculate along real streets via OSRM
  const handleSnapToRoads = async () => {
    if (path.length < 2) {
      showMsg('Marque pelo menos 2 pontos no mapa antes de traçar pelas ruas.', true);
      return;
    }

    setIsCalculatingOsrm(true);
    try {
      // Pick key anchors (up to 25 to respect OSRM url budget)
      let anchors: [number, number][] = [];
      if (path.length <= 25) {
        anchors = [...path];
      } else {
        const step = Math.max(1, Math.floor(path.length / 22));
        anchors.push(path[0]);
        for (let i = step; i < path.length - 1; i += step) {
          anchors.push(path[i]);
        }
        anchors.push(path[path.length - 1]);
      }

      const coordsStr = anchors.map((p) => `${p[1]},${p[0]}`).join(';');
      const url = `https://router.project-osrm.org/route/v1/driving/${coordsStr}?overview=full&geometries=geojson&continue_straight=true`;
      const res = await fetch(url);
      const data = await res.json();

      if (data.code === 'Ok' && data.routes && data.routes[0]) {
        const newCoords: [number, number][] = data.routes[0].geometry.coordinates.map(
          ([lng, lat]: [number, number]) => [Number(lat.toFixed(5)), Number(lng.toFixed(5))]
        );
        setPath(newCoords);
        showMsg(`Traçado 100% alinhado pelas ruas de Fortaleza (${newCoords.length} coordenadas)!`);
      } else {
        showMsg('Não foi possível conectar alguns pontos pelas vias. Mantenha os pontos manuais.', true);
      }
    } catch (e) {
      showMsg('Erro de conexão ao buscar ruas no OSRM.', true);
    } finally {
      setIsCalculatingOsrm(false);
    }
  };

  const handleSaveClick = () => {
    if (path.length < 2) {
      showMsg('O traçado precisa ter pelo menos 2 pontos para ser salvo.', true);
      return;
    }
    onSave(path);
    showMsg('Novo traçado salvo com sucesso!');
    setTimeout(() => {
      onClose();
    }, 600);
  };

  return (
    <div className="fixed inset-0 z-50 bg-black/85 backdrop-blur-md flex items-center justify-center p-2 sm:p-4 animate-in fade-in zoom-in-95 duration-150">
      <div className="bg-slate-900 border border-slate-700 w-full max-w-5xl rounded-2xl shadow-2xl overflow-hidden flex flex-col h-[92vh]">
        {/* Header */}
        <div className="p-3 sm:p-4 bg-slate-950 border-b border-slate-800 flex items-center justify-between gap-3">
          <div className="flex items-center gap-3 min-w-0">
            <div className="w-10 h-10 rounded-xl bg-emerald-600/20 border border-emerald-500/30 flex items-center justify-center text-emerald-400 font-black text-sm flex-shrink-0">
              {lineCode}
            </div>
            <div className="min-w-0">
              <h2 className="text-sm sm:text-base font-black text-white flex items-center gap-2 truncate">
                <span>Editar Trajeto da Linha ({direction === 'ida' ? 'Sentido IDA' : 'Sentido VOLTA'})</span>
              </h2>
              <p className="text-xs text-slate-400 truncate">
                {lineName} • <strong className="text-emerald-400">{path.length} pontos</strong> ({totalDistanceKm} km)
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2 flex-shrink-0">
            <button
              type="button"
              onClick={handleSaveClick}
              className="px-3.5 py-1.5 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-black flex items-center gap-1.5 shadow-md transition"
            >
              <Save className="w-4 h-4" />
              <span className="hidden sm:inline">Salvar Traçado</span>
              <span className="sm:hidden">Salvar</span>
            </button>
            <button
              onClick={onClose}
              className="p-1.5 text-slate-400 hover:text-white rounded-lg hover:bg-slate-800 transition"
              title="Fechar"
            >
              <X className="w-5 h-5" />
            </button>
          </div>
        </div>

        {/* Toolbar */}
        <div className="px-3 py-2 bg-slate-950/90 border-b border-slate-800 flex flex-wrap items-center justify-between gap-2 text-xs">
          {/* Main Action Modes */}
          <div className="flex items-center gap-1.5 flex-wrap">
            <span className="text-[11px] font-bold text-slate-400 mr-1 hidden sm:inline">Modo:</span>

            {/* Model / Drag Vertices */}
            <button
              type="button"
              onClick={() => {
                setMode('model');
                setSelectedCutIndex(null);
              }}
              className={`px-2.5 py-1.5 rounded-xl font-bold flex items-center gap-1.5 transition ${
                mode === 'model'
                  ? 'bg-sky-600 text-white shadow-md'
                  : 'bg-slate-800/80 text-slate-300 hover:bg-slate-700'
              }`}
              title="Arraste os círculos no mapa para modelar o trajeto em novas ruas"
            >
              <Move className="w-3.5 h-3.5" />
              <span>Modelar Pontos</span>
            </button>

            {/* Click to add */}
            <button
              type="button"
              onClick={() => {
                setMode('click');
                setSelectedCutIndex(null);
              }}
              className={`px-2.5 py-1.5 rounded-xl font-bold flex items-center gap-1.5 transition ${
                mode === 'click'
                  ? 'bg-emerald-600 text-white shadow-md'
                  : 'bg-slate-800/80 text-slate-300 hover:bg-slate-700'
              }`}
              title="Clique no mapa para adicionar novos pontos ao final da rota"
            >
              <Plus className="w-3.5 h-3.5" />
              <span>Adicionar Pontos</span>
            </button>

            {/* Freehand Draw */}
            <button
              type="button"
              onClick={() => {
                setMode('freehand');
                setSelectedCutIndex(null);
              }}
              className={`px-2.5 py-1.5 rounded-xl font-bold flex items-center gap-1.5 transition ${
                mode === 'freehand'
                  ? 'bg-purple-600 text-white shadow-md'
                  : 'bg-slate-800/80 text-slate-300 hover:bg-slate-700'
              }`}
              title="Desenhe livremente com o mouse ou toque na tela"
            >
              <PenTool className="w-3.5 h-3.5" />
              <span>Desenho Livre</span>
            </button>

            {/* Snap to real roads */}
            <button
              type="button"
              onClick={handleSnapToRoads}
              disabled={isCalculatingOsrm || path.length < 2}
              className="px-2.5 py-1.5 rounded-xl bg-amber-600/30 hover:bg-amber-600 border border-amber-500/50 text-amber-200 hover:text-white font-bold flex items-center gap-1.5 transition disabled:opacity-50"
              title="Conecta os pontos marcados perfeitamente pelas ruas reais de Fortaleza via OSRM"
            >
              <Route className="w-3.5 h-3.5" />
              <span>{isCalculatingOsrm ? 'Traçando...' : 'Alinhar pelas Ruas'}</span>
            </button>
          </div>

          {/* Destructive / Reset Actions */}
          <div className="flex items-center gap-1.5 flex-wrap">
            {/* Undo last point */}
            <button
              type="button"
              onClick={() => setPath((prev) => prev.slice(0, -1))}
              disabled={path.length === 0}
              className="px-2.5 py-1.5 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-200 font-semibold disabled:opacity-40 flex items-center gap-1 transition"
              title="Desfazer último ponto"
            >
              <RotateCcw className="w-3.5 h-3.5" />
              <span className="hidden sm:inline">Desfazer</span>
            </button>

            {/* Restore Initial */}
            <button
              type="button"
              onClick={handleRestoreInitial}
              className="px-2.5 py-1.5 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-200 font-semibold flex items-center gap-1 transition"
              title="Restaurar rota como estava no início"
            >
              <RefreshCw className="w-3.5 h-3.5" />
              <span className="hidden sm:inline">Restaurar</span>
            </button>

            {/* Wipe old route completely */}
            {!confirmClear ? (
              <button
                type="button"
                onClick={() => setConfirmClear(true)}
                disabled={path.length === 0}
                className="px-2.5 py-1.5 rounded-xl bg-rose-950/80 hover:bg-rose-900 border border-rose-800 text-rose-200 font-bold disabled:opacity-40 flex items-center gap-1 transition"
                title="Apagar todo o trajeto antigo para criar uma rota nova sem sobreposição"
              >
                <Trash2 className="w-3.5 h-3.5" />
                <span>Apagar Rota Antiga</span>
              </button>
            ) : (
              <div className="flex items-center gap-1 bg-rose-950 p-1 rounded-xl border border-rose-700">
                <span className="text-[10px] text-rose-200 font-bold px-1">Tem certeza?</span>
                <button
                  type="button"
                  onClick={handleClearEntireRoute}
                  className="px-2 py-0.5 rounded bg-rose-600 text-white font-black text-xs hover:bg-rose-500"
                >
                  Sim, Limpar
                </button>
                <button
                  type="button"
                  onClick={() => setConfirmClear(false)}
                  className="px-1.5 py-0.5 text-slate-400 hover:text-white text-xs"
                >
                  Não
                </button>
              </div>
            )}
          </div>
        </div>

        {/* Dynamic Instructional / Feedback Bar */}
        <div className="px-3 py-1.5 bg-slate-950 border-b border-slate-800/80 flex items-center justify-between text-[11px] gap-2">
          <div className="flex items-center gap-2 min-w-0">
            <Info className="w-3.5 h-3.5 text-sky-400 flex-shrink-0" />
            <span className="text-slate-300 truncate">
              {mode === 'model'
                ? 'Arraste os pinos coloridos no mapa para modelar a rota nas ruas. Clique num pino para cortá-lo ou excluí-lo.'
                : mode === 'click'
                ? 'Clique no mapa para adicionar pontos. Se a rota anterior estava errada, use "Apagar Rota Antiga" para desenhar do zero.'
                : 'Arraste com o botão esquerdo para desenhar. Use o botão direito para arrastar o mapa.'}
            </span>
          </div>

          {statusMsg && (
            <div
              className={`px-2 py-0.5 rounded-md font-bold text-[10px] flex-shrink-0 animate-in fade-in duration-150 ${
                statusMsg.isError ? 'bg-rose-950 text-rose-200 border border-rose-700' : 'bg-emerald-950 text-emerald-200 border border-emerald-700'
              }`}
            >
              {statusMsg.text}
            </div>
          )}
        </div>

        {/* Vertex Selected Popup Card (for trimming / cutting / modeling) */}
        {selectedCutIndex !== null && selectedCutIndex < path.length && (
          <div className="bg-slate-950 border-b border-slate-800 p-2.5 px-4 flex flex-wrap items-center justify-between gap-3 animate-in slide-in-from-top-2 duration-150 z-20">
            <div className="flex items-center gap-2 text-xs text-white">
              <span className="w-2.5 h-2.5 rounded-full bg-sky-400"></span>
              <span>
                Ponto selecionado: <strong>#{selectedCutIndex + 1}</strong> de {path.length} (
                {path[selectedCutIndex][0].toFixed(5)}, {path[selectedCutIndex][1].toFixed(5)})
              </span>
            </div>

            <div className="flex items-center gap-2">
              {selectedCutIndex < path.length - 1 && (
                <button
                  type="button"
                  onClick={() => handleCutFromSelected(selectedCutIndex)}
                  className="px-2.5 py-1 rounded-xl bg-amber-600 hover:bg-amber-500 text-white font-bold text-xs flex items-center gap-1 shadow-md transition"
                  title="Apaga todos os pontos seguintes a este, permitindo continuar desenhando a nova rota a partir daqui"
                >
                  <Scissors className="w-3.5 h-3.5" />
                  <span>Cortar Rota a Partir Deste Ponto</span>
                </button>
              )}

              <button
                type="button"
                onClick={() => handleDeleteSinglePoint(selectedCutIndex)}
                className="px-2.5 py-1 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-200 text-xs font-semibold flex items-center gap-1 transition"
              >
                <Trash2 className="w-3 h-3 text-rose-400" />
                <span>Excluir Ponto</span>
              </button>

              <button
                type="button"
                onClick={() => setSelectedCutIndex(null)}
                className="text-slate-400 hover:text-white text-xs px-2 py-1"
              >
                Fechar
              </button>
            </div>
          </div>
        )}

        {/* Map Canvas */}
        <div className="flex-1 relative w-full h-full bg-slate-950">
          <div ref={mapContainerRef} className="absolute inset-0 w-full h-full z-10" />

          {/* Floating Helper Legend */}
          <div className="absolute bottom-3 left-3 z-20 bg-slate-900/90 border border-slate-800 rounded-xl p-2 px-3 backdrop-blur-md text-[10px] text-slate-300 flex items-center gap-3 shadow-xl">
            <div className="flex items-center gap-1.5">
              <span className="w-2.5 h-2.5 rounded-full bg-emerald-500"></span>
              <span>Início</span>
            </div>
            <div className="flex items-center gap-1.5">
              <span className="w-2.5 h-2.5 rounded-full bg-rose-500"></span>
              <span>Fim</span>
            </div>
            <div className="flex items-center gap-1.5">
              <span className="w-2.5 h-2.5 rounded-full bg-sky-400"></span>
              <span>Ponto / Vértice</span>
            </div>
          </div>
        </div>

        {/* Footer */}
        <div className="p-3 bg-slate-950 border-t border-slate-800 flex items-center justify-between text-xs">
          <div className="text-slate-400 font-mono">
            Extensão: <strong className="text-white">{totalDistanceKm} km</strong> • Pontos:{' '}
            <strong className="text-white">{path.length}</strong>
          </div>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={onClose}
              className="px-3.5 py-1.5 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-300 font-semibold transition"
            >
              Cancelar
            </button>
            <button
              type="button"
              onClick={handleSaveClick}
              className="px-4 py-1.5 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white font-black flex items-center gap-1.5 shadow-lg shadow-emerald-950/40 transition"
            >
              <Save className="w-4 h-4" />
              <span>Salvar Traçado da Linha</span>
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
