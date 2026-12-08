import { useEffect, useMemo, useRef, useState } from "react";
import {
  ArrowLeft,
  Download,
  FileText,
  Pause,
  Play,
  RotateCcw,
  Volume2,
  VolumeX,
} from "lucide-react";
import { Link } from "@tanstack/react-router";
import { jsPDF } from "jspdf";

const DEFAULT_TEAMS = [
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
const COLORS = ["#eab308", "#3b82f6", "#10b981", "#ef4444", "#8b5cf6", "#ec4899", "#14b8a6"];
const POT_ORDER = { "Pot 1 (Seeded)": 0, "Pot 2": 1, Unseeded: 2 } as const;
const INITIAL_RULES = [
  "Every registered team is assigned to exactly one group.",
  "Groups are balanced as evenly as possible; extra places go to earlier groups.",
  "Team selection uses the browser's cryptographic random number generator.",
  "When zone separation is enabled, teams from the same zone are kept apart whenever a valid group is available.",
];

type Pot = keyof typeof POT_ORDER;
type Team = { id: string; name: string; pot: Pot; zone: string };
type Assignment = { team: Team; group: number };
type Tab = "draw" | "teams" | "rules";
type DrawBall = { name: string; color: string; x: number; y: number; vx: number; vy: number };
const POTS: Pot[] = ["Pot 1 (Seeded)", "Pot 2", "Unseeded"];

function getGroupLabel(index: number) {
  return `Group ${String.fromCharCode(65 + index)}`;
}

function secureRandomIndex(maximum: number) {
  if (!Number.isSafeInteger(maximum) || maximum < 1) {
    throw new Error("Cannot select a team from an empty draw pot.");
  }
  const range = 0x1_0000_0000;
  const limit = Math.floor(range / maximum) * maximum;
  const values = new Uint32Array(1);
  do {
    window.crypto.getRandomValues(values);
  } while (values[0] >= limit);
  return values[0] % maximum;
}

function makeStandaloneHtml(config: {
  title: string;
  category: string;
  groupCount: number;
  seeding: boolean;
  zoneSeparation: boolean;
  teams: Team[];
  rules: string[];
}) {
  const embeddedConfig = JSON.stringify(config).replace(/</g, "\\u003c");
  return `<!doctype html>
<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>${config.title.replace(/[&<>"']/g, "")} · Tournament Draw</title>
<style>
*{box-sizing:border-box}body{margin:0;background:#f8fafc;color:#0f172a;font:15px system-ui,-apple-system,Segoe UI,sans-serif}
.wrap{max-width:1180px;margin:auto;padding:28px 18px}.head,.card{background:#fff;border:1px solid #e2e8f0;border-radius:24px;box-shadow:0 12px 35px #0f172a0b}
.head{padding:22px;margin-bottom:20px}.eyebrow{color:#a16207;text-transform:uppercase;letter-spacing:.14em;font-size:11px;font-weight:800}
h1{font-size:clamp(25px,4vw,38px);margin:8px 0}.toolbar{display:flex;gap:12px;flex-wrap:wrap;margin-top:18px}
button,select{border:1px solid #cbd5e1;border-radius:12px;padding:11px 15px;background:#fff;color:#0f172a;font-weight:700;cursor:pointer}
button.primary{background:#eab308;border-color:#eab308}button:disabled{opacity:.45;cursor:not-allowed}
.layout{display:grid;grid-template-columns:minmax(280px,.8fr) minmax(0,1.2fr);gap:20px}.card{padding:18px}
canvas{display:block;width:100%;max-width:360px;aspect-ratio:1;margin:14px auto;border:8px solid #cbd5e1;border-radius:46%;background:radial-gradient(#fff,#e2e8f0)}
.groups{display:grid;grid-template-columns:repeat(auto-fit,minmax(210px,1fr));gap:12px}.group{border:1px solid #e2e8f0;border-radius:18px;padding:14px}
.group h2{font-size:16px;margin:0 0 10px}.team{padding:9px 0;border-top:1px solid #f1f5f9}.muted{color:#64748b;font-size:13px}
.reveal{position:fixed;inset:0;background:#0f172a99;display:grid;place-items:center;padding:20px}.reveal>div{background:white;border-radius:24px;padding:28px;text-align:center;min-width:min(340px,90vw)}
.name{font-size:30px;font-weight:900;text-transform:uppercase;margin:8px 0}.rules{margin-top:20px}.rules li{margin:6px 0}
@media(max-width:760px){.layout{grid-template-columns:1fr}.wrap{padding:14px}}
</style></head><body><main class="wrap"><header class="head"><div class="eyebrow">Official Tournament Group Draw</div>
<h1 id="title"></h1><label>Category <select id="category"><option>Men's Category</option><option>Women's Category</option></select></label>
<label>Groups <select id="groupCount"></select></label><div class="toolbar"><button class="primary" id="draw">Spin & Draw Next Ball</button><button id="auto">Auto-Draw All</button><button id="reset">Reset Pot</button><button id="copy">Copy Results</button><button id="sound">Sound ON</button></div><p id="status" class="muted"></p></header>
<div class="layout"><section class="card"><h2>Live Bottle Draw</h2><canvas id="canvas" width="360" height="360"></canvas><div id="reveal"></div></section><section class="groups" id="groups"></section></div>
<section class="card rules"><h2>Official Draw Rules</h2><ul id="rules"></ul></section></main>
<script>
const CONFIG=${embeddedConfig};
const state={teams:CONFIG.teams.map(t=>({...t})),drawn:[],groups:CONFIG.groupCount,category:CONFIG.category,sound:true,active:false,busy:false};
const canvas=document.getElementById("canvas"),ctx=canvas.getContext("2d");let balls=[],spin=false;
const label=i=>"Group "+String.fromCharCode(65+i);
function capacity(i){const base=Math.floor(state.teams.length/state.groups),extra=state.teams.length%state.groups;return base+(i<extra?1:0)}
function remaining(){const used=new Set(state.drawn.map(x=>x.team.id));let list=state.teams.filter(t=>!used.has(t.id));if(CONFIG.seeding&&list.length){const tier=Math.min(...list.map(t=>({"Pot 1 (Seeded)":0,"Pot 2":1,Unseeded:2}[t.pot]??2)));list=list.filter(t=>({"Pot 1 (Seeded)":0,"Pot 2":1,Unseeded:2}[t.pot]??2)===tier)}return list}
function setBalls(){const list=remaining();balls=list.map((t,i)=>{const a=i/list.length*Math.PI*2;return{name:t.name,color=["#eab308","#3b82f6","#10b981","#f97316"][i%4],x:180+Math.cos(a)*60,y:180+Math.sin(a)*60,vx:(Math.random()-.5)*2,vy:(Math.random()-.5)*2}})}
function render(){document.getElementById("title").textContent=CONFIG.title;document.getElementById("category").value=state.category;const selector=document.getElementById("groupCount");selector.innerHTML="";for(let n=2;n<=8;n++){const o=document.createElement("option");o.value=n;o.textContent=n+" Groups";selector.append(o)}selector.value=state.groups;const box=document.getElementById("groups");box.innerHTML="";for(let g=0;g<state.groups;g++){const section=document.createElement("article");section.className="group";const rows=state.drawn.filter(x=>x.group===g).map(x=>'<div class="team">'+escapeHtml(x.team.name)+' <span class="muted">'+escapeHtml(x.team.pot)+(x.team.zone?" · "+escapeHtml(x.team.zone):"")+'</span></div>').join("");section.innerHTML="<h2>"+label(g)+" · "+state.drawn.filter(x=>x.group===g).length+" / "+capacity(g)+"</h2>"+(rows||'<p class="muted">Awaiting draw</p>');box.append(section)}document.getElementById("rules").innerHTML=CONFIG.rules.map(x=>"<li>"+escapeHtml(x)+"</li>").join("");document.getElementById("status").textContent=remaining().length+" team(s) in current pot · "+Array.from({length:state.groups},(_,i)=>capacity(i)).join(" / ")+" split";document.getElementById("draw").disabled=state.busy||!remaining().length||state.active;document.getElementById("auto").textContent=state.active?"Pause Auto-Draw":"Auto-Draw All";setBalls()}
function escapeHtml(s){return String(s).replace(/[&<>"']/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]))}
function randomIndex(max){const range=4294967296,limit=Math.floor(range/max)*max,a=new Uint32Array(1);do{crypto.getRandomValues(a)}while(a[0]>=limit);return a[0]%max}
function allocate(team){let open=Array.from({length:state.groups},(_,g)=>g).filter(g=>state.drawn.filter(x=>x.group===g).length<capacity(g));if(!open.length)return -1;if(CONFIG.zoneSeparation&&team.zone){const valid=open.filter(g=>!state.drawn.some(x=>x.group===g&&x.team.zone===team.zone));if(valid.length)open=valid}const fewest=Math.min(...open.map(g=>state.drawn.filter(x=>x.group===g).length));open=open.filter(g=>state.drawn.filter(x=>x.group===g).length===fewest);return open[randomIndex(open.length)]}
function playTone(pop){if(!state.sound)return;try{const a=new AudioContext(),o=a.createOscillator(),g=a.createGain();o.type=pop?"sine":"triangle";o.frequency.setValueAtTime(pop?360:220,a.currentTime);if(pop)o.frequency.exponentialRampToValueAtTime(760,a.currentTime+.15);g.gain.setValueAtTime(pop?.18:.035,a.currentTime);g.gain.exponentialRampToValueAtTime(.001,a.currentTime+(pop?.22:.05));o.connect(g);g.connect(a.destination);o.start();o.stop(a.currentTime+(pop?.22:.05));o.onended=()=>a.close()}catch{}}
function drawOne(){if(state.busy||!remaining().length)return;state.busy=true;spin=true;render();setTimeout(()=>{spin=false;const list=remaining(),team=list[randomIndex(list.length)],group=allocate(team);if(group<0){state.busy=false;render();return}state.drawn.push({team,group});playTone(true);const reveal=document.getElementById("reveal");reveal.innerHTML='<div class="reveal"><div><div class="eyebrow">Allocated to '+label(group)+'</div><div class="name">'+escapeHtml(team.name)+'</div><div class="muted">'+escapeHtml(team.pot)+(team.zone?" · "+escapeHtml(team.zone):"")+'</div><button id="close">Continue</button></div></div>';document.getElementById("close").onclick=()=>{reveal.innerHTML="";state.busy=false;render();if(state.active&&remaining().length)setTimeout(drawOne,250);else if(!remaining().length){state.active=false;render()}};render()},1800)}
function reset(){state.active=false;state.busy=false;state.drawn=[];document.getElementById("reveal").innerHTML="";spin=false;render()}
function frame(){ctx.clearRect(0,0,360,360);balls.forEach((b,i)=>{if(spin){b.vx+=(Math.random()-.5)*2.8-b.y/180*.08;b.vy+=(Math.random()-.5)*2.8+b.x/180*.08}else{b.vx+=(180-b.x)*.0004;b.vy+=(180-b.y)*.0004}b.x+=b.vx;b.y+=b.vy;b.vx*=.985;b.vy*=.985;let dx=b.x-180,dy=b.y-180,d=Math.hypot(dx,dy);if(d>145){b.x=180+dx/d*145;b.y=180+dy/d*145;b.vx*=-.8;b.vy*=-.8}const gr=ctx.createRadialGradient(b.x-6,b.y-6,1,b.x,b.y,22);gr.addColorStop(0,"#fff");gr.addColorStop(.4,b.color);gr.addColorStop(1,"#0f172a");ctx.beginPath();ctx.arc(b.x,b.y,22,0,7);ctx.fillStyle=gr;ctx.fill();ctx.fillStyle="#0f172a";ctx.font="bold 7px sans-serif";ctx.textAlign="center";ctx.textBaseline="middle";ctx.fillText(b.name.slice(0,7).toUpperCase(),b.x,b.y)});if(spin&&Math.random()<.03)playTone(false);requestAnimationFrame(frame)}
document.getElementById("draw").onclick=drawOne;document.getElementById("auto").onclick=()=>{state.active=!state.active;render();if(state.active&&!state.busy)drawOne()};document.getElementById("reset").onclick=reset;document.getElementById("groupCount").onchange=e=>{state.groups=Number(e.target.value);reset()};document.getElementById("category").onchange=e=>{state.category=e.target.value;reset()};document.getElementById("sound").onclick=e=>{state.sound=!state.sound;e.target.textContent="Sound "+(state.sound?"ON":"OFF")};document.getElementById("copy").onclick=async()=>{const text=CONFIG.title+" ("+state.category+")\\n"+Array.from({length:state.groups},(_,g)=>label(g)+":\\n"+state.drawn.filter(x=>x.group===g).map((x,i)=>(i+1)+". "+x.team.name).join("\\n")).join("\\n\\n");try{await navigator.clipboard.writeText(text);document.getElementById("status").textContent="Official draw copied."}catch{document.getElementById("status").textContent="Clipboard unavailable. Select and copy the results manually."}};render();frame();
</script></body></html>`;
}

export function UniversalTournamentDraw() {
  const [title, setTitle] = useState("THE ONDATI CUP · DEC 14 EDITION");
  const [category, setCategory] = useState<"Men's Category" | "Women's Category">("Men's Category");
  const [groupCount, setGroupCount] = useState(2);
  const [seeding, setSeeding] = useState(true);
  const [zoneSeparation, setZoneSeparation] = useState(false);
  const [teams, setTeams] = useState<Team[]>(
    DEFAULT_TEAMS.map((name, index) => ({
      id: `gesusu-${index + 1}`,
      name,
      pot: "Unseeded",
      zone: "",
    })),
  );
  const [drawn, setDrawn] = useState<Assignment[]>([]);
  const [rules, setRules] = useState(INITIAL_RULES);
  const [newRule, setNewRule] = useState("");
  const [newTeam, setNewTeam] = useState({ name: "", pot: "Unseeded" as Pot, zone: "" });
  const [activeTab, setActiveTab] = useState<Tab>("draw");
  const [isDrawing, setIsDrawing] = useState(false);
  const [autoDraw, setAutoDraw] = useState(false);
  const [sound, setSound] = useState(true);
  const [reveal, setReveal] = useState<Assignment | null>(null);
  const [message, setMessage] = useState("");
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const ballsRef = useRef<DrawBall[]>([]);
  const spinRef = useRef(false);
  const assignmentsRef = useRef<Assignment[]>([]);
  const remainingRef = useRef<Team[]>([]);
  const isDrawingRef = useRef(false);
  const autoRef = useRef(false);
  const timerRef = useRef<number | null>(null);
  const audioRef = useRef<AudioContext | null>(null);

  const capacities = useMemo(() => {
    const base = Math.floor(teams.length / groupCount);
    const remainder = teams.length % groupCount;
    return Array.from({ length: groupCount }, (_, index) => base + (index < remainder ? 1 : 0));
  }, [teams.length, groupCount]);

  const remainingTeams = useMemo(() => {
    const assigned = new Set(drawn.map(({ team }) => team.id));
    const available = teams.filter((team) => !assigned.has(team.id));
    if (!seeding || available.length === 0) return available;
    const activePot = Math.min(...available.map((team) => POT_ORDER[team.pot]));
    return available.filter((team) => POT_ORDER[team.pot] === activePot);
  }, [drawn, seeding, teams]);
  remainingRef.current = remainingTeams;

  const resetDraw = () => {
    if (timerRef.current !== null) window.clearTimeout(timerRef.current);
    timerRef.current = null;
    autoRef.current = false;
    isDrawingRef.current = false;
    spinRef.current = false;
    assignmentsRef.current = [];
    setAutoDraw(false);
    setIsDrawing(false);
    setReveal(null);
    setDrawn([]);
    setMessage("");
  };

  useEffect(() => {
    assignmentsRef.current = drawn;
  }, [drawn]);

  useEffect(() => {
    const canvas = canvasRef.current;
    const context = canvas?.getContext("2d");
    if (!canvas || !context) return;
    ballsRef.current = remainingTeams.map((team, index) => {
      const angle = (index / Math.max(remainingTeams.length, 1)) * Math.PI * 2;
      return {
        name: team.name,
        color: COLORS[index % COLORS.length],
        x: 180 + Math.cos(angle) * (35 + (index % 3) * 22),
        y: 180 + Math.sin(angle) * (35 + (index % 3) * 22),
        vx: (Math.random() - 0.5) * 2,
        vy: (Math.random() - 0.5) * 2,
      };
    });

    let frame = 0;
    let animationId = 0;
    const animate = () => {
      context.clearRect(0, 0, canvas.width, canvas.height);
      if (spinRef.current) {
        context.beginPath();
        context.arc(180, 180, 145, frame * 0.16, frame * 0.16 + 2.5);
        context.strokeStyle = "rgba(234,179,8,.35)";
        context.lineWidth = 3;
        context.stroke();
      }

      ballsRef.current.forEach((ball) => {
        if (spinRef.current) {
          const dx = ball.x - 180;
          const dy = ball.y - 180;
          const distance = Math.hypot(dx, dy) || 1;
          ball.vx += (-dy / distance) * 1.15 + (Math.random() - 0.5) * 2;
          ball.vy += (dx / distance) * 1.15 + (Math.random() - 0.5) * 2;
        } else {
          ball.vx += (180 - ball.x) * 0.0007;
          ball.vy += (180 - ball.y) * 0.0007;
        }
        const speed = Math.hypot(ball.vx, ball.vy);
        if (speed > (spinRef.current ? 13 : 2.4)) {
          const maxSpeed = spinRef.current ? 13 : 2.4;
          ball.vx = (ball.vx / speed) * maxSpeed;
          ball.vy = (ball.vy / speed) * maxSpeed;
        }
        ball.x += ball.vx;
        ball.y += ball.vy;
        ball.vx *= 0.985;
        ball.vy *= 0.985;
        const dx = ball.x - 180;
        const dy = ball.y - 180;
        const distance = Math.hypot(dx, dy);
        if (distance > 144) {
          const nx = dx / distance;
          const ny = dy / distance;
          ball.x = 180 + nx * 144;
          ball.y = 180 + ny * 144;
          const dot = ball.vx * nx + ball.vy * ny;
          ball.vx -= 1.8 * dot * nx;
          ball.vy -= 1.8 * dot * ny;
        }
      });

      for (let firstIndex = 0; firstIndex < ballsRef.current.length; firstIndex += 1) {
        for (
          let secondIndex = firstIndex + 1;
          secondIndex < ballsRef.current.length;
          secondIndex += 1
        ) {
          const first = ballsRef.current[firstIndex];
          const second = ballsRef.current[secondIndex];
          const dx = second.x - first.x;
          const dy = second.y - first.y;
          const distance = Math.hypot(dx, dy);
          if (distance > 0 && distance < 44) {
            const overlap = (44 - distance) / 2;
            const nx = dx / distance;
            const ny = dy / distance;
            first.x -= nx * overlap;
            first.y -= ny * overlap;
            second.x += nx * overlap;
            second.y += ny * overlap;
            [first.vx, second.vx] = [second.vx * 0.9, first.vx * 0.9];
            [first.vy, second.vy] = [second.vy * 0.9, first.vy * 0.9];
          }
        }
      }

      ballsRef.current.forEach((ball) => {
        const gradient = context.createRadialGradient(
          ball.x - 7,
          ball.y - 7,
          2,
          ball.x,
          ball.y,
          22,
        );
        gradient.addColorStop(0, "#ffffff");
        gradient.addColorStop(0.35, ball.color);
        gradient.addColorStop(1, "#0f172a");
        context.beginPath();
        context.arc(ball.x, ball.y, 22, 0, Math.PI * 2);
        context.fillStyle = gradient;
        context.fill();
        context.strokeStyle = "rgba(255,255,255,.8)";
        context.lineWidth = 1.5;
        context.stroke();
        context.beginPath();
        context.arc(ball.x, ball.y, 14, 0, Math.PI * 2);
        context.fillStyle = "rgba(255,255,255,.92)";
        context.fill();
        context.fillStyle = "#0f172a";
        context.font = "800 7px sans-serif";
        context.textAlign = "center";
        context.textBaseline = "middle";
        context.fillText(ball.name.slice(0, 7).toUpperCase(), ball.x, ball.y);
      });
      frame += 1;
      animationId = window.requestAnimationFrame(animate);
    };
    animate();
    return () => window.cancelAnimationFrame(animationId);
  }, [remainingTeams]);

  useEffect(
    () => () => {
      if (timerRef.current !== null) window.clearTimeout(timerRef.current);
      if (audioRef.current) void audioRef.current.close();
    },
    [],
  );

  const playSound = (isPop: boolean) => {
    if (!sound) return;
    const AudioContextConstructor = window.AudioContext;
    if (!AudioContextConstructor) return;
    audioRef.current ??= new AudioContextConstructor();
    const audio = audioRef.current;
    if (audio.state === "suspended") void audio.resume();
    const oscillator = audio.createOscillator();
    const gain = audio.createGain();
    oscillator.type = isPop ? "sine" : "triangle";
    oscillator.frequency.setValueAtTime(isPop ? 320 : 190 + Math.random() * 110, audio.currentTime);
    if (isPop) oscillator.frequency.exponentialRampToValueAtTime(780, audio.currentTime + 0.16);
    gain.gain.setValueAtTime(isPop ? 0.18 : 0.035, audio.currentTime);
    gain.gain.exponentialRampToValueAtTime(0.001, audio.currentTime + (isPop ? 0.24 : 0.05));
    oscillator.connect(gain);
    gain.connect(audio.destination);
    oscillator.start();
    oscillator.stop(audio.currentTime + (isPop ? 0.24 : 0.05));
  };

  const allocateGroup = (team: Team) => {
    const openGroups = Array.from({ length: groupCount }, (_, index) => index).filter(
      (group) =>
        assignmentsRef.current.filter((item) => item.group === group).length < capacities[group],
    );
    if (openGroups.length === 0) return -1;
    let candidates = openGroups;
    if (zoneSeparation && team.zone) {
      const zoneSafe = candidates.filter(
        (group) =>
          !assignmentsRef.current.some(
            (item) =>
              item.group === group && item.team.zone.toLowerCase() === team.zone.toLowerCase(),
          ),
      );
      if (zoneSafe.length > 0) candidates = zoneSafe;
    }
    const fewestTeams = Math.min(
      ...candidates.map(
        (group) => assignmentsRef.current.filter((item) => item.group === group).length,
      ),
    );
    candidates = candidates.filter(
      (group) =>
        assignmentsRef.current.filter((item) => item.group === group).length === fewestTeams,
    );
    return candidates[secureRandomIndex(candidates.length)];
  };

  const triggerDraw = () => {
    if (isDrawingRef.current || remainingRef.current.length === 0) return;
    isDrawingRef.current = true;
    setIsDrawing(true);
    spinRef.current = true;
    timerRef.current = window.setTimeout(() => {
      spinRef.current = false;
      playSound(false);
      const currentPot = remainingRef.current;
      if (currentPot.length === 0) {
        isDrawingRef.current = false;
        setIsDrawing(false);
        autoRef.current = false;
        setAutoDraw(false);
        return;
      }
      const team = currentPot[secureRandomIndex(currentPot.length)];
      const group = allocateGroup(team);
      if (group < 0) {
        setMessage("No group capacity remains. Reset the draw or update the group settings.");
        isDrawingRef.current = false;
        setIsDrawing(false);
        autoRef.current = false;
        setAutoDraw(false);
        return;
      }
      const assignment = { team, group };
      assignmentsRef.current = [...assignmentsRef.current, assignment];
      setDrawn(assignmentsRef.current);
      setReveal(assignment);
      playSound(true);
      timerRef.current = window.setTimeout(() => {
        setReveal(null);
        isDrawingRef.current = false;
        setIsDrawing(false);
        if (autoRef.current && assignmentsRef.current.length < teams.length) {
          timerRef.current = window.setTimeout(triggerDraw, 300);
        } else {
          autoRef.current = false;
          setAutoDraw(false);
        }
      }, 1450);
    }, 1800);
  };

  const toggleAutoDraw = () => {
    const next = !autoDraw;
    autoRef.current = next;
    setAutoDraw(next);
    if (next && !isDrawingRef.current) triggerDraw();
  };

  const changeTeam = <Field extends keyof Omit<Team, "id">>(
    id: string,
    field: Field,
    value: Team[Field],
  ) => {
    setTeams((current) =>
      current.map((team) => (team.id === id ? { ...team, [field]: value } : team)),
    );
    resetDraw();
  };

  const addTeam = () => {
    const name = newTeam.name.trim();
    if (!name) {
      setMessage("Enter a team name before adding a team.");
      return;
    }
    if (teams.some((team) => team.name.toLowerCase() === name.toLowerCase())) {
      setMessage("That team is already registered.");
      return;
    }
    setTeams((current) => [
      ...current,
      { ...newTeam, id: `team-${Date.now()}-${current.length}`, name },
    ]);
    setNewTeam({ name: "", pot: "Unseeded", zone: "" });
    resetDraw();
    setMessage("");
  };

  const removeTeam = (id: string) => {
    setTeams((current) => current.filter((team) => team.id !== id));
    resetDraw();
  };

  const copyResults = async () => {
    const output = [
      `${title} — ${category.toUpperCase()}`,
      ...Array.from({ length: groupCount }, (_, group) => {
        const groupTeams = drawn.filter((item) => item.group === group);
        return `${getGroupLabel(group)}:\n${groupTeams
          .map(({ team }, index) => `${index + 1}. ${team.name}`)
          .join("\n")}`;
      }),
    ].join("\n\n");
    try {
      await navigator.clipboard.writeText(output);
      setMessage("Official draw results copied to clipboard.");
    } catch {
      setMessage(
        "Clipboard access is unavailable in this browser. You can select and copy the group results.",
      );
    }
  };

  const downloadPdf = () => {
    const pdf = new jsPDF({ orientation: "portrait", unit: "mm", format: "a4" });
    const pageWidth = pdf.internal.pageSize.getWidth();
    const pageHeight = pdf.internal.pageSize.getHeight();
    const margin = 16;
    let y = 18;

    const ensureSpace = (height: number) => {
      if (y + height <= pageHeight - 16) return;
      pdf.addPage();
      y = 18;
    };

    const addFooter = (pageNumber: number) => {
      pdf.setDrawColor(226, 232, 240);
      pdf.line(margin, pageHeight - 12, pageWidth - margin, pageHeight - 12);
      pdf.setFont("helvetica", "normal");
      pdf.setFontSize(8);
      pdf.setTextColor(100, 116, 139);
      pdf.text("Official Ondati Cup Draw Document", margin, pageHeight - 8);
      pdf.text(`Page ${pageNumber}`, pageWidth - margin, pageHeight - 8, { align: "right" });
    };

    pdf.setFillColor(15, 23, 42);
    pdf.rect(0, 0, pageWidth, 42, "F");
    pdf.setTextColor(234, 179, 8);
    pdf.setFont("helvetica", "bold");
    pdf.setFontSize(9);
    pdf.text("OFFICIAL TOURNAMENT GROUP DRAW", margin, 12);
    pdf.setTextColor(255, 255, 255);
    pdf.setFontSize(20);
    const titleLines = pdf.splitTextToSize(title || "Tournament Draw", pageWidth - margin * 2);
    pdf.text(titleLines, margin, 23);
    pdf.setFont("helvetica", "normal");
    pdf.setFontSize(10);
    pdf.text(category, margin, 36);

    y = 52;
    pdf.setTextColor(15, 23, 42);
    pdf.setFont("helvetica", "bold");
    pdf.setFontSize(12);
    pdf.text("DRAW SUMMARY", margin, y);
    y += 8;
    pdf.setFont("helvetica", "normal");
    pdf.setFontSize(10);
    pdf.setTextColor(71, 85, 105);
    pdf.text(
      `${groupCount} groups | Split: ${capacities.join(" / ")} | ${teams.length} registered teams`,
      margin,
      y,
    );
    y += 6;
    pdf.text(
      `Seeding pots: ${seeding ? "Enabled" : "Disabled"} | Zone separation: ${zoneSeparation ? "Enabled" : "Disabled"}`,
      margin,
      y,
    );
    y += 10;

    for (let groupIndex = 0; groupIndex < groupCount; groupIndex += 1) {
      const groupTeams = drawn.filter((item) => item.group === groupIndex);
      ensureSpace(20 + groupTeams.length * 7);
      pdf.setFillColor(248, 250, 252);
      pdf.setDrawColor(226, 232, 240);
      pdf.roundedRect(margin, y, pageWidth - margin * 2, 10 + groupTeams.length * 7, 2, 2, "FD");
      pdf.setTextColor(15, 23, 42);
      pdf.setFont("helvetica", "bold");
      pdf.setFontSize(11);
      pdf.text(
        `${getGroupLabel(groupIndex)}  (${groupTeams.length}/${capacities[groupIndex]})`,
        margin + 4,
        y + 7,
      );
      y += 13;

      pdf.setFont("helvetica", "normal");
      pdf.setFontSize(9);
      if (groupTeams.length === 0) {
        pdf.setTextColor(100, 116, 139);
        pdf.text("Awaiting draw", margin + 4, y + 4);
        y += 7;
      } else {
        groupTeams.forEach(({ team }, index) => {
          pdf.setTextColor(15, 23, 42);
          const details = [
            team.pot === "Unseeded" ? "" : team.pot,
            team.zone ? `Zone: ${team.zone}` : "",
          ]
            .filter(Boolean)
            .join(" | ");
          pdf.text(
            `${index + 1}. ${team.name}${details ? ` - ${details}` : ""}`,
            margin + 4,
            y + 4,
          );
          y += 7;
        });
      }
      y += 5;
    }

    ensureSpace(18);
    pdf.setTextColor(15, 23, 42);
    pdf.setFont("helvetica", "bold");
    pdf.setFontSize(12);
    pdf.text("OFFICIAL DRAW RULES", margin, y);
    y += 7;
    pdf.setFont("helvetica", "normal");
    pdf.setFontSize(9);
    pdf.setTextColor(71, 85, 105);
    rules.forEach((rule, index) => {
      const ruleLines = pdf.splitTextToSize(
        `${index + 1}. ${rule}`,
        pageWidth - margin * 2 - 4,
      ) as string[];
      ensureSpace(ruleLines.length * 5 + 3);
      pdf.text(ruleLines, margin + 2, y);
      y += ruleLines.length * 5 + 3;
    });

    const pageCount = pdf.getNumberOfPages();
    for (let pageNumber = 1; pageNumber <= pageCount; pageNumber += 1) {
      pdf.setPage(pageNumber);
      addFooter(pageNumber);
    }

    const safeTitle =
      (title || "tournament-draw")
        .trim()
        .replace(/[^a-z0-9]+/gi, "-")
        .replace(/^-|-$/g, "")
        .toLowerCase() || "tournament-draw";
    pdf.save(`${safeTitle}-official-draw.pdf`);
    setMessage("Official draw PDF downloaded.");
  };

  const exportStandalone = () => {
    const html = makeStandaloneHtml({
      title,
      category,
      groupCount,
      seeding,
      zoneSeparation,
      teams,
      rules,
    });
    const blob = new Blob([html], { type: "text/html;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const anchor = document.createElement("a");
    anchor.href = url;
    anchor.download = "virtual-tournament-draw.html";
    anchor.click();
    URL.revokeObjectURL(url);
    setMessage("Standalone draw tool downloaded.");
  };

  const addRule = () => {
    const rule = newRule.trim();
    if (!rule) return;
    setRules((current) => [...current, rule]);
    setNewRule("");
  };

  const changeGroupCount = (value: number) => {
    setGroupCount(value);
    resetDraw();
  };

  const groupResults = Array.from({ length: groupCount }, (_, group) =>
    drawn.filter((item) => item.group === group),
  );
  const currentPotLabel = seeding && remainingTeams.length > 0 ? remainingTeams[0].pot : "All pots";

  return (
    <main className="min-h-screen bg-slate-50 px-4 py-8 text-slate-900 sm:px-6 lg:px-8">
      <div className="mx-auto max-w-7xl">
        <div className="mb-5">
          <Link
            to="/ondati-cup"
            className="inline-flex items-center gap-2 text-sm font-semibold text-slate-600 hover:text-slate-950"
          >
            <ArrowLeft className="h-4 w-4" /> Back to Ondati Cup
          </Link>
        </div>
        <header className="mb-6 rounded-3xl border border-slate-200 bg-white p-5 shadow-sm sm:p-7">
          <div className="flex flex-col gap-5 xl:flex-row xl:items-end xl:justify-between">
            <div className="min-w-0 flex-1">
              <span className="text-[11px] font-extrabold uppercase tracking-[0.18em] text-amber-700">
                Official Tournament Group Draw
              </span>
              <label className="mt-2 block">
                <span className="sr-only">Tournament title</span>
                <input
                  value={title}
                  onChange={(event) => setTitle(event.target.value)}
                  className="w-full border-0 bg-transparent p-0 font-display text-3xl font-black uppercase text-slate-900 outline-none focus:ring-0 sm:text-4xl"
                />
              </label>
            </div>
            <div className="flex flex-wrap gap-3">
              <label className="text-xs font-bold text-slate-600">
                Category
                <select
                  value={category}
                  onChange={(event) =>
                    setCategory(event.target.value as "Men's Category" | "Women's Category")
                  }
                  className="mt-1 block rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm text-slate-900"
                >
                  <option>Men&apos;s Category</option>
                  <option>Women&apos;s Category</option>
                </select>
              </label>
              <label className="text-xs font-bold text-slate-600">
                Groups
                <select
                  value={groupCount}
                  onChange={(event) => changeGroupCount(Number(event.target.value))}
                  className="mt-1 block rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm text-slate-900"
                >
                  {Array.from({ length: 7 }, (_, index) => index + 2).map((count) => (
                    <option key={count} value={count}>
                      {count} groups
                    </option>
                  ))}
                </select>
              </label>
              <button
                type="button"
                onClick={exportStandalone}
                className="inline-flex h-fit items-center gap-2 self-end rounded-xl bg-slate-900 px-4 py-2.5 text-sm font-bold text-white transition hover:bg-slate-700"
              >
                <Download className="h-4 w-4" /> Export Standalone Tool (.html)
              </button>
              <button
                type="button"
                onClick={downloadPdf}
                className="inline-flex h-fit items-center gap-2 self-end rounded-xl border border-amber-300 bg-amber-50 px-4 py-2.5 text-sm font-bold text-amber-900 transition hover:bg-amber-100"
              >
                <FileText className="h-4 w-4" /> Download Group Draw PDF
              </button>
            </div>
          </div>
          <div className="mt-5 flex flex-wrap items-center gap-2">
            <span className="rounded-full bg-emerald-50 px-3 py-1 text-xs font-bold text-emerald-800">
              Group split: {capacities.join(" / ")}
            </span>
            <span className="rounded-full bg-amber-50 px-3 py-1 text-xs font-bold text-amber-800">
              {teams.length} registered teams
            </span>
            <span className="rounded-full bg-slate-100 px-3 py-1 text-xs font-bold text-slate-700">
              Current pot: {currentPotLabel}
            </span>
          </div>
        </header>

        <nav className="mb-5 flex flex-wrap gap-2" aria-label="Draw workspace tabs">
          {(
            [
              ["draw", "Live Bottle Draw"],
              ["teams", "Teams & Draw Factors"],
              ["rules", "Official Draw Rules"],
            ] as const
          ).map(([tab, label]) => (
            <button
              key={tab}
              type="button"
              onClick={() => setActiveTab(tab)}
              className={`rounded-xl px-4 py-2.5 text-sm font-bold transition ${
                activeTab === tab
                  ? "bg-slate-900 text-white"
                  : "border border-slate-200 bg-white text-slate-600 hover:bg-slate-100"
              }`}
            >
              {label}
            </button>
          ))}
        </nav>

        {message && (
          <div
            role="status"
            className="mb-5 rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm text-emerald-900"
          >
            {message}
          </div>
        )}

        {activeTab === "draw" && (
          <div className="grid gap-5 lg:grid-cols-[minmax(300px,.78fr)_minmax(0,1.22fr)]">
            <section className="rounded-3xl border border-slate-200 bg-white p-5 shadow-sm">
              <div className="flex items-center justify-between gap-3 text-xs font-bold">
                <span className="text-amber-700">
                  {remainingTeams.length} ball(s) in active pot
                </span>
                <span className="text-emerald-700">
                  {remainingTeams.length
                    ? `Next: ${getGroupLabel(groupResults.findIndex((group) => group.length === Math.min(...groupResults.map((item) => item.length))))}`
                    : "Draw Complete"}
                </span>
              </div>
              <div className="relative mx-auto mt-3 max-w-[360px]">
                <div className="mx-auto h-5 w-20 rounded-t-xl border-b-2 border-amber-700 bg-gradient-to-r from-amber-600 via-yellow-300 to-amber-600" />
                <div className="mx-auto -mb-1 h-3 w-28 rounded-full bg-slate-400" />
                <div className="relative aspect-square overflow-hidden rounded-[44%] border-8 border-slate-300 bg-gradient-to-br from-white via-slate-100 to-slate-200 shadow-inner">
                  <canvas ref={canvasRef} width={360} height={360} className="h-full w-full" />
                  {reveal && (
                    <div className="absolute inset-0 z-10 flex flex-col items-center justify-center bg-slate-950/75 p-4 text-center backdrop-blur-sm">
                      <span className="text-xs font-extrabold uppercase tracking-widest text-amber-300">
                        {getGroupLabel(reveal.group)}
                      </span>
                      <div className="mt-2 grid h-36 w-36 place-items-center rounded-full border-4 border-white bg-gradient-to-br from-yellow-200 via-amber-400 to-orange-600 px-3 text-xl font-black uppercase leading-tight text-slate-950 shadow-[0_0_40px_rgba(234,179,8,.5)]">
                        {reveal.team.name}
                      </div>
                      <span className="mt-2 text-xs font-semibold text-white">
                        {reveal.team.pot}
                        {reveal.team.zone ? ` · ${reveal.team.zone}` : ""}
                      </span>
                    </div>
                  )}
                </div>
              </div>
              <div className="mt-5 grid grid-cols-2 gap-2">
                <button
                  type="button"
                  onClick={triggerDraw}
                  disabled={isDrawing || autoDraw || remainingTeams.length === 0}
                  className="col-span-2 inline-flex items-center justify-center gap-2 rounded-xl bg-amber-400 px-4 py-3 font-black text-slate-950 hover:bg-amber-300 disabled:cursor-not-allowed disabled:opacity-40"
                >
                  <Play className="h-4 w-4" /> Spin &amp; Draw Next Ball
                </button>
                <button
                  type="button"
                  onClick={toggleAutoDraw}
                  disabled={remainingTeams.length === 0 && !autoDraw}
                  className="inline-flex items-center justify-center gap-2 rounded-xl bg-emerald-700 px-3 py-2.5 text-sm font-bold text-white hover:bg-emerald-600 disabled:opacity-40"
                >
                  {autoDraw ? <Pause className="h-4 w-4" /> : <Play className="h-4 w-4" />}
                  {autoDraw ? "Pause Auto-Draw" : "Auto-Draw All"}
                </button>
                <button
                  type="button"
                  onClick={resetDraw}
                  className="inline-flex items-center justify-center gap-2 rounded-xl border border-slate-200 px-3 py-2.5 text-sm font-bold text-slate-700 hover:bg-slate-50"
                >
                  <RotateCcw className="h-4 w-4" /> Reset Pot
                </button>
              </div>
              <button
                type="button"
                onClick={() => setSound((current) => !current)}
                className="mt-3 inline-flex w-full items-center justify-center gap-2 rounded-xl border border-slate-200 px-3 py-2 text-sm font-bold text-slate-600 hover:bg-slate-50"
              >
                {sound ? <Volume2 className="h-4 w-4" /> : <VolumeX className="h-4 w-4" />}
                Sound {sound ? "ON" : "OFF"}
              </button>
              <p className="mt-3 text-center text-xs text-slate-500">
                Cryptographic random selection · Seed pots draw in order
              </p>
            </section>

            <section className="grid content-start gap-4 sm:grid-cols-2 xl:grid-cols-3">
              {groupResults.map((groupTeams, groupIndex) => (
                <article
                  key={groupIndex}
                  className="overflow-hidden rounded-3xl border border-slate-200 bg-white shadow-sm"
                >
                  <header className="flex items-center justify-between border-b border-slate-100 bg-slate-50 px-4 py-4">
                    <div>
                      <h2 className="font-display text-lg font-black uppercase text-slate-900">
                        {getGroupLabel(groupIndex)}
                      </h2>
                      <p className="text-xs text-slate-500">{category}</p>
                    </div>
                    <span className="rounded-full bg-emerald-100 px-2.5 py-1 text-xs font-bold text-emerald-800">
                      {groupTeams.length} / {capacities[groupIndex]}
                    </span>
                  </header>
                  <ol className="min-h-28 divide-y divide-slate-100 px-4">
                    {groupTeams.map(({ team }, index) => (
                      <li
                        key={team.id}
                        className="flex items-center justify-between gap-2 py-3 text-sm"
                      >
                        <span className="flex min-w-0 items-center gap-2 font-semibold text-slate-800">
                          <span className="grid h-6 w-6 shrink-0 place-items-center rounded-full bg-amber-100 text-xs font-black text-amber-800">
                            {index + 1}
                          </span>
                          <span className="truncate">{team.name}</span>
                        </span>
                        <span className="shrink-0 text-[10px] font-semibold text-slate-500">
                          {team.pot === "Unseeded" ? "" : team.pot}
                          {team.zone ? ` · ${team.zone}` : ""}
                        </span>
                      </li>
                    ))}
                    {groupTeams.length === 0 && (
                      <li className="py-5 text-center text-xs italic text-slate-400">
                        Awaiting draw…
                      </li>
                    )}
                  </ol>
                </article>
              ))}
              <div className="flex flex-col justify-between gap-3 rounded-2xl border border-slate-200 bg-white p-4 sm:col-span-2 xl:col-span-3 sm:flex-row sm:items-center">
                <p className="text-xs leading-5 text-slate-500">
                  <strong className="text-slate-800">Draw protocol:</strong> cryptographic ball
                  selection, tiered pots, balanced capacities
                  {zoneSeparation ? ", and zone separation" : ""}.
                </p>
                <button
                  type="button"
                  onClick={copyResults}
                  disabled={drawn.length === 0}
                  className="whitespace-nowrap rounded-xl border border-slate-200 bg-slate-50 px-4 py-2 text-xs font-bold text-amber-800 disabled:opacity-40"
                >
                  Copy Official Draw Results
                </button>
              </div>
            </section>
          </div>
        )}

        {activeTab === "teams" && (
          <section className="space-y-5 rounded-3xl border border-slate-200 bg-white p-5 shadow-sm sm:p-7">
            <div className="grid gap-4 md:grid-cols-2">
              <label className="flex items-center justify-between gap-4 rounded-2xl border border-slate-200 p-4">
                <span>
                  <strong className="block text-sm">Tiered seeding pots</strong>
                  <span className="text-xs text-slate-500">
                    Draw Pot 1, then Pot 2, then Unseeded.
                  </span>
                </span>
                <input
                  type="checkbox"
                  checked={seeding}
                  onChange={(event) => {
                    setSeeding(event.target.checked);
                    resetDraw();
                  }}
                  className="h-5 w-5 accent-amber-500"
                />
              </label>
              <label className="flex items-center justify-between gap-4 rounded-2xl border border-slate-200 p-4">
                <span>
                  <strong className="block text-sm">Geographical / zone separation</strong>
                  <span className="text-xs text-slate-500">
                    Prefer different groups for same-zone teams.
                  </span>
                </span>
                <input
                  type="checkbox"
                  checked={zoneSeparation}
                  onChange={(event) => setZoneSeparation(event.target.checked)}
                  className="h-5 w-5 accent-emerald-600"
                />
              </label>
            </div>
            <div className="rounded-2xl border border-emerald-200 bg-emerald-50 p-4">
              <h2 className="text-sm font-extrabold text-emerald-950">
                Balanced group capacity preview
              </h2>
              <div className="mt-2 flex flex-wrap gap-2">
                {capacities.map((capacity, index) => (
                  <span
                    key={index}
                    className="rounded-full bg-white px-3 py-1 text-xs font-bold text-emerald-900 shadow-sm"
                  >
                    {getGroupLabel(index)} · {capacity} team{capacity === 1 ? "" : "s"}
                  </span>
                ))}
              </div>
            </div>
            <div className="grid gap-3 rounded-2xl border border-slate-200 bg-slate-50 p-4 sm:grid-cols-[1fr_180px_180px_auto]">
              <input
                value={newTeam.name}
                onChange={(event) =>
                  setNewTeam((current) => ({ ...current, name: event.target.value }))
                }
                placeholder="New team name"
                className="rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm"
              />
              <select
                value={newTeam.pot}
                onChange={(event) =>
                  setNewTeam((current) => ({ ...current, pot: event.target.value as Pot }))
                }
                className="rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm"
              >
                {POTS.map((pot) => (
                  <option key={pot}>{pot}</option>
                ))}
              </select>
              <input
                value={newTeam.zone}
                onChange={(event) =>
                  setNewTeam((current) => ({ ...current, zone: event.target.value }))
                }
                placeholder="Zone (optional)"
                className="rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm"
              />
              <button
                type="button"
                onClick={addTeam}
                className="rounded-xl bg-slate-900 px-4 py-2 text-sm font-bold text-white"
              >
                Add team
              </button>
            </div>
            <div className="overflow-x-auto rounded-2xl border border-slate-200">
              <table className="w-full min-w-[640px] text-left text-sm">
                <thead className="bg-slate-50 text-xs uppercase tracking-wide text-slate-500">
                  <tr>
                    <th className="px-4 py-3">Team</th>
                    <th className="px-4 py-3">Seed pot</th>
                    <th className="px-4 py-3">Zone</th>
                    <th className="px-4 py-3">Action</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {teams.map((team) => (
                    <tr key={team.id}>
                      <td className="px-4 py-2">
                        <input
                          value={team.name}
                          onChange={(event) => changeTeam(team.id, "name", event.target.value)}
                          className="w-full rounded-lg border border-slate-200 px-2 py-1.5"
                          aria-label={`Team name for ${team.name}`}
                        />
                      </td>
                      <td className="px-4 py-2">
                        <select
                          value={team.pot}
                          onChange={(event) =>
                            changeTeam(team.id, "pot", event.target.value as Pot)
                          }
                          className="rounded-lg border border-slate-200 px-2 py-1.5"
                        >
                          {POTS.map((pot) => (
                            <option key={pot}>{pot}</option>
                          ))}
                        </select>
                      </td>
                      <td className="px-4 py-2">
                        <input
                          value={team.zone}
                          onChange={(event) => changeTeam(team.id, "zone", event.target.value)}
                          placeholder="Optional"
                          className="w-full rounded-lg border border-slate-200 px-2 py-1.5"
                          aria-label={`Zone for ${team.name}`}
                        />
                      </td>
                      <td className="px-4 py-2">
                        <button
                          type="button"
                          onClick={() => removeTeam(team.id)}
                          className="rounded-lg px-3 py-1.5 text-xs font-bold text-red-700 hover:bg-red-50"
                        >
                          Remove
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </section>
        )}

        {activeTab === "rules" && (
          <section className="rounded-3xl border border-slate-200 bg-white p-5 shadow-sm sm:p-7">
            <h2 className="font-display text-2xl font-black uppercase">Official Draw Rules</h2>
            <p className="mt-2 text-sm text-slate-500">
              Maintain the rules shown to organizers and included in the exported standalone tool.
            </p>
            <ol className="mt-5 space-y-3">
              {rules.map((rule, index) => (
                <li
                  key={`${index}-${rule}`}
                  className="flex items-start gap-3 rounded-xl border border-slate-200 p-3"
                >
                  <span className="mt-2 h-2 w-2 shrink-0 rounded-full bg-amber-500" />
                  <input
                    value={rule}
                    onChange={(event) =>
                      setRules((current) =>
                        current.map((item, itemIndex) =>
                          itemIndex === index ? event.target.value : item,
                        ),
                      )
                    }
                    className="min-w-0 flex-1 border-0 bg-transparent py-1 text-sm outline-none focus:ring-0"
                    aria-label={`Draw rule ${index + 1}`}
                  />
                  <button
                    type="button"
                    onClick={() =>
                      setRules((current) => current.filter((_, itemIndex) => itemIndex !== index))
                    }
                    className="rounded-lg px-2 py-1 text-xs font-bold text-red-700 hover:bg-red-50"
                  >
                    Delete
                  </button>
                </li>
              ))}
            </ol>
            <div className="mt-4 flex flex-col gap-2 sm:flex-row">
              <input
                value={newRule}
                onChange={(event) => setNewRule(event.target.value)}
                onKeyDown={(event) => {
                  if (event.key === "Enter") addRule();
                }}
                placeholder="Add a tournament rule"
                className="flex-1 rounded-xl border border-slate-200 px-3 py-2.5 text-sm"
              />
              <button
                type="button"
                onClick={addRule}
                className="rounded-xl bg-slate-900 px-5 py-2.5 text-sm font-bold text-white"
              >
                Add rule
              </button>
            </div>
          </section>
        )}
      </div>
    </main>
  );
}
