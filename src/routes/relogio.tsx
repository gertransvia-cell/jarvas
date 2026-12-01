import { createFileRoute } from "@tanstack/react-router";
import { useEffect, useRef, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { AlarmClock, Bell, BellOff, Pause, Play, Plus, RotateCcw, Timer, Trash2, Volume2, VolumeX } from "lucide-react";
import { AppShell, useRequireUser } from "@/components/AppShell";
import { Button } from "@/components/ui/button";
import { getPersonalToolState, savePersonalToolState } from "@/lib/finance/tool-state.functions";

export const Route = createFileRoute("/relogio")({
  ssr: false,
  head: () => ({ meta: [{ title: "Relógio, alarmes e cronômetro — Órion" }] }),
  component: ClockPage,
});

type AlarmTone = "chime" | "bell" | "pulse";
type Alarm = {
  id: string;
  name: string;
  time: string;
  repeatDays: number[];
  enabled: boolean;
  soundEnabled: boolean;
  soundTone: AlarmTone;
  snoozeUntilIso?: string | null;
};
const WEEK = ["Dom", "Seg", "Ter", "Qua", "Qui", "Sex", "Sáb"];

function show(seconds: number) {
  const n = Math.max(0, Math.floor(seconds));
  return [Math.floor(n / 3600), Math.floor(n % 3600 / 60), n % 60].map(v => String(v).padStart(2, "0")).join(":");
}

function localParts(date: Date) {
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone: "America/Sao_Paulo", year: "numeric", month: "2-digit", day: "2-digit",
    hour: "2-digit", minute: "2-digit", second: "2-digit", hour12: false,
  }).formatToParts(date);
  const value = Object.fromEntries(parts.map(part => [part.type, part.value]));
  const weekday = new Intl.DateTimeFormat("en-US", { timeZone: "America/Sao_Paulo", weekday: "short" }).format(date);
  const weekdayIndex = ["Sun","Mon","Tue","Wed","Thu","Fri","Sat"].indexOf(weekday);
  const hour = value.hour === "24" ? "00" : value.hour;
  return { dateKey: `${value.year}-${value.month}-${value.day}`, time: `${hour}:${value.minute}`, weekday: weekdayIndex };
}

function playTone(tone: AlarmTone) {
  const AudioContextClass = window.AudioContext;
  if (!AudioContextClass) return () => undefined;
  const context = new AudioContextClass();
  let stopped = false;
  const frequencies = tone === "bell" ? [880, 1318.5, 1760] : tone === "pulse" ? [523.25, 523.25, 783.99] : [587.33, 739.99, 880];
  const burst = () => {
    if (stopped) return;
    const start = context.currentTime;
    frequencies.forEach((frequency,index) => {
      const oscillator = context.createOscillator();
      const gain = context.createGain();
      oscillator.type = tone === "pulse" ? "triangle" : "sine";
      oscillator.frequency.setValueAtTime(frequency,start+index*0.15);
      gain.gain.setValueAtTime(0.0001,start+index*0.15);
      gain.gain.exponentialRampToValueAtTime(0.12,start+index*0.15+0.03);
      gain.gain.exponentialRampToValueAtTime(0.0001,start+index*0.15+0.4);
      oscillator.connect(gain);gain.connect(context.destination);
      oscillator.start(start+index*0.15);oscillator.stop(start+index*0.15+0.42);
    });
  };
  const timer = window.setInterval(burst,2200);
  if (context.state === "suspended") {
    void context.resume().then(burst).catch(() => undefined);
  } else {
    burst();
  }
  return () => { stopped=true;window.clearInterval(timer);void context.close(); };
}

function ClockPage() {
  const user = useRequireUser();
  const storageKey = `orion-agenda-alarms:${user?.email ?? "guest"}`;
  const fetchToolState = useServerFn(getPersonalToolState);
  const persistToolState = useServerFn(savePersonalToolState);
  const alarmState = useQuery({ queryKey: ["personal-tool-state", user?.email, "clock_alarms"], enabled: !!user, queryFn: () => fetchToolState({ data: { key: "clock_alarms" } }) });
  const [now,setNow] = useState(() => new Date());
  const [elapsed,setElapsed] = useState(0);
  const [running,setRunning] = useState(false);
  const [laps,setLaps] = useState<number[]>([]);
  const [duration,setDuration] = useState(5);
  const [remaining,setRemaining] = useState<number | null>(null);
  const [alarmTime,setAlarmTime] = useState("07:00");
  const [alarmName,setAlarmName] = useState("");
  const [repeatDays,setRepeatDays] = useState<number[]>([]);
  const [soundTone,setSoundTone] = useState<AlarmTone>("bell");
  const [alarms,setAlarms] = useState<Alarm[]>([]);
  const [alarmsLoaded,setAlarmsLoaded] = useState(false);
  const [notice,setNotice] = useState<string | null>(null);
  const [ringing,setRinging] = useState<Alarm | null>(null);
  const [notificationPermission,setNotificationPermission] = useState<NotificationPermission | "unsupported">("default");
  const stopSoundRef = useRef<() => void>(() => undefined);
  const firedRef = useRef<Set<string>>(new Set());
  const stopwatchStartedAtRef = useRef<number | null>(null);
  const timerEndsAtRef = useRef<number | null>(null);

  useEffect(() => {
    if (!user?.email || !alarmState.isSuccess) return;
    const cloudAlarms = alarmState.data.payload?.alarms;
    if (Array.isArray(cloudAlarms)) {
      setAlarms(cloudAlarms.filter((item): item is Alarm => !!item && typeof item === "object" && !Array.isArray(item) && typeof item.id === "string" && typeof item.time === "string" && /^\d{2}:\d{2}$/.test(item.time)));
    } else if (!localStorage.getItem("orion:clock-cloud-migrated:" + user.email)) {
      try {
        const parsed = JSON.parse(localStorage.getItem(storageKey) ?? "[]");
        if (Array.isArray(parsed)) setAlarms(parsed.filter((item): item is Alarm => item && typeof item.id === "string" && /^\d{2}:\d{2}$/.test(item.time)));
      } catch { setAlarms([]); }
    }
    localStorage.setItem("orion:clock-cloud-migrated:" + user.email, "1");
    setAlarmsLoaded(true);
    setNotificationPermission(typeof Notification === "undefined" ? "unsupported" : Notification.permission);
  }, [alarmState.data, alarmState.isSuccess, storageKey, user?.email]);

  useEffect(() => {
    if (!alarmsLoaded || !user?.email) return;
    const timeout = window.setTimeout(() => {
      void persistToolState({ data: { key: "clock_alarms", payload: { alarms } } }).catch(() => setNotice("Não foi possível sincronizar os alarmes. Verifique sua conexão."));
    }, 400);
    return () => window.clearTimeout(timeout);
  }, [alarms, alarmsLoaded, persistToolState, user?.email]);

  useEffect(() => {
    const timer=window.setInterval(()=>{
      const date=new Date();
      setNow(date);
      if (running && stopwatchStartedAtRef.current !== null) {
        setElapsed(Math.floor((date.getTime() - stopwatchStartedAtRef.current) / 1000));
      }
      if (remaining !== null && timerEndsAtRef.current !== null) {
        setRemaining(Math.max(0, Math.ceil((timerEndsAtRef.current - date.getTime()) / 1000)));
      }
      const current=localParts(date);
      const due=alarms.find(alarm=>{
        if(!alarm.enabled) return false;
        if(alarm.snoozeUntilIso && Date.parse(alarm.snoozeUntilIso)<=date.getTime()) return true;
        if(alarm.snoozeUntilIso) return false;
        if(alarm.time!==current.time) return false;
        if(alarm.repeatDays.length>0&&!alarm.repeatDays.includes(current.weekday)) return false;
        return !firedRef.current.has(`${alarm.id}:${current.dateKey}:${current.time}`);
      });
      if(due){
        firedRef.current.add(`${due.id}:${current.dateKey}:${current.time}`);
        setRinging(due);
        setNotice(`Alarme: ${due.name || due.time}`);
        if(due.repeatDays.length===0) setAlarms(previous=>previous.map(item=>item.id===due.id?{...item,enabled:false}:item));
        else setAlarms(previous=>previous.map(item=>item.id===due.id?{...item,snoozeUntilIso:null}:item));
        if(typeof Notification!=="undefined"&&Notification.permission==="granted"){
          try{new Notification(`Órion · ${due.name||"Alarme"}`,{body:`Horário programado: ${due.time}`});}catch{/* notificação indisponível */}
        }
      }
    },1000);
    return ()=>window.clearInterval(timer);
  },[alarms,running,remaining]);

  useEffect(()=>{
    stopSoundRef.current();
    stopSoundRef.current=()=>undefined;
    if(ringing?.soundEnabled) stopSoundRef.current=playTone(ringing.soundTone);
    return ()=>{stopSoundRef.current();};
  },[ringing]);

  useEffect(()=>{
    if(remaining===0){setNotice("Temporizador concluído");setRemaining(null);}
  },[remaining]);

  function startStopwatch() {
    stopwatchStartedAtRef.current = Date.now() - elapsed * 1000;
    setRunning(true);
  }
  function pauseStopwatch() {
    if (stopwatchStartedAtRef.current !== null) {
      setElapsed(Math.floor((Date.now() - stopwatchStartedAtRef.current) / 1000));
    }
    stopwatchStartedAtRef.current = null;
    setRunning(false);
  }
  function resetStopwatch() {
    stopwatchStartedAtRef.current = null;
    setRunning(false);
    setElapsed(0);
    setLaps([]);
  }
  function startTimer() {
    const seconds = Math.max(1, Math.min(1440, duration)) * 60;
    timerEndsAtRef.current = Date.now() + seconds * 1000;
    setRemaining(seconds);
  }
  function cancelTimer() {
    timerEndsAtRef.current = null;
    setRemaining(null);
  }

  function addAlarm(){
    setAlarms(previous=>[...previous,{id:crypto.randomUUID(),name:alarmName.trim(),time:alarmTime,repeatDays:[...repeatDays],enabled:true,soundEnabled:true,soundTone}]);
    setAlarmName("");setRepeatDays([]);
  }
  function stopAlarm(){stopSoundRef.current();stopSoundRef.current=()=>undefined;setRinging(null);}
  function snoozeAlarm(){
    if(!ringing)return;
    const next=new Date(Date.now()+5*60_000).toISOString();
    setAlarms(previous=>previous.map(item=>item.id===ringing.id?{...item,enabled:true,snoozeUntilIso:next}:item));
    stopAlarm();setNotice("Alarme adiado por 5 minutos.");
  }
  async function enableNotifications(){
    if(typeof Notification==="undefined"){setNotificationPermission("unsupported");return;}
    const permission=await Notification.requestPermission();setNotificationPermission(permission);
  }

  return <AppShell active="relogio" user={user}>
    <div className="p-4 md:p-6 lg:p-8">
      <div className="mb-6 flex items-center gap-3"><span className="grid size-11 place-items-center rounded-xl bg-primary/10 text-primary"><AlarmClock className="size-5"/></span><div><h1 className="text-2xl font-bold">Relógio e produtividade</h1><p className="text-sm text-muted-foreground">Relógio, despertadores recorrentes, cronômetro e temporizador.</p></div></div>
      {notice&&<div role="status" className="mb-5 flex flex-wrap items-center justify-between gap-3 rounded-xl border border-primary/30 bg-primary/5 p-4"><span className="font-semibold">{notice}</span><Button variant="outline" onClick={()=>setNotice(null)}>Dispensar</Button></div>}
      {ringing&&<div role="alertdialog" aria-label="Alarme tocando" className="mb-5 rounded-xl border-2 border-primary bg-card p-5 shadow-lg"><div className="flex items-center gap-2 text-lg font-bold"><Bell className="size-5"/> {ringing.name||"Alarme"} · {ringing.time}</div><p className="mt-1 text-sm text-muted-foreground">O alarme está tocando.</p><div className="mt-4 flex gap-2"><Button onClick={stopAlarm}>Desligar</Button><Button variant="outline" onClick={snoozeAlarm}>Adiar 5 minutos</Button></div></div>}
      <div className="grid gap-4 lg:grid-cols-2">
        <section className="rounded-2xl border bg-card p-5"><h2 className="font-semibold">Relógio de Brasília</h2><p className="mt-3 text-4xl font-bold tabular-nums sm:text-5xl">{now.toLocaleTimeString("pt-BR",{timeZone:"America/Sao_Paulo"})}</p><p className="mt-2 text-sm capitalize text-muted-foreground">{now.toLocaleDateString("pt-BR",{weekday:"long",day:"numeric",month:"long",year:"numeric",timeZone:"America/Sao_Paulo"})}</p></section>
        <section className="rounded-2xl border bg-card p-5"><div className="flex items-center gap-2"><Timer className="size-4"/><h2 className="font-semibold">Cronômetro</h2></div><p className="my-4 text-4xl font-bold tabular-nums">{show(elapsed)}</p><div className="flex flex-wrap gap-2"><Button onClick={running ? pauseStopwatch : startStopwatch}>{running?<Pause className="mr-1 size-4"/>:<Play className="mr-1 size-4"/>}{running?"Pausar":"Iniciar"}</Button><Button variant="outline" onClick={()=>setLaps(values=>[elapsed,...values])} disabled={!running}>Volta</Button><Button variant="outline" onClick={resetStopwatch}><RotateCcw className="mr-1 size-4"/> Zerar</Button></div>{laps.length>0&&<ol className="mt-4 max-h-36 space-y-1 overflow-auto text-sm">{laps.map((value,index)=><li key={index} className="flex justify-between"><span>Volta {laps.length-index}</span><span className="font-mono tabular-nums">{show(value)}</span></li>)}</ol>}</section>
        <section className="rounded-2xl border bg-card p-5"><div className="flex items-center gap-2"><Timer className="size-4"/><h2 className="font-semibold">Temporizador</h2></div><label className="mt-3 flex items-center gap-2 text-sm">Minutos <input className="w-24 rounded-lg border bg-background p-2" type="number" min={1} max={1440} value={duration} onChange={event=>setDuration(Number(event.target.value))}/></label><p className="my-4 text-4xl font-bold tabular-nums">{show(remaining??Math.max(1,duration)*60)}</p><div className="flex gap-2"><Button onClick={startTimer}>Iniciar</Button><Button variant="outline" onClick={cancelTimer}>Cancelar</Button></div></section>
        <section className="rounded-2xl border bg-card p-5 lg:row-span-2">
          <div className="flex flex-wrap items-center justify-between gap-2"><div className="flex items-center gap-2"><AlarmClock className="size-4"/><h2 className="font-semibold">Despertadores</h2></div><Button size="sm" variant="outline" onClick={()=>void enableNotifications()} disabled={notificationPermission==="unsupported"||notificationPermission==="granted"}>{notificationPermission==="granted"?<Bell className="mr-1 size-4"/>:<BellOff className="mr-1 size-4"/>}{notificationPermission==="granted"?"Notificações ativadas":notificationPermission==="denied"?"Permissão negada":"Ativar notificações"}</Button></div>
          <div className="mt-4 grid gap-3 sm:grid-cols-2"><label className="text-xs font-medium">Nome<input value={alarmName} onChange={event=>setAlarmName(event.target.value)} maxLength={60} placeholder="Ex.: Acordar" className="mt-1 h-10 w-full rounded-lg border bg-background px-3 text-sm"/></label><label className="text-xs font-medium">Horário<input type="time" value={alarmTime} onChange={event=>setAlarmTime(event.target.value)} className="mt-1 h-10 w-full rounded-lg border bg-background px-3 text-sm"/></label></div>
          <div className="mt-3"><div className="mb-2 text-xs font-medium">Repetir nos dias (nenhum = uma vez)</div><div className="flex flex-wrap gap-2">{WEEK.map((day,index)=><label key={day} className="flex items-center gap-1.5 rounded-lg border px-2 py-1.5 text-xs"><input type="checkbox" checked={repeatDays.includes(index)} onChange={event=>setRepeatDays(previous=>event.target.checked?[...previous,index]:previous.filter(value=>value!==index))}/>{day}</label>)}</div></div>
          <label className="mt-3 block text-xs font-medium">Toque<select value={soundTone} onChange={event=>setSoundTone(event.target.value as AlarmTone)} className="mt-1 h-10 w-full rounded-lg border bg-background px-3 text-sm"><option value="bell">Sino</option><option value="chime">Campainha</option><option value="pulse">Pulso</option></select></label>
          <Button className="mt-3 w-full" onClick={addAlarm}><Plus className="mr-1 size-4"/> Adicionar despertador</Button>
          <div className="mt-4 space-y-2">{alarms.length===0&&<p className="py-5 text-center text-sm text-muted-foreground">Nenhum despertador cadastrado.</p>}{alarms.map(alarm=><div key={alarm.id} className="flex items-center gap-2 rounded-lg border p-3"><input aria-label={`Ativar ${alarm.name||alarm.time}`} type="checkbox" checked={alarm.enabled} onChange={event=>setAlarms(previous=>previous.map(item=>item.id===alarm.id?{...item,enabled:event.target.checked,snoozeUntilIso:null}:item))}/><div className="min-w-0 flex-1"><div className="font-semibold tabular-nums">{alarm.time} · {alarm.name||"Alarme"}</div><div className="text-xs text-muted-foreground">{alarm.repeatDays.length?alarm.repeatDays.map(day=>WEEK[day]).join(", "):"Uma vez"} · {alarm.soundTone}</div></div><Button size="icon" variant="ghost" aria-label={alarm.soundEnabled?"Silenciar":"Ativar som"} onClick={()=>setAlarms(previous=>previous.map(item=>item.id===alarm.id?{...item,soundEnabled:!item.soundEnabled}:item))}>{alarm.soundEnabled?<Volume2 className="size-4"/>:<VolumeX className="size-4"/>}</Button><Button size="icon" variant="ghost" aria-label="Excluir despertador" onClick={()=>setAlarms(previous=>previous.filter(item=>item.id!==alarm.id))}><Trash2 className="size-4"/></Button></div>)}</div>
          <p className="mt-3 text-xs text-muted-foreground">Os despertadores são verificados enquanto o Órion estiver aberto nesta página. Notificações dependem da permissão do navegador e do suporte do dispositivo.</p>
        </section>
      </div>
    </div>
  </AppShell>;
}
