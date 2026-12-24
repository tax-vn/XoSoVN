import React, { useEffect, useRef } from 'react';
import { Sparkles, Snowflake, X } from 'lucide-react';
import { ActiveSeasonalTheme, SeasonalMode } from '../../services/themeService';

interface SeasonalEffectsOverlayProps {
  activeTheme: ActiveSeasonalTheme;
}

interface SnowParticle {
  x: number;
  y: number;
  r: number;
  vy: number;
  vx: number;
  alpha: number;
  phase: number;
}

interface PetalParticle {
  x: number;
  y: number;
  size: number;
  vy: number;
  vx: number;
  rot: number;
  vrot: number;
  color: string;
  alpha: number;
}

interface SparkParticle {
  x: number;
  y: number;
  vx: number;
  vy: number;
  life: number;
  maxLife: number;
  color: string;
  size: number;
}

/**
 * Hiệu ứng canvas nhẹ mượt, không chặn click (pointer-events-none),
 * tự động tạm dừng khi người dùng bật Reduce Motion hoặc ẩn tab trình duyệt.
 */
export const SeasonalEffectsOverlay: React.FC<SeasonalEffectsOverlayProps> = ({
  activeTheme,
}) => {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);

  useEffect(() => {
    if (activeTheme === 'off') return;
    if (typeof window === 'undefined') return;

    const reduceMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    if (reduceMotion) return;

    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    let rafId = 0;
    let width = window.innerWidth;
    let height = window.innerHeight;
    const dpr = Math.min(window.devicePixelRatio || 1, 2);

    const resize = () => {
      width = window.innerWidth;
      height = window.innerHeight;
      canvas.width = Math.floor(width * dpr);
      canvas.height = Math.floor(height * dpr);
      canvas.style.width = `${width}px`;
      canvas.style.height = `${height}px`;
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    };
    resize();
    window.addEventListener('resize', resize);

    const isMobile = width < 768;

    // 1. Noel snowflakes
    const snowCount = isMobile ? 28 : 52;
    const flakes: SnowParticle[] = Array.from({ length: snowCount }, () => ({
      x: Math.random() * width,
      y: Math.random() * height,
      r: 1.5 + Math.random() * 3.2,
      vy: 0.45 + Math.random() * 0.95,
      vx: -0.25 + Math.random() * 0.5,
      alpha: 0.3 + Math.random() * 0.5,
      phase: Math.random() * Math.PI * 2,
    }));

    // 2. New Year 2027 blossoms + gentle fireworks
    const petalColors = ['#facc15', '#fbbf24', '#fb7185', '#f43f5e', '#fde047'];
    const petalCount = isMobile ? 20 : 36;
    const petals: PetalParticle[] = Array.from({ length: petalCount }, () => ({
      x: Math.random() * width,
      y: Math.random() * height,
      size: 4 + Math.random() * 5,
      vy: 0.55 + Math.random() * 0.95,
      vx: -0.4 + Math.random() * 0.8,
      rot: Math.random() * Math.PI * 2,
      vrot: (Math.random() - 0.5) * 0.035,
      color: petalColors[Math.floor(Math.random() * petalColors.length)],
      alpha: 0.45 + Math.random() * 0.4,
    }));

    const sparks: SparkParticle[] = [];
    let lastBurstAt = 0;

    const spawnFirework = (now: number) => {
      const cx = width * (0.14 + Math.random() * 0.72);
      const cy = height * (0.12 + Math.random() * 0.34);
      const palette = ['#f59e0b', '#ef4444', '#fde047', '#fb7185', '#38bdf8'];
      const baseColor = palette[Math.floor(Math.random() * palette.length)];
      const count = isMobile ? 16 : 26;
      for (let i = 0; i < count; i++) {
        const angle = (Math.PI * 2 * i) / count + (Math.random() - 0.5) * 0.2;
        const speed = 1.1 + Math.random() * 2.1;
        sparks.push({
          x: cx,
          y: cy,
          vx: Math.cos(angle) * speed,
          vy: Math.sin(angle) * speed,
          life: 0,
          maxLife: 45 + Math.random() * 25,
          color: i % 3 === 0 ? '#fde047' : baseColor,
          size: 1.6 + Math.random() * 1.4,
        });
      }
      lastBurstAt = now;
    };

    const drawFrame = (now: number) => {
      if (document.hidden) {
        rafId = window.requestAnimationFrame(drawFrame);
        return;
      }

      ctx.clearRect(0, 0, width, height);

      if (activeTheme === 'noel') {
        const isDark = document.documentElement.classList.contains('dark');
        for (const f of flakes) {
          f.phase += 0.015;
          f.x += f.vx + Math.sin(f.phase) * 0.35;
          f.y += f.vy;

          if (f.y > height + 8) {
            f.y = -8;
            f.x = Math.random() * width;
          }
          if (f.x < -8) f.x = width + 8;
          if (f.x > width + 8) f.x = -8;

          ctx.beginPath();
          ctx.arc(f.x, f.y, f.r, 0, Math.PI * 2);
          ctx.fillStyle = isDark
            ? `rgba(226, 232, 240, ${f.alpha})`
            : `rgba(148, 163, 184, ${f.alpha * 0.85})`;
          ctx.fill();
        }
      } else if (activeTheme === 'newyear2027') {
        if (now - lastBurstAt > (isMobile ? 2800 : 2100)) {
          spawnFirework(now);
        }

        // Draw fireworks sparks
        for (let i = sparks.length - 1; i >= 0; i--) {
          const s = sparks[i];
          s.life += 1;
          s.x += s.vx;
          s.y += s.vy;
          s.vy += 0.032; // gentle gravity
          s.vx *= 0.985;
          s.vy *= 0.985;

          const progress = s.life / s.maxLife;
          if (progress >= 1) {
            sparks.splice(i, 1);
            continue;
          }

          ctx.globalAlpha = (1 - progress) * 0.78;
          ctx.fillStyle = s.color;
          ctx.beginPath();
          ctx.arc(s.x, s.y, s.size * (1 - progress * 0.35), 0, Math.PI * 2);
          ctx.fill();
        }
        ctx.globalAlpha = 1;

        // Draw falling apricot & peach blossoms
        for (const p of petals) {
          p.x += p.vx + Math.sin(p.rot) * 0.3;
          p.y += p.vy;
          p.rot += p.vrot;

          if (p.y > height + 12) {
            p.y = -12;
            p.x = Math.random() * width;
          }
          if (p.x < -12) p.x = width + 12;
          if (p.x > width + 12) p.x = -12;

          ctx.save();
          ctx.translate(p.x, p.y);
          ctx.rotate(p.rot);
          ctx.globalAlpha = p.alpha;
          ctx.fillStyle = p.color;
          ctx.beginPath();
          ctx.ellipse(0, 0, p.size, p.size * 0.56, 0, 0, Math.PI * 2);
          ctx.fill();
          ctx.restore();
        }
        ctx.globalAlpha = 1;
      }

      rafId = window.requestAnimationFrame(drawFrame);
    };

    rafId = window.requestAnimationFrame(drawFrame);

    return () => {
      window.cancelAnimationFrame(rafId);
      window.removeEventListener('resize', resize);
    };
  }, [activeTheme]);

  if (activeTheme === 'off') return null;

  return (
    <canvas
      ref={canvasRef}
      aria-hidden="true"
      className="fixed inset-0 z-50 pointer-events-none"
    />
  );
};

interface SeasonalGreetingStripProps {
  activeTheme: ActiveSeasonalTheme;
  seasonalMode: SeasonalMode;
  visible: boolean;
  onChangeMode: (mode: SeasonalMode) => void;
  onDismiss: () => void;
}

/**
 * Dải chúc mừng lễ hội tinh gọn nằm trong luồng nội dung chính (không chiếm thanh sticky trên di động).
 */
export const SeasonalGreetingStrip: React.FC<SeasonalGreetingStripProps> = ({
  activeTheme,
  seasonalMode,
  visible,
  onChangeMode,
  onDismiss,
}) => {
  if (activeTheme === 'off' || !visible) return null;

  const isNewYear = activeTheme === 'newyear2027';

  return (
    <div
      className={`mb-4 rounded-xl border px-3.5 py-2.5 flex flex-wrap items-center justify-between gap-2.5 text-xs ${
        isNewYear
          ? 'bg-gradient-to-r from-red-700 via-red-600 to-amber-600 border-amber-400/50 text-white'
          : 'bg-gradient-to-r from-slate-900 via-sky-950 to-emerald-950 border-sky-700/50 text-sky-50'
      }`}
    >
      <div className="flex items-center gap-2.5 min-w-0">
        <span
          className={`w-7 h-7 rounded-lg flex items-center justify-center shrink-0 ${
            isNewYear ? 'bg-amber-400/20 text-amber-200' : 'bg-sky-400/20 text-sky-200'
          }`}
        >
          {isNewYear ? <Sparkles className="w-4 h-4" /> : <Snowflake className="w-4 h-4" />}
        </span>
        <div className="min-w-0">
          <p className="font-bold leading-snug truncate">
            {isNewYear
              ? 'Chúc Mừng Năm Mới 2027 · An Khang Thịnh Vượng — Vạn Sự Như Ý!'
              : 'Giáng Sinh An Lành & Ấm Áp · Mùa Lễ Hội Cuối Năm'}
          </p>
          <p className="text-[11px] opacity-85 truncate">
            {seasonalMode === 'auto'
              ? 'Hiệu ứng tự động bật theo lịch lễ hội Việt Nam'
              : 'Đang bật chế độ lễ hội thủ công'}
          </p>
        </div>
      </div>

      <div className="flex items-center gap-1.5 shrink-0">
        <button
          type="button"
          onClick={() => onChangeMode(isNewYear ? 'noel' : 'newyear2027')}
          className="px-2.5 py-1 rounded-md bg-white/15 hover:bg-white/25 text-white text-[11px] font-semibold transition-colors whitespace-nowrap"
        >
          {isNewYear ? 'Xem Noel' : 'Xem Tết 2027'}
        </button>
        <button
          type="button"
          onClick={() => onChangeMode('off')}
          className="px-2.5 py-1 rounded-md bg-black/20 hover:bg-black/30 text-white text-[11px] font-semibold transition-colors whitespace-nowrap"
        >
          Tắt hiệu ứng
        </button>
        <button
          type="button"
          onClick={onDismiss}
          aria-label="Ẩn biểu ngữ lễ hội"
          className="p-1 rounded-md hover:bg-white/15 text-white/80 hover:text-white transition-colors"
        >
          <X className="w-3.5 h-3.5" />
        </button>
      </div>
    </div>
  );
};
