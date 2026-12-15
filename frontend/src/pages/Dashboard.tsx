import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { BarChart3, Bot, Brain, Check, ChevronRight, Clipboard, Clock3, Cloud, Cpu, FileText, Flag, Globe, Image, LogIn, RefreshCw, ScanLine, Swords, Trash2, Upload, Users } from 'lucide-react';
import { Link } from 'react-router-dom';
import { useAuth } from '../context/AuthContext';
import { api, getErrorMessage, type GameData } from '../lib/api';
import { detectOpening } from '../lib/chessAnalysis';
import { Card } from '../components/ui/Card';
import { Button } from '../components/ui/Button';
import { useEngine, type EngineSource } from '../context/EngineContext';

interface OnlineGameData {
  id: string;
  whiteName: string;
  blackName: string;
  whiteUserId: string | null;
  blackUserId: string | null;
  timeControl: string;
  result: string;
  termination: string;
  pgn: string;
  moveCount: number;
  createdAt: string;
}

/** Shown instead of a history list while using the app as a guest. */
function GuestHistoryNotice({ text }: { text: string }) {
  return <div className="flex flex-col items-center gap-3 p-8 text-center"><LogIn className="text-[#555]"/><div className="text-sm font-semibold text-white">Đăng nhập để lưu lịch sử</div><p className="max-w-sm text-xs text-[#777]">{text}</p><Link to="/login" className="rounded-lg bg-[#7FA650] px-4 py-2 text-xs font-bold text-[#151515] hover:bg-[#91b963]">Đăng nhập / Đăng ký</Link></div>;
}

interface RecognizedPositionData {
  id: string;
  fen: string;
  createdAt: string;
}

export default function Dashboard() {
  const navigate = useNavigate(); const fileInputRef = useRef<HTMLInputElement>(null);
  const { isGuest, user } = useAuth();
  const [onlineGames,setOnlineGames]=useState<OnlineGameData[]>([]); const [onlineLoading,setOnlineLoading]=useState(true); const [analyzingOnlineId,setAnalyzingOnlineId]=useState<string|null>(null);
  const [games,setGames]=useState<GameData[]>([]); const [loading,setLoading]=useState(true);
  const [pgnText,setPgnText]=useState(''); const [fileName,setFileName]=useState(''); const [analyzing,setAnalyzing]=useState(false);
  const [error,setError]=useState(''); const [success,setSuccess]=useState(''); const [deletingId,setDeletingId]=useState<string|null>(null);
  const [recognizing,setRecognizing]=useState(false); const imageInputRef=useRef<HTMLInputElement>(null);
  const [recognizedPositions,setRecognizedPositions]=useState<RecognizedPositionData[]>([]);
  const [recognitionHistoryLoading,setRecognitionHistoryLoading]=useState(true);
  const {engineSource,setEngineSource}=useEngine(); const [engineMessage,setEngineMessage]=useState('');
  const chooseEngine=(source:EngineSource)=>{if(source===engineSource)return;setEngineSource(source);setEngineMessage(source==='offline'?'Đã chuyển sang Stockfish 18 Native':'Đã kết nối Cloud Evaluation');window.setTimeout(()=>setEngineMessage(''),2600)};
  const loadGames=useCallback(async()=>{if(isGuest){setGames([]);setLoading(false);return}setLoading(true);setError('');try{const res=await api.get('/api/games',{params:{limit:50}});setGames(res.data.data.games as GameData[])}catch(err){setError(getErrorMessage(err,'Không tải được lịch sử ván đấu'))}finally{setLoading(false)}},[isGuest]);
  const loadRecognizedPositions=useCallback(async()=>{if(isGuest){setRecognizedPositions([]);setRecognitionHistoryLoading(false);return}setRecognitionHistoryLoading(true);try{const res=await api.get('/api/games/recognized-positions/recent');setRecognizedPositions(res.data.data.positions as RecognizedPositionData[])}catch(err){setError(getErrorMessage(err,'Không tải được những thế cờ gần đây'))}finally{setRecognitionHistoryLoading(false)}},[isGuest]);
  const loadOnlineGames=useCallback(async()=>{if(isGuest){setOnlineGames([]);setOnlineLoading(false);return}setOnlineLoading(true);try{const res=await api.get('/api/games/online/recent');setOnlineGames(res.data.data.games as OnlineGameData[])}catch(err){setError(getErrorMessage(err,'Không tải được ván online'))}finally{setOnlineLoading(false)}},[isGuest]);
  useEffect(()=>{void loadOnlineGames()},[loadOnlineGames]);
  const analyzeOnlineGame=async(game:OnlineGameData)=>{setAnalyzingOnlineId(game.id);setError('');try{const res=await api.post('/api/games/analyze',{pgn:game.pgn,engineSource});navigate(`/analysis/${res.data.data.game.id}`)}catch(err){setError(getErrorMessage(err,'Phân tích thất bại'))}finally{setAnalyzingOnlineId(null)}};
  useEffect(()=>{void loadGames()},[loadGames]);
  useEffect(()=>{void loadRecognizedPositions()},[loadRecognizedPositions]);
  const openRecognizedPosition=(fen:string)=>{sessionStorage.setItem('recognitionFen',fen);navigate('/recognition')};
  const deleteRecognizedPosition=async(event:React.MouseEvent,id:string)=>{event.stopPropagation();try{await api.delete(`/api/games/recognized-positions/${id}`);setRecognizedPositions(items=>items.filter(item=>item.id!==id))}catch(err){setError(getErrorMessage(err,'Không xóa được thế cờ'))}};
  const onPickFile=async(file:File|null)=>{if(!file)return;setFileName(file.name);setSuccess('');setError('');try{setPgnText(await file.text())}catch{setError('Không đọc được tệp PGN')}};
  const handleAnalyze=async()=>{if(!pgnText.trim()){setError('Vui lòng tải tệp PGN hoặc dán nội dung PGN');return}setAnalyzing(true);setError('');setSuccess('');try{const res=await api.post('/api/games/analyze',{pgn:pgnText,engineSource});const game=res.data.data.game as GameData;setSuccess('Phân tích hoàn tất!');setPgnText('');setFileName('');await loadGames();navigate(`/analysis/${game.id}`)}catch(err){setError(getErrorMessage(err,'Phân tích thất bại'))}finally{setAnalyzing(false)}};
  const handleDelete=async(e:React.MouseEvent,id:string)=>{e.stopPropagation();if(!confirm('Xóa ván đấu này?'))return;setDeletingId(id);try{await api.delete(`/api/games/${id}`);setGames(prev=>prev.filter(g=>g.id!==id))}catch(err){setError(getErrorMessage(err,'Xóa ván đấu thất bại'))}finally{setDeletingId(null)}};
  const recognizeImage=async(blob:Blob)=>{if(!blob.type.startsWith('image/')){setError('Vui lòng chọn một tệp ảnh hợp lệ');return}setRecognizing(true);setError('');try{const imageBase64=await new Promise<string>((resolve,reject)=>{const reader=new FileReader();reader.onload=()=>resolve(String(reader.result||''));reader.onerror=reject;reader.readAsDataURL(blob)});const response=await api.post('/api/games/predict-fen',{imageBase64,orientation:'auto'});const predictedFen=response.data?.data?.fen;if(!predictedFen)throw new Error('AI không trả về FEN');sessionStorage.setItem('recognitionFen',predictedFen);navigate('/recognition')}catch(err){setError(getErrorMessage(err,'Không thể nhận diện ảnh bàn cờ'))}finally{setRecognizing(false)}};
  const pasteBoardImage=async()=>{try{const items=await navigator.clipboard.read();for(const item of items){const type=item.types.find(value=>value.startsWith('image/'));if(type){await recognizeImage(await item.getType(type));return}}setError('Clipboard không có ảnh')}catch(err){setError(getErrorMessage(err,'Trình duyệt chưa cho phép đọc ảnh clipboard'))}};

  const statistics=useMemo(()=>{
    const openingCounts=new Map<string,number>();games.forEach(game=>{const opening=detectOpening(game.moves||[]);if(!opening.startsWith('Ngoài thư viện'))openingCounts.set(opening,(openingCounts.get(opening)||0)+1)});const favorite=[...openingCounts.entries()].sort((a,b)=>b[1]-a[1])[0];const total=games.length;return {games:total,favorite:favorite?.[0]||'Chưa đủ dữ liệu',favoriteCount:favorite?.[1]||0,whiteWins:total?games.filter(game=>game.result==='1-0').length/total*100:0,blackWins:total?games.filter(game=>game.result==='0-1').length/total*100:0};
  },[games]);

  const quickActions=[
    {title:'Chơi online',description:'Ghép trận thời gian thực với người khác',icon:Globe,to:'/online'},
    {title:'Chơi với máy',description:'Thi đấu trực tiếp với Stockfish',icon:Bot,to:'/play/computer'},
    {title:'Tự luyện',description:'Thử biến và nhận gợi ý nước đi',icon:Brain,to:'/play/practice'},
    {title:'Chơi Offline',description:'Hai người trên cùng thiết bị',icon:Users,to:'/play/two-player'},
    {title:'Nhận diện bàn cờ',description:'Nhập vị trí từ ảnh hoặc FEN',icon:ScanLine,to:'/recognition'},
  ];
  const statCards=[
    {label:'Ván đã phân tích',value:String(statistics.games),icon:Swords,suffix:''},
    {label:'Khai cuộc chơi nhiều nhất',value:statistics.favorite,icon:Flag,suffix:statistics.favoriteCount?` · ${statistics.favoriteCount} ván`:''},
    {label:'Tỷ lệ Trắng thắng',value:statistics.games?statistics.whiteWins.toFixed(1):'—',icon:Swords,suffix:statistics.games?'%':''},
    {label:'Tỷ lệ Đen thắng',value:statistics.games?statistics.blackWins.toFixed(1):'—',icon:Swords,suffix:statistics.games?'%':''},
  ];

  return <div className="ui-fade-in space-y-8">
    {isGuest&&<div className="flex flex-col justify-between gap-3 rounded-2xl border border-amber-400/25 bg-amber-400/[0.07] px-5 py-4 sm:flex-row sm:items-center"><div><div className="text-sm font-semibold text-amber-100">Bạn đang dùng chế độ khách</div><p className="mt-0.5 text-xs text-[#aaa]">Mọi tính năng đều dùng được, nhưng lịch sử phân tích, thế cờ nhận diện và ván online sẽ không được lưu.</p></div><Link to="/register" className="shrink-0 rounded-lg bg-[#7FA650] px-4 py-2 text-center text-xs font-bold text-[#151515] hover:bg-[#91b963]">Tạo tài khoản miễn phí</Link></div>}
    <section className="flex flex-col justify-between gap-4 xl:flex-row xl:items-end">
      <div><div className="mb-1 text-xs font-semibold uppercase tracking-[.16em] text-[#7FA650]">Tổng quan</div><h1 className="text-2xl font-bold tracking-tight text-white">Dashboard</h1><p className="mt-1 text-sm text-[#888]">Tiếp tục luyện tập, phân tích ván và theo dõi tiến độ của bạn.</p></div>
      <div className="w-full rounded-2xl border border-white/[0.08] bg-[#202020] p-2 sm:w-[540px]">
        <div className="mb-1.5 flex items-center justify-between px-1">
          <span className="text-[10px] font-bold uppercase tracking-[.14em] text-[#777]">Engine phân tích</span>
          <span className="inline-flex items-center gap-1.5 text-[10px] font-semibold text-[#8fad70]"><span className="h-1.5 w-1.5 rounded-full bg-[#7FA650]"/>{engineSource==='offline'?'Native đang hoạt động':'Cloud đã kết nối'}</span>
        </div>
        <div className="grid grid-cols-2 gap-2">
          <button
            type="button"
            onClick={()=>chooseEngine('offline')}
            aria-pressed={engineSource==='offline'}
            className={`min-w-0 rounded-xl border p-2.5 text-left transition duration-200 ${engineSource==='offline'?'border-[#7FA650]/60 bg-[#7FA650]/12 shadow-sm':'border-white/[0.07] bg-[#181818] hover:border-white/15 hover:bg-white/[0.035]'}`}
          >
            <div className="flex min-w-0 items-center gap-2">
              <span className={`grid h-8 w-8 shrink-0 place-items-center rounded-lg ${engineSource==='offline'?'bg-[#7FA650]/20 text-[#a8ca82]':'bg-white/[0.05] text-[#777]'}`}><Cpu size={17}/></span>
              <span className="min-w-0"><span className="block truncate text-xs font-bold text-white">Stockfish 18 Native</span><span className="mt-0.5 block truncate text-[10px] text-[#777]">Xử lý trực tiếp trên máy</span></span>
              {engineSource==='offline'&&<Check size={15} className="ml-auto shrink-0 text-[#a8ca82]"/>}
            </div>
            <div className="mt-2 flex flex-wrap gap-1">
              <span className="rounded-md bg-white/[0.05] px-1.5 py-0.5 text-[9px] font-semibold text-[#a5a5a5]">CPU AVX-VNNI</span>
              <span className="rounded-md bg-white/[0.05] px-1.5 py-0.5 text-[9px] font-semibold text-[#a5a5a5]">Không cần mạng</span>
            </div>
          </button>
          <button
            type="button"
            onClick={()=>chooseEngine('online')}
            aria-pressed={engineSource==='online'}
            className={`min-w-0 rounded-xl border p-2.5 text-left transition duration-200 ${engineSource==='online'?'border-[#7FA650]/60 bg-[#7FA650]/12 shadow-sm':'border-white/[0.07] bg-[#181818] hover:border-white/15 hover:bg-white/[0.035]'}`}
          >
            <div className="flex min-w-0 items-center gap-2">
              <span className={`grid h-8 w-8 shrink-0 place-items-center rounded-lg ${engineSource==='online'?'bg-[#7FA650]/20 text-[#a8ca82]':'bg-white/[0.05] text-[#777]'}`}><Cloud size={17}/></span>
              <span className="min-w-0"><span className="block truncate text-xs font-bold text-white">Cloud Evaluation</span><span className="mt-0.5 block truncate text-[10px] text-[#777]">Phân tích trên máy chủ</span></span>
              {engineSource==='online'&&<Check size={15} className="ml-auto shrink-0 text-[#a8ca82]"/>}
            </div>
            <div className="mt-2 flex flex-wrap gap-1">
              <span className="rounded-md bg-white/[0.05] px-1.5 py-0.5 text-[9px] font-semibold text-[#a5a5a5]">Không tải CPU</span>
              <span className="rounded-md bg-white/[0.05] px-1.5 py-0.5 text-[9px] font-semibold text-[#a5a5a5]">Cần Internet</span>
            </div>
          </button>
        </div>
        {engineMessage&&<div className="mt-2 rounded-lg border border-[#7FA650]/25 bg-[#7FA650]/10 px-3 py-2 text-[11px] font-medium text-[#b7d798]">{engineMessage}. Các lần phân tích tiếp theo sẽ sử dụng engine này.</div>}
      </div>
    </section>

    <section aria-labelledby="quick-actions"><div className="mb-4 flex items-center justify-between"><div><h2 id="quick-actions" className="text-base font-bold text-white">Thao tác nhanh</h2><p className="mt-0.5 text-xs text-[#777]">Bắt đầu từ những tác vụ thường dùng</p></div></div>
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-5">{quickActions.map(({title,description,icon:Icon,to})=><Card key={title} interactive className="group cursor-pointer p-5" onClick={()=>navigate(to)}><div className="flex items-start justify-between"><div className="grid h-10 w-10 place-items-center rounded-xl bg-white/[0.05] text-[#a8ca82] transition group-hover:bg-[#7FA650]/15"><Icon size={20}/></div><ChevronRight size={17} className="text-[#555] transition group-hover:translate-x-0.5 group-hover:text-[#999]"/></div><h3 className="mt-5 text-sm font-bold text-white">{title}</h3><p className="mt-1 text-xs leading-5 text-[#858585]">{description}</p></Card>)}</div>
    </section>

    <section aria-labelledby="stats"><div className="mb-4"><h2 id="stats" className="text-base font-bold text-white">Thống kê</h2><p className="mt-0.5 text-xs text-[#777]">Tổng hợp từ lịch sử phân tích</p></div>
      <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">{statCards.map(({label,value,icon:Icon,suffix})=><Card key={label} className="min-w-0 p-5"><div className="flex items-center justify-between"><span className="text-xs font-medium text-[#858585]">{label}</span><Icon size={17} className="text-[#666]"/></div><div className={`mt-4 truncate font-bold tracking-tight text-white ${label.startsWith('Khai cuộc')?'text-base':'text-2xl'}`} title={value}>{value}<span className="ml-0.5 text-sm font-semibold text-[#888]">{suffix}</span></div></Card>)}</div>
    </section>

    {(error||success)&&<div className={`rounded-xl border px-4 py-3 text-sm ${error?'border-[#D9534F]/30 bg-[#D9534F]/10 text-[#ef8d89]':'border-[#7FA650]/30 bg-[#7FA650]/10 text-[#a8ca82]'}`}>{error||success}</div>}

    <section aria-labelledby="recent-positions"><div className="mb-4 flex items-end justify-between"><div><h2 id="recent-positions" className="text-base font-bold text-white">Những thế cờ gần đây</h2><p className="mt-0.5 text-xs text-[#777]">Các vị trí FEN vừa được AI nhận diện</p></div><Button variant="ghost" onClick={()=>void loadRecognizedPositions()} icon={<RefreshCw size={15}/>} className="min-h-9 px-3" loading={recognitionHistoryLoading}>Làm mới</Button></div>
      <Card className="overflow-hidden">{isGuest?<GuestHistoryNotice text="Khách vẫn nhận diện ảnh được, nhưng các thế cờ đã nhận diện chỉ được lưu khi có tài khoản."/>:recognitionHistoryLoading?<div className="p-8 text-center text-sm text-[#777]">Đang tải dữ liệu…</div>:recognizedPositions.length===0?<div className="p-8 text-center"><ScanLine className="mx-auto text-[#555]"/><div className="mt-3 text-sm font-semibold text-white">Chưa có thế cờ đã nhận diện</div><p className="mt-1 text-xs text-[#777]">Upload một ảnh bàn cờ để tạo lịch sử.</p></div>:<div className="grid gap-3 p-4 md:grid-cols-2 xl:grid-cols-3">{recognizedPositions.map((position,index)=><div key={position.id} role="button" tabIndex={0} onClick={()=>openRecognizedPosition(position.fen)} onKeyDown={event=>{if(event.key==='Enter'||event.key===' '){event.preventDefault();openRecognizedPosition(position.fen)}}} className="group min-w-0 cursor-pointer rounded-xl border border-white/[0.08] bg-white/[0.025] p-4 text-left transition hover:border-[#7FA650]/45 hover:bg-[#7FA650]/[0.06]"><div className="flex items-start justify-between gap-3"><div className="grid h-9 w-9 shrink-0 place-items-center rounded-lg bg-[#7FA650]/15 text-[#a8ca82]"><ScanLine size={17}/></div><button type="button" aria-label="Xóa thế cờ" onClick={event=>void deleteRecognizedPosition(event,position.id)} className="rounded-lg p-1.5 text-[#666] transition hover:bg-[#D9534F]/10 hover:text-[#e47d79]"><Trash2 size={15}/></button></div><div className="mt-3 text-sm font-bold text-white">Thế cờ #{recognizedPositions.length-index}</div><div className="mt-1 flex items-center gap-1.5 text-[11px] text-[#777]"><Clock3 size={12}/>{new Date(position.createdAt).toLocaleString('vi-VN')}</div><code className="mt-3 block overflow-hidden text-ellipsis whitespace-nowrap rounded-lg bg-black/20 px-3 py-2 text-[10px] text-[#aeb9a4]" title={position.fen}>{position.fen}</code><div className="mt-3 flex items-center justify-end gap-1 text-[11px] font-semibold text-[#8fad70]">Mở thế cờ <ChevronRight size={14} className="transition group-hover:translate-x-0.5"/></div></div>)}</div>}</Card>
    </section>

    {!isGuest&&<section aria-labelledby="online-history"><div className="mb-4 flex items-end justify-between"><div><h2 id="online-history" className="text-base font-bold text-white">Ván online gần đây</h2><p className="mt-0.5 text-xs text-[#777]">Các ván thời gian thực bạn đã chơi</p></div><Button variant="ghost" onClick={()=>void loadOnlineGames()} icon={<RefreshCw size={15}/>}>Làm mới</Button></div>
      <Card className="overflow-hidden">{onlineLoading?<div className="p-8 text-center text-sm text-[#777]">Đang tải dữ liệu…</div>:onlineGames.length===0?<div className="p-8 text-center"><Globe className="mx-auto text-[#555]"/><div className="mt-3 text-sm font-semibold text-white">Chưa có ván online</div><p className="mt-1 text-xs text-[#777]">Vào <Link to="/online" className="font-semibold text-[#a8ca82] hover:underline">Chơi online</Link> để ghép trận với người khác.</p></div>:<div className="divide-y divide-white/[0.06]">{onlineGames.map(game=>{const myColor=game.whiteUserId===user?.id?'w':'b';const won=(game.result==='1-0'&&myColor==='w')||(game.result==='0-1'&&myColor==='b');const outcome=game.result==='1/2-1/2'?'Hòa':won?'Thắng':'Thua';return <div key={game.id} className="flex flex-col gap-3 px-5 py-3.5 sm:flex-row sm:items-center sm:justify-between">
        <div className="min-w-0"><div className="flex items-center gap-2 text-sm font-semibold text-white"><span className="truncate">{game.whiteName}</span><span className="text-xs font-normal text-[#666]">vs</span><span className="truncate">{game.blackName}</span></div><div className="mt-1 flex flex-wrap items-center gap-x-3 gap-y-1 text-[11px] text-[#777]"><span className="inline-flex items-center gap-1"><Clock3 size={12}/>{game.timeControl}</span><span>{game.termination}</span><span>{Math.ceil(game.moveCount/2)} nước</span><span>{new Date(game.createdAt).toLocaleString('vi-VN')}</span></div></div>
        <div className="flex items-center justify-between gap-3 sm:justify-end"><span className={`rounded-md px-2 py-1 text-xs font-bold ${outcome==='Thắng'?'bg-[#7FA650]/15 text-[#a8ca82]':outcome==='Thua'?'bg-[#D9534F]/12 text-[#ef8d89]':'bg-white/[0.06] text-[#bbb]'}`}>{outcome} · {game.result}</span><Button variant="secondary" loading={analyzingOnlineId===game.id} onClick={()=>void analyzeOnlineGame(game)} icon={<BarChart3 size={15}/>}>Phân tích</Button></div>
      </div>})}</div>}</Card>
    </section>}

    <section id="history" aria-labelledby="recent-analysis"><div className="mb-4 flex items-end justify-between"><div><h2 id="recent-analysis" className="text-base font-bold text-white">Phân tích gần đây</h2><p className="mt-0.5 text-xs text-[#777]">Các ván cờ được xử lý mới nhất</p></div><Button variant="ghost" onClick={()=>void loadGames()} icon={<RefreshCw size={15}/>} className="min-h-9 px-3" loading={loading}>Làm mới</Button></div>
      <Card className="overflow-hidden">{isGuest?<GuestHistoryNotice text="Khách vẫn phân tích PGN được (giữ trong 24 giờ qua link), nhưng danh sách ván đã phân tích chỉ có khi đăng nhập."/>:loading?<div className="p-8 text-center text-sm text-[#777]">Đang tải dữ liệu…</div>:games.length===0?<div className="p-10 text-center"><BarChart3 className="mx-auto text-[#555]"/><div className="mt-3 text-sm font-semibold text-white">Chưa có phân tích</div><p className="mt-1 text-xs text-[#777]">Nhập một tệp PGN để bắt đầu.</p></div>:<div className="divide-y divide-white/[0.07]">{games.slice(0,6).map(game=>{
        const s=game.statistics;const legacy=!!s&&(s.whiteAccuracy==null||s.whiteAccuracy===0)&&(s.blackAccuracy==null||s.blackAccuracy===0)&&typeof s.accuracy==='number';const whiteAccuracy=legacy?s.accuracy:s?.whiteAccuracy;const blackAccuracy=legacy?s.accuracy:s?.blackAccuracy;return <div key={game.id} onClick={()=>navigate(`/analysis/${game.id}`)} className="group flex cursor-pointer flex-col gap-3 p-4 transition hover:bg-white/[0.025] sm:flex-row sm:items-center sm:justify-between">
          <div className="min-w-0"><div className="flex items-center gap-2 text-sm font-semibold text-white"><span className="truncate">{game.white||'Trắng'}</span>{game.whiteElo&&<span className="rounded bg-white/[0.05] px-1.5 py-0.5 text-[10px] font-medium text-[#999]">{game.whiteElo}</span>}<span className="text-xs font-normal text-[#666]">vs</span><span className="truncate">{game.black||'Đen'}</span>{game.blackElo&&<span className="rounded bg-white/[0.05] px-1.5 py-0.5 text-[10px] font-medium text-[#999]">{game.blackElo}</span>}<span className="rounded-md bg-white/[0.05] px-2 py-0.5 text-[10px] text-[#999]">{game.result}</span></div><div className="mt-1.5 flex flex-wrap items-center gap-x-4 gap-y-1 text-[11px] text-[#777]"><span className="flex items-center gap-1"><FileText size={12}/>{detectOpening(game.moves||[])}</span><span className="flex items-center gap-1"><Clock3 size={12}/>{game.date||'Không có ngày'}</span><span>{game.moves?.length??0} plies</span></div></div>
          <div className="flex items-center justify-between gap-4 sm:justify-end"><div className="flex items-center gap-3 rounded-lg border border-white/[0.06] bg-black/10 px-3 py-1.5"><div className="text-right"><div className="text-[10px] text-[#888]">Trắng</div><div className="text-sm font-bold text-[#d7e8c5]">{typeof whiteAccuracy==='number'?`${whiteAccuracy.toFixed(1)}%`:'—'}</div></div><div className="h-7 w-px bg-white/10"/><div className="text-right"><div className="text-[10px] text-[#888]">Đen</div><div className="text-sm font-bold text-[#a8ca82]">{typeof blackAccuracy==='number'?`${blackAccuracy.toFixed(1)}%`:'—'}</div></div></div><button aria-label="Xóa ván" onClick={e=>void handleDelete(e,game.id)} disabled={deletingId===game.id} className="rounded-lg p-2 text-[#666] transition hover:bg-[#D9534F]/10 hover:text-[#e47d79] disabled:opacity-40"><Trash2 size={16}/></button><ChevronRight size={17} className="hidden text-[#555] transition group-hover:translate-x-0.5 group-hover:text-[#999] sm:block"/></div>
        </div>})}</div>}</Card>
    </section>

    <section id="pgn-analysis" aria-labelledby="pgn-title"><div className="mb-4"><h2 id="pgn-title" className="text-base font-bold text-white">Phân tích PGN</h2><p className="mt-0.5 text-xs text-[#777]">Tải tệp hoặc dán nội dung ván đấu</p></div>
      <Card className="p-5 sm:p-6"><div className="grid gap-5 lg:grid-cols-[280px_1fr]">
        <div><input ref={fileInputRef} type="file" accept=".pgn,text/plain" className="hidden" onChange={e=>void onPickFile(e.target.files?.[0]||null)}/><button type="button" onClick={()=>fileInputRef.current?.click()} className="flex h-full min-h-44 w-full flex-col items-center justify-center rounded-xl border border-dashed border-white/[0.14] bg-[#1d1d1d] p-6 text-center transition hover:border-[#7FA650]/50 hover:bg-[#202020]"><div className="grid h-11 w-11 place-items-center rounded-xl bg-white/[0.05] text-[#999]"><Upload size={20}/></div><span className="mt-3 max-w-full truncate text-sm font-semibold text-white">{fileName||'Chọn tệp PGN'}</span><span className="mt-1 text-[11px] text-[#666]">Kéo thả hoặc nhấn để chọn</span></button></div>
        <div><label className="mb-2 block text-xs font-semibold text-[#999]">Nội dung PGN</label><textarea value={pgnText} onChange={e=>setPgnText(e.target.value)} rows={7} placeholder={'[Event "Sample"]\n1. e4 e5 2. Nf3 ...'} className="w-full resize-y rounded-xl border border-white/[0.1] bg-[#1d1d1d] px-4 py-3 font-mono text-xs leading-5 text-white outline-none transition placeholder:text-[#555] focus:border-[#7FA650]/60 focus:ring-2 focus:ring-[#7FA650]/10"/><div className="mt-3 flex justify-end"><Button variant="primary" loading={analyzing} onClick={()=>void handleAnalyze()} icon={<FileText size={16}/>}>{analyzing?'Đang phân tích…':'Phân tích ngay'}</Button></div></div>
      </div></Card>
      <Card className="mt-4 p-5 sm:p-6"><div className="flex flex-col justify-between gap-5 md:flex-row md:items-center"><div className="flex items-start gap-3"><div className="grid h-11 w-11 shrink-0 place-items-center rounded-xl bg-[#7FA650]/12 text-[#9fc47a]"><Image size={21}/></div><div><h3 className="text-sm font-bold text-white">Nhận diện trạng thái từ ảnh</h3><p className="mt-1 max-w-2xl text-xs leading-5 text-[#777]">Upload hoặc dán ảnh bàn cờ. AI sẽ tái dựng vị trí và mở bàn chỉnh sửa để bạn kiểm tra trước khi bắt đầu.</p></div></div><div className="flex shrink-0 flex-wrap gap-2"><input ref={imageInputRef} type="file" accept="image/*" className="hidden" onChange={event=>{const file=event.target.files?.[0];if(file)void recognizeImage(file);event.target.value=''}}/><Button onClick={()=>void pasteBoardImage()} disabled={recognizing} variant="secondary" icon={<Clipboard size={16}/>}>Dán ảnh</Button><Button onClick={()=>imageInputRef.current?.click()} loading={recognizing} icon={<Upload size={16}/>}>{recognizing?'Đang nhận diện…':'Upload ảnh'}</Button></div></div></Card>
    </section>
  </div>;
}
