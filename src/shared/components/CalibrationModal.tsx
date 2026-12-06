import React, { useState, useRef, useEffect, useMemo } from 'react';
import type { ParsedCave, StationLabel } from '@shared/types';
import { instanceOffset } from '@shared/utils/instanceRoot';
import { tellReader } from '@shared/utils/pageDialogs';
import { fmt, getTranslation, type Language } from '@shared/i18n';

interface CalibrationPoint {
  svg: { x: number; y: number };
  stationName: string;
}

interface Props {
  svgText: string;
  cave: ParsedCave;
  onCalibrate: (matches: { src: { x: number; y: number }; dst: { x: number; y: number } }[]) => void;
  onClose: () => void;
  lang?: Language;
}

export const CalibrationModal: React.FC<Props> = ({ svgText, cave, onCalibrate, onClose, lang = 'sk' }) => {
  const t = (key: string) => getTranslation(lang, key);
  const [points, setPoints] = useState<CalibrationPoint[]>([]);
  const [selectedStation, setSelectedStation] = useState<string>('');
  // Where the pointer is in the viewport, and where the viewer's own box starts in it: the loupe
  // is placed against the viewer's box, which is the viewport only when the viewer is the page.
  const [mousePos, setMousePos] = useState({ x: 0, y: 0, boxLeft: 0, boxTop: 0 });
  const [showLoupe, setShowLoupe] = useState(false);
  const imgRef = useRef<HTMLImageElement>(null);
  const loupeCanvasRef = useRef<HTMLCanvasElement>(null);
  
  const stationNames = Array.from(new Set(cave.stationLabels.map((l: StationLabel) => l.name))).sort();

  useEffect(() => {
    if (!showLoupe || !imgRef.current || !loupeCanvasRef.current) return;
    const ctx = loupeCanvasRef.current.getContext('2d');
    if (!ctx) return;
    const zoom = 10;
    const size = 150;
    loupeCanvasRef.current.width = size;
    loupeCanvasRef.current.height = size;
    const rect = imgRef.current.getBoundingClientRect();
    const x = ((mousePos.x - rect.left) / rect.width) * imgRef.current.naturalWidth;
    const y = ((mousePos.y - rect.top) / rect.height) * imgRef.current.naturalHeight;
    ctx.imageSmoothingEnabled = false;
    ctx.clearRect(0, 0, size, size);
    ctx.drawImage(imgRef.current, x - (size/zoom)/2, y - (size/zoom)/2, size/zoom, size/zoom, 0, 0, size, size);
    ctx.strokeStyle = '#ff0000'; ctx.lineWidth = 1; ctx.beginPath();
    ctx.moveTo(size/2, 0); ctx.lineTo(size/2, size); ctx.moveTo(0, size/2); ctx.lineTo(size, size/2); ctx.stroke();
  }, [mousePos, showLoupe]);

  const handleImageClick = (e: React.MouseEvent<HTMLImageElement>) => {
    if (!imgRef.current) return;
    const rect = imgRef.current.getBoundingClientRect();
    const clickX = e.clientX - rect.left;
    const clickY = e.clientY - rect.top;
    const vbMatch = svgText.match(/viewBox=["']([^"']+)["']/);
    let svgX, svgY;
    if (vbMatch) {
      const [vx, vy, vw, vh] = vbMatch[1].split(/[\s,]+/).map(parseFloat);
      svgX = vx + (clickX / rect.width) * vw;
      svgY = vy + (clickY / rect.height) * vh;
    } else {
      svgX = (clickX / rect.width) * imgRef.current.naturalWidth;
      svgY = (clickY / rect.height) * imgRef.current.naturalHeight;
    }
    if (selectedStation) {
      setPoints(prev => [...prev, { svg: { x: svgX, y: svgY }, stationName: selectedStation }]);
      setSelectedStation('');
    } else {
      tellReader(imgRef.current, t('floorCalibration.pickFirst'));
    }
  };

  const submit = () => {
    if (points.length < 2) { tellReader(imgRef.current, t('floorCalibration.needTwo')); return; }
    const matches = points.map(p => {
      const caveS = cave.stationLabels.find((l: StationLabel) => l.name === p.stationName);
      return { src: { x: caveS!.pos.x, y: -caveS!.pos.z }, dst: p.svg };
    });
    onCalibrate(matches);
    onClose();
  };

  const svgUrl = useMemo(() => {
    return svgText.startsWith('data:image')
      ? svgText
      : URL.createObjectURL(new Blob([svgText], { type: 'image/svg+xml' }));
  }, [svgText]);

  useEffect(() => {
    return () => {
      if (!svgText.startsWith('data:image')) URL.revokeObjectURL(svgUrl);
    };
  }, [svgText, svgUrl]);

  return (
    <div className="calibration-overlay">
      <div className="calibration-content">
        <header>
          <h3>{t('floorCalibration.title')}</h3>
          <button className="btn-close" onClick={onClose}>×</button>
        </header>
        <div className="calibration-body">
          <div className="svg-container" onMouseMove={(e) => { const box = instanceOffset(e.currentTarget); setMousePos({ x: e.clientX, y: e.clientY, boxLeft: box.left, boxTop: box.top }); setShowLoupe(true); }} onMouseLeave={() => setShowLoupe(false)}>
            <p className="instruction">{t('floorCalibration.instruction')}</p>
            <div style={{ position: 'relative', flex: 1, overflow: 'auto' }}>
              <img ref={imgRef} src={svgUrl} alt={t('floorCalibration.mapAlt')} onClick={handleImageClick} style={{ cursor: 'crosshair', border: '1px solid #444', display: 'block' }} />
              {showLoupe && (
                <canvas ref={loupeCanvasRef} style={{ position: 'fixed', left: mousePos.x - mousePos.boxLeft + 20, top: mousePos.y - mousePos.boxTop - 160, border: '3px solid #2196f3', borderRadius: '50%', pointerEvents: 'none', zIndex: 10001, background: 'white', boxShadow: '0 0 20px rgba(0,0,0,0.5)' }} />
              )}
            </div>
          </div>
          <div className="controls">
            <div className="station-picker">
              <label>{t('floorCalibration.pickStation')}</label>
              <select value={selectedStation} onChange={e => setSelectedStation(e.target.value)}>
                <option value="">{t('floorCalibration.choose')}</option>
                {stationNames.map(name => <option key={name} value={name}>{name}</option>)}
              </select>
            </div>
            <div className="points-list">
              <h4>{fmt(t('floorCalibration.pickedPoints'), points.length)}</h4>
              <ul>{points.map((p, i) => (<li key={i}>{p.stationName} <button onClick={() => setPoints(prev => prev.filter((_, idx) => idx !== i))}>×</button></li>))}</ul>
            </div>
            <button className="btn-primary" onClick={submit} disabled={points.length < 2}>{t('floorCalibration.apply')}</button>
          </div>
        </div>
      </div>
    </div>
  );
};
