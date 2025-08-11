import { useEffect, useRef, useState } from "react";
import type React from "react";

// Canvas Cubic Spline Playground (Cardinal / Catmull–Rom with tension)
// Fixes: ResizeObserver loop by (1) observing once, (2) rAF-throttling, (3) avoiding style writes in RO
// Interact: click to add, drag to move, right-click to delete, press "Draw" to recompute.
// Extras: a tiny test runner to sanity-check spline math.

type Point = { x: number; y: number };

export default function SplineCanvasApp() {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const containerRef = useRef<HTMLDivElement | null>(null);

  const [points, setPoints] = useState<Point[]>([]);
  const [dragIndex, setDragIndex] = useState<number | null>(null);
  const [showPolyline, setShowPolyline] = useState<boolean>(true);
  const [splinePath, setSplinePath] = useState<Point[]>([]);
  const [tension, setTension] = useState<number>(0); // 0 = Catmull–Rom, 1 ≈ straight
  const [testOutput, setTestOutput] = useState<string>("");

  // --- Drawing ---
  const drawRef = useRef<() => void>(() => {});

  // Keep draw() up-to-date with latest state without re-binding ResizeObserver
  useEffect(() => {
    drawRef.current = () => {
      const canvas = canvasRef.current;
      if (!canvas) return;
      const ctx = canvas.getContext("2d");
      if (!ctx) return;

      // Sync backing store to CSS size + DPR if needed (no style writes here)
      const dpr = window.devicePixelRatio || 1;
      const rect = canvas.getBoundingClientRect();

      // Cap backing store to avoid exceeding browser canvas limits on large/high-DPI screens
      const MAX_DIM = 8192;
      const effectiveDpr = Math.min(dpr, MAX_DIM / Math.max(rect.width, rect.height));

      const desiredW = Math.max(1, Math.floor(rect.width * effectiveDpr));
      const desiredH = Math.max(1, Math.floor(rect.height * effectiveDpr));
      if (canvas.width !== desiredW || canvas.height !== desiredH) {
        canvas.width = desiredW;
        canvas.height = desiredH;
      }
      // Draw in CSS pixels
      ctx.setTransform(effectiveDpr, 0, 0, effectiveDpr, 0, 0);
      const W = rect.width;
      const H = rect.height;

      // Clear
      ctx.clearRect(0, 0, W, H);

      // Grid
      drawGrid(ctx, W, H);

      // Polyline (control polygon)
      if (showPolyline && points.length > 0) {
        ctx.lineWidth = 1.25;
        ctx.strokeStyle = "#64748b";
        ctx.beginPath();
        ctx.moveTo(points[0].x, points[0].y);
        for (let i = 1; i < points.length; i++) ctx.lineTo(points[i].x, points[i].y);
        ctx.stroke();
      }

      // Spline path
      if (splinePath.length > 1) {
        ctx.lineWidth = 2.5;
        ctx.strokeStyle = "#0ea5e9";
        ctx.beginPath();
        ctx.moveTo(splinePath[0].x, splinePath[0].y);
        for (let i = 1; i < splinePath.length; i++) ctx.lineTo(splinePath[i].x, splinePath[i].y);
        ctx.stroke();
      }

      // Control points
      for (let i = 0; i < points.length; i++) {
        const p = points[i];
        // halo
        ctx.beginPath();
        ctx.fillStyle = "#e2e8f0";
        ctx.arc(p.x, p.y, 6, 0, Math.PI * 2);
        ctx.fill();
        // core
        ctx.beginPath();
        ctx.fillStyle = i === dragIndex ? "#ef4444" : "#0f172a";
        ctx.arc(p.x, p.y, 3, 0, Math.PI * 2);
        ctx.fill();
      }
    };
  }, [points, splinePath, showPolyline, dragIndex]);

  // Draw when relevant state changes (throttled by rAF)
  useEffect(() => {
    let raf = requestAnimationFrame(() => drawRef.current());
    return () => cancelAnimationFrame(raf);
  }, [points, splinePath, showPolyline, dragIndex]);

  // --- Resize handling (observe ONCE, throttle with rAF, no dependency on drawing state) ---
  useEffect(() => {
    const canvasEl = canvasRef.current;
    if (!canvasEl) return;
    let raf = 0;
    const ro = new ResizeObserver(() => {
      cancelAnimationFrame(raf);
      raf = requestAnimationFrame(() => drawRef.current());
    });
    // Observe the canvas element itself to avoid parent layout feedback loops
    ro.observe(canvasEl);
    // Initial draw after mount
    raf = requestAnimationFrame(() => drawRef.current());
    return () => {
      ro.disconnect();
      cancelAnimationFrame(raf);
    };
  }, []);

  // --- Events ---
  const eventToCanvas = (e: { clientX: number; clientY: number }): Point => {
    const rect = canvasRef.current!.getBoundingClientRect();
    return { x: e.clientX - rect.left, y: e.clientY - rect.top };
  };

  const hitIndex = ({ x, y }: Point, r = 8): number => {
    for (let i = points.length - 1; i >= 0; i--) {
      const dx = x - points[i].x;
      const dy = y - points[i].y;
      if (dx * dx + dy * dy <= r * r) return i;
    }
    return -1;
  };

  const onCanvasClick = (e: React.MouseEvent<HTMLCanvasElement>) => {
    if (e.button !== 0) return;
    const p = eventToCanvas(e);
    if (hitIndex(p) === -1) {
      setPoints((prev: Point[]) => [...prev, p]);
      setSplinePath([]);
    }
  };

  const onContextMenu = (e: React.MouseEvent<HTMLCanvasElement>) => {
    e.preventDefault();
    const p = eventToCanvas(e);
    const idx = hitIndex(p);
    if (idx !== -1) {
      setPoints((prev: Point[]) => prev.filter((_: Point, i: number) => i !== idx));
      setSplinePath([]);
    }
  };

  const onPointerDown = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const p = eventToCanvas(e);
    const idx = hitIndex(p);
    if (idx !== -1) setDragIndex(idx);
  };

  const onPointerMove = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (dragIndex === null) return;
    const p = eventToCanvas(e);
    setPoints((prev: Point[]) => prev.map((pt: Point, i: number) => (i === dragIndex ? { x: p.x, y: p.y } : pt)));
    setSplinePath([]);
  };

  const onPointerUp = () => setDragIndex(null);

  // --- Actions ---
  const handleUndo = () => {
    setPoints((prev: Point[]) => prev.slice(0, -1));
    setSplinePath([]);
  };
  const handleClear = () => {
    setPoints([]);
    setSplinePath([]);
  };

  const handleDrawSpline = () => {
    if (points.length < 2) {
      setSplinePath([]);
      return;
    }
    const sampled = sampleCardinalSpline(points, tension, 24);
    setSplinePath(sampled);
  };

  // --- Test runner ---
  const runTests = () => {
    const logs: string[] = [];
    const log = (m: string) => logs.push(m);

    // T1: sample count = segments * (samplesPerSeg + 1)
    const pts1 = [p(0, 0), p(100, 50), p(200, 0)];
    const out1 = sampleCardinalSpline(pts1, 0.0, 10);
    const expected1 = (pts1.length - 1) * (10 + 1);
    log(`T1 count: got ${out1.length}, expected ${expected1} -> ${out1.length === expected1 ? 'OK' : 'FAIL'}`);

    // T2: straight line under high tension should be near-linear
    const pts2 = [p(0, 0), p(200, 0)];
    const out2 = sampleCardinalSpline(pts2, 1.0, 20);
    const maxDev = Math.max(...out2.map((q) => Math.abs(q.y - 0)));
    log(`T2 straightness (max |y|): ${maxDev.toExponential()} -> ${maxDev < 1e-6 ? 'OK' : 'WARN'}`);

    // T3: curvature decreases as tension increases
    const zig = [p(0, 0), p(50, 60), p(100, -40), p(150, 50), p(200, 0)];
    const low = sampleCardinalSpline(zig, 0.0, 12);
    const high = sampleCardinalSpline(zig, 0.9, 12);
    const curv = (path: Point[]) => {
      let a = 0;
      for (let i = 1; i < path.length - 1; i++) a += turnAngle(path[i - 1], path[i], path[i + 1]);
      return a;
    };
    const cLow = curv(low);
    const cHigh = curv(high);
    log(`T3 curvature: lowT=${cLow.toFixed(3)} vs highT=${cHigh.toFixed(3)} -> ${cHigh < cLow ? 'OK' : 'FAIL'}`);

    setTestOutput(logs.join("\n"));
    // Also redraw to ensure nothing broke
    requestAnimationFrame(() => drawRef.current());
  };

  return (
    <div ref={containerRef} className="w-full h-full min-h-[520px] bg-slate-50 flex flex-col rounded-2xl shadow-inner">
      {/* Toolbar */}
      <div className="flex flex-wrap items-center gap-3 p-3 border-b border-slate-200 bg-white rounded-t-2xl">
        <span className="font-medium text-sm text-slate-700">Cubic Spline Playground</span>
        <div className="ml-auto flex gap-3 items-center">
          <label className="text-xs text-slate-600">Tension: {tension.toFixed(2)}</label>
          <input
            type="range"
            min="0"
            max="1"
            step="0.01"
            value={tension}
            onChange={(e) => setTension(parseFloat(e.target.value))}
          />
          <button onClick={handleDrawSpline} className="px-3 py-1.5 rounded-xl bg-sky-500 text-white text-sm hover:brightness-110 shadow">
            Draw cubic spline
          </button>
          <button onClick={() => setShowPolyline((v) => !v)} className="px-3 py-1.5 rounded-xl bg-slate-800 text-white text-sm hover:brightness-110 shadow">
            {showPolyline ? "Hide polyline" : "Show polyline"}
          </button>
          <button onClick={handleUndo} className="px-3 py-1.5 rounded-xl bg-slate-200 text-slate-900 text-sm hover:bg-slate-300 shadow">
            Undo
          </button>
          <button onClick={handleClear} className="px-3 py-1.5 rounded-xl bg-slate-200 text-slate-900 text-sm hover:bg-slate-300 shadow">
            Clear
          </button>
          <button onClick={runTests} className="px-3 py-1.5 rounded-xl bg-emerald-500 text-white text-sm hover:brightness-110 shadow">
            Run tests
          </button>
        </div>
      </div>

      {/* Canvas stage */}
      <div className="flex-1 relative">
        <canvas
          ref={canvasRef}
          className="w-full h-full cursor-crosshair rounded-b-2xl"
          onClick={onCanvasClick}
          onContextMenu={onContextMenu}
          onPointerDown={onPointerDown}
          onPointerMove={onPointerMove}
          onPointerUp={onPointerUp}
          onPointerLeave={onPointerUp}
        />

        {points.length === 0 && (
          <div className="absolute inset-0 flex items-center justify-center pointer-events-none">
            <div className="text-slate-400 text-sm bg-white/70 px-3 py-2 rounded-xl shadow">
              Click to add points • drag to move • right-click to delete • then press "Draw cubic spline"
            </div>
          </div>
        )}
      </div>

      {/* Test output / footer */}
      <div className="p-3 text-xs text-slate-600 bg-white/70 border-t border-slate-200 rounded-b-2xl whitespace-pre-wrap">
        {testOutput || "Tip: Use tension 0.00 for Catmull–Rom; raise it to straighten the curve. "}
      </div>
    </div>
  );
}

// ===== Helpers & Math =====

function p(x: number, y: number): Point { return { x, y }; }

function turnAngle(a: Point, b: Point, c: Point): number {
  const v1x = b.x - a.x, v1y = b.y - a.y;
  const v2x = c.x - b.x, v2y = c.y - b.y;
  const dot = v1x * v2x + v1y * v2y;
  const m1 = Math.hypot(v1x, v1y) || 1;
  const m2 = Math.hypot(v2x, v2y) || 1;
  const cos = Math.min(1, Math.max(-1, dot / (m1 * m2)));
  return Math.acos(cos);
}

/**
 * Cardinal spline (Catmull–Rom at tension=0) sampling.
 * pts: [{x,y}] in order
 * tension: 0..1 (0 smooth, 1 taut)
 * samplesPerSeg: integer >= 1 (points per segment, including both ends)
 */
function sampleCardinalSpline(pts: Point[], tension: number, samplesPerSeg: number): Point[] {
  const path: Point[] = [];
  if (!pts || pts.length < 2) return path;
  const nSeg = pts.length - 1;
  const step = 1 / samplesPerSeg;
  for (let i = 0; i < nSeg; i++) {
    const p0 = pts[i - 1] || pts[i];
    const p1 = pts[i];
    const p2 = pts[i + 1];
    const p3 = pts[i + 2] || p2;

    for (let t = 0; t <= 1 + 1e-9; t += step) {
      const tt = t * t;
      const ttt = tt * t;
      const s = (1 - tension) * 0.5; // tangent scale
      const m1x = s * (p2.x - p0.x);
      const m1y = s * (p2.y - p0.y);
      const m2x = s * (p3.x - p1.x);
      const m2y = s * (p3.y - p1.y);
      const h1 = 2 * ttt - 3 * tt + 1;
      const h2 = -2 * ttt + 3 * tt;
      const h3 = ttt - 2 * tt + t;
      const h4 = ttt - tt;
      path.push({
        x: h1 * p1.x + h2 * p2.x + h3 * m1x + h4 * m2x,
        y: h1 * p1.y + h2 * p2.y + h3 * m1y + h4 * m2y,
      });
    }
  }
  return path;
}

function drawGrid(ctx: CanvasRenderingContext2D, w: number, h: number) {
  ctx.save();
  ctx.lineWidth = 1;
  ctx.strokeStyle = "#f1f5f9"; // slate-100
  const step = 40;
  for (let x = 0; x <= w; x += step) {
    ctx.beginPath();
    ctx.moveTo(x, 0);
    ctx.lineTo(x, h);
    ctx.stroke();
  }
  for (let y = 0; y <= h; y += step) {
    ctx.beginPath();
    ctx.moveTo(0, y);
    ctx.lineTo(w, y);
    ctx.stroke();
  }
  ctx.restore();
}
