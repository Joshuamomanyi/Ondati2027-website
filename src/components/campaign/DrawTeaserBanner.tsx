import { useEffect, useRef } from "react";
import { ArrowRight } from "lucide-react";
import { Link } from "@tanstack/react-router";

const TEAMS = [
  "Getacho",
  "Chibwobi",
  "Omobera",
  "Kiomiti",
  "Getare",
  "Ikenye",
  "Nyamesocho",
  "Mesabisabi",
  "Raganga",
  "Masabo",
  "Chironge",
  "Nyangonda",
  "Geteri",
  "Emonga",
];

export function DrawTeaserBanner() {
  const canvasRef = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    const canvas = canvasRef.current;
    const context = canvas?.getContext("2d");
    if (!canvas || !context) return;

    let frame = 0;
    let animationId = 0;
    const animate = () => {
      const { width, height } = canvas;
      context.clearRect(0, 0, width, height);
      const centerX = width / 2;
      const centerY = height / 2;
      const radius = Math.min(width, height) * 0.34;

      context.save();
      context.strokeStyle = "rgba(234, 179, 8, 0.18)";
      context.lineWidth = 2;
      context.beginPath();
      context.arc(centerX, centerY, radius * 1.65, frame * 0.012, frame * 0.012 + 2.4);
      context.stroke();
      context.restore();

      TEAMS.forEach((team, index) => {
        const angle = (index / TEAMS.length) * Math.PI * 2 + frame * 0.008;
        const orbit = radius * (0.45 + (index % 4) * 0.25);
        const x = centerX + Math.cos(angle) * orbit;
        const y = centerY + Math.sin(angle) * orbit * 0.72;
        const ballRadius = 17;
        const gradient = context.createRadialGradient(x - 5, y - 6, 2, x, y, ballRadius);
        gradient.addColorStop(0, "#ffffff");
        gradient.addColorStop(0.35, ["#eab308", "#3b82f6", "#10b981", "#f97316"][index % 4]);
        gradient.addColorStop(1, "#0f172a");
        context.beginPath();
        context.arc(x, y, ballRadius, 0, Math.PI * 2);
        context.fillStyle = gradient;
        context.fill();
        context.lineWidth = 1;
        context.strokeStyle = "rgba(255,255,255,.7)";
        context.stroke();
        context.fillStyle = "#0f172a";
        context.font = "800 6px sans-serif";
        context.textAlign = "center";
        context.textBaseline = "middle";
        context.fillText(team.slice(0, 5).toUpperCase(), x, y);
      });

      frame += 1;
      animationId = window.requestAnimationFrame(animate);
    };

    animate();
    return () => window.cancelAnimationFrame(animationId);
  }, []);

  return (
    <section className="overflow-hidden rounded-3xl border border-border bg-card shadow-[var(--shadow-soft)]">
      <div className="grid items-center gap-8 p-6 sm:p-8 lg:grid-cols-[1.1fr_0.9fr] lg:p-10">
        <div>
          <span className="inline-flex rounded-full border border-gold/40 bg-gold/10 px-3 py-1 text-[10px] font-bold uppercase tracking-[0.18em] text-amber-700">
            December 14 Edition · Official Group Allocation
          </span>
          <h2 className="mt-5 max-w-xl font-display text-4xl font-black uppercase leading-[0.95] text-slate-900 sm:text-5xl">
            Virtual Pot Draw Simulator
          </h2>
          <p className="mt-5 max-w-xl leading-7 text-muted-foreground">
            Watch the tournament draw take shape as registered teams are allocated to their groups.
            The official draw room uses an automated UEFA/FIFA-style process with fair, secure
            random selection.
          </p>
          <Link
            to="/ondati-cup/draw"
            className="mt-7 inline-flex items-center gap-2 rounded-xl bg-gold px-5 py-3 font-bold text-primary transition hover:brightness-105"
          >
            Launch Official Draw Room <ArrowRight className="h-4 w-4" />
          </Link>
        </div>

        <div className="relative mx-auto flex h-64 w-full max-w-sm items-center justify-center">
          <div className="absolute top-3 z-10 h-5 w-20 rounded-t-xl border-b-2 border-amber-700 bg-gradient-to-r from-amber-600 via-yellow-300 to-amber-600 shadow-md" />
          <div className="absolute top-7 z-10 h-3 w-28 rounded-full bg-slate-400" />
          <div className="relative h-56 w-64 overflow-hidden rounded-[3rem] border-4 border-slate-400/80 bg-gradient-to-br from-white/80 via-slate-100/60 to-slate-300/50 shadow-[inset_0_0_28px_rgba(255,255,255,.6),0_20px_45px_rgba(15,23,42,.16)]">
            <canvas ref={canvasRef} width={320} height={280} className="h-full w-full" />
          </div>
          <div className="absolute bottom-1 h-3 w-40 rounded-full bg-slate-300/80" />
        </div>
      </div>
    </section>
  );
}
